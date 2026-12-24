import * as cheerio from "cheerio";

const BLOCK_TAGS = new Set(["p", "div", "center", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "li", "ul", "ol", "table", "tbody", "thead", "tfoot", "tr", "td", "th", "form", "dl", "dd", "dt"]);
const STRUCK_TAGS = new Set(["strike", "s", "del"]);
const BREAK = "\u0001";

const ARTICLE = /^Art\.?\s*(\d{1,3}(?:\.\d{3})*|\d+)\s*(?:\.?\s*[ºo°])?\s*(?:-\s*([A-Z])(?![a-zà-ú]))?(?!\d)(?!\s*(?:,|\p{Ll}))/u;
const ANNEX = /^ANEXO\s+([IVXLC]+|ÚNICO)\b/u;
const SERVICE_LIST = /^(Lista de serviços) anexa\b/iu;
const HEADING = /^(LIVRO|T[ÍI]TULO|CAP[ÍI]TULO|SE[ÇC][ÃA]O|SUBSE[ÇC][ÃA]O)\s+([IVXLC]+(?:-[A-Z])?|ÚNICA|ÚNICO)\b\s*[-–—]?\s*(.*)$/iu;
const LABEL = /^(Art\.?\s*\d+\s*[ºo°]?(?:-[A-Z](?![a-zà-ú]))?|§\s*\d+\s*[ºo°]?(?:-[A-Z](?![a-zà-ú]))?|Parágrafo único|ANEXO\s+[IVXLC]+|[IVXLCDM]+(?:-[A-Z])?(?=\s*[-–—])|[a-z]\)|\d+\.(?=\s))/u;
const REPEAL_NOTE = /\((?:Revogad|Suprimid)[^)]*\)/u;
const CHANGE_NOTE = /\((?:Redação dada|Incluíd|Acrescid|Revogad|Renumerad)[^)]*\)/gu;
const LEVEL_NAMES = { livro: "book", titulo: "title", capitulo: "chapter", secao: "section", subsecao: "subsection" };
const LEVELS = Object.values(LEVEL_NAMES);

const clean = (t) => t.replace(/[\s\u00a0]+/g, " ").replace(/\s+([,;:.)])/g, "$1").trim();
const stripAccents = (t) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const romanToInt = (r) => {
  const v = { I: 1, V: 5, X: 10, L: 50, C: 100 };
  return [...r].reduce((s, c, i, a) => s + (v[c] < (v[a[i + 1]] ?? 0) ? -v[c] : v[c]), 0);
};

export function extractBlocks(html) {
  const $ = cheerio.load(html);
  $("script, style, head").remove();
  const blocks = [];

  const struck = (el) => STRUCK_TAGS.has(el.name) || /line-through/i.test(el.attribs?.style ?? "");

  const readText = (nodes, insideStruck, out) => {
    for (const node of nodes) {
      if (node.type === "text") {
        const t = node.data.replace(/\s+/g, " ");
        if (insideStruck) out.struck += t;
        else out.current += t;
      } else if (node.type === "tag") {
        if (node.name === "br") {
          out.current += insideStruck ? " " : BREAK;
          out.struck += " ";
          continue;
        }
        const r = insideStruck || struck(node);
        if (node.name === "sup" && /^\s*[oº°a]\s*$/i.test($(node).text())) {
          const ordinal = /a/i.test($(node).text()) ? "ª" : "º";
          if (r) out.struck += ordinal;
          else out.current = out.current.trimEnd() + ordinal;
          continue;
        }
        if (node.name === "a" && node.attribs.href && !r) out.links.push(node.attribs.href);
        readText(node.children, r, out);
      }
    }
    return out;
  };
  const blank = () => ({ current: "", struck: "", links: [] });

  const emit = (s, quoted) => {
    const current = clean(s.current.replaceAll(BREAK, " "));
    const old = clean(s.struck);
    const label = LABEL.exec(old)?.[1];
    const onlyNotes = !clean(current.replace(/\([^()]*\)/g, "").replace(/Vigência|Produção de efeitos?|Regulamento/g, "").replace(/[.;,]/g, ""));
    if (label && onlyNotes && REPEAL_NOTE.test(current)) {
      blocks.push({ type: "text", text: `${label} ${current}`, links: s.links, quoted, repealed: true });
      return;
    }
    for (const part of s.current.split(BREAK).map(clean)) {
      if (/[\p{L}\p{N}]/u.test(part)) blocks.push({ type: "text", text: part, links: s.links, quoted });
    }
  };

  const readTable = (el) => {
    const rows = [];
    $(el).find("tr").each((_, tr) => {
      if ($(tr).closest("table")[0] !== el) return;
      const cells = $(tr).children("td, th").toArray().flatMap((td) => {
        const inside = $(td).parentsUntil(el).toArray().some(struck) || $(el).parents().toArray().some(struck);
        const t = clean(readText(td.children, inside || struck(td), blank()).current.replaceAll(BREAK, " "));
        const blanks = Math.min(Number(td.attribs.colspan) || 1, 30) - 1;
        return [t, ...Array(blanks).fill("")];
      });
      if (cells.some(Boolean)) rows.push(cells);
    });
    return rows;
  };

  const isDataTable = (rows) =>
    rows.length >= 2 && Math.max(...rows.map((l) => l.length)) >= 2 && !rows.some((l) => l.some((c) => ARTICLE.test(c) && c.length > 200));

  const walk = (nodes, ctx) => {
    let loose = [];
    const flush = () => {
      if (loose.length) emit(readText(loose, ctx.struck, blank()), ctx.quoted);
      loose = [];
    };
    for (const node of nodes) {
      if (node.type === "text") { loose.push(node); continue; }
      if (node.type !== "tag") continue;
      const hasBlock = BLOCK_TAGS.has(node.name) || $(node).find("p, div, table, blockquote, li, center").length > 0;
      if (!hasBlock) { loose.push(node); continue; }
      flush();
      const next = { struck: ctx.struck || struck(node), quoted: ctx.quoted || node.name === "blockquote" };
      if (node.name === "table") {
        const rows = readTable(node);
        if (isDataTable(rows)) {
          blocks.push({ type: "table", rows, links: [], quoted: false });
          continue;
        }
      }
      walk(node.children, next);
    }
    flush();
  };
  walk($("body").contents().toArray(), { struck: false, quoted: false });

  const anchors = new Set($("[name], [id]").toArray().flatMap((e) => [e.attribs.name, e.attribs.id]).filter(Boolean));
  return { blocks, anchors };
}

function regulationStart(blocks) {
  const nums = blocks.map((b) => {
    const m = b.type === "text" && !b.quoted && ARTICLE.exec(b.text);
    return m && !m[2] ? Number(m[1].replaceAll(".", "")) : 0;
  });
  const starts = nums.flatMap((n, i) => (n === 1 ? [i] : []));
  if (starts.length < 2) return 0;
  const runLength = (k) => {
    let last = 0;
    for (let i = starts[k]; i < (starts[k + 1] ?? nums.length); i++) if (nums[i] > last && nums[i] <= last + 3) last = nums[i];
    return last;
  };
  const best = starts.map((_, k) => runLength(k)).reduce((m, v, k, a) => (v > a[m] ? k : m), 0);
  if (best === 0 || runLength(0) > 15 || runLength(best) < runLength(0) * 3) return 0;
  let i = starts[best];
  while (i > 0 && blocks[i - 1].type === "text" && blocks[i - 1].text.length < 200 && !/[.;]$/.test(blocks[i - 1].text) && !nums[i - 1]) i--;
  return i;
}

const NOTE = /^\(?nota\s*:/i;
const NOTE_TARGET = /^\(?nota\s*:.*?\bart\.?\s*(\d+)(?:\s*[.º°o]+)?(?:-([A-Z])\b)?/i;
const ARTICLE_REPEALED = /^\(?nota\s*:\s*o\s+art\.?\s*\d+\S*,?\s+(?:fica\s+|foi\s+)?revogado/i;
const ORIGINAL_WORDING = /^reda[çc][ãa]o original:?$/i;

function takeNotes(blocks, number) {
  let start = blocks.length;
  for (let i = blocks.length - 1; i >= 0 && blocks[i].type === "text"; i--) {
    const { text } = blocks[i];
    if (!NOTE.test(text) && !ORIGINAL_WORDING.test(text)) break;
    const target = NOTE_TARGET.exec(text);
    if (target && `${Number(target[1])}${target[2] ? `-${target[2]}` : ""}` === number) start = i;
  }
  return blocks.splice(start);
}

export function structure(blocks) {
  const doc = { header: [], articles: [], annexes: [], warnings: [] };
  const skip = regulationStart(blocks);
  if (skip) {
    doc.warnings.push(`the approving act (${skip} blocks before art. 1 of the regulation) was left out`);
    blocks = blocks.slice(skip);
  }
  let hierarchy = {};
  let unnamed = null;
  let active = null;
  let last = 0;
  let suffix = "";
  let annex = 0;
  let inQuotes = false;
  let signed = false;

  for (const b of blocks) {
    if (b.type === "table") {
      (active?.blocks ?? doc.header).push(b);
      continue;
    }
    const opens = /^["“]/.test(b.text);
    const closes = /["”]\s*(?:\(NR\)|\(AC\))?\s*[.;]?\s*(?:\([^()]*\)\s*)*$/u.test(b.text);

    const annexMatch = !opens && !inQuotes && b.text.length < 160 && ANNEX.exec(b.text);
    if (annexMatch && doc.articles.length) {
      const n = annexMatch[1] === "ÚNICO" ? 1 : romanToInt(annexMatch[1]);
      if (n > annex && n <= annex + 3) {
        if (n > annex + 1) doc.warnings.push(`annexes: jump from ${annex} to ${n}`);
        annex = n;
        signed = true;
        active = { label: `Anexo ${annexMatch[1]}`, number: String(n), blocks: [b] };
        doc.annexes.push(active);
        continue;
      }
    }

    const articleMatch = !opens && !annex && ARTICLE.exec(b.text);
    if (articleMatch) {
      const n = Number(articleMatch[1].replaceAll(".", ""));
      const s = articleMatch[2] ?? "";
      const follows = (!s && n > last && n <= last + 3) || (s && n === last && s > suffix);
      if (follows && !(b.quoted && inQuotes)) {
        if (n > last + 1) doc.warnings.push(`articles: jump from ${last} to ${n}`);
        inQuotes = false;
        [last, suffix, unnamed] = [n, s, null];
        const number = s ? `${n}-${s}` : String(n);
        const notes = takeNotes(active?.blocks ?? [], number);
        const repealed = b.repealed || notes.some((x) => ARTICLE_REPEALED.test(x.text));
        const [first, ...rest] = [...notes, b];
        active = { number, hierarchy: { ...hierarchy }, blocks: [repealed ? { ...first, repealed } : first, ...rest] };
        doc.articles.push(active);
        continue;
      }
    }

    if (opens) inQuotes = true;
    const insideQuote = inQuotes || (b.quoted && doc.articles.length > 0 && inQuotes);
    if (closes) inQuotes = false;

    if (!annex && doc.articles.length && /^Brasília,\s/.test(b.text) && !insideQuote) {
      signed = true;
      active = null;
      continue;
    }
    const serviceList = signed && !annex && SERVICE_LIST.exec(b.text);
    if (serviceList) {
      annex = 1;
      active = { label: "Lista de serviços", number: "1", blocks: [b] };
      doc.annexes.push(active);
      continue;
    }
    if (signed && !annex) continue;

    const headingMatch = !insideQuote && !annex && b.text.length < 200 && HEADING.exec(b.text);
    if (headingMatch) {
      const level = LEVEL_NAMES[stripAccents(headingMatch[1])];
      const i = LEVELS.indexOf(level);
      hierarchy = Object.fromEntries(Object.entries(hierarchy).filter(([k]) => LEVELS.indexOf(k) < i));
      hierarchy[level] = `${headingMatch[1]} ${headingMatch[2]}${headingMatch[3] ? ` - ${headingMatch[3]}` : ""}`;
      unnamed = headingMatch[3] ? null : level;
      if (doc.articles.length) active = { blocks: [] };
      continue;
    }
    if (unnamed) {
      hierarchy[unnamed] += ` - ${b.text}`;
      unnamed = null;
      continue;
    }
    (active?.blocks ?? doc.header).push({ ...b, quoted: insideQuote });
  }

  const present = new Set(doc.articles.map((a) => Number(a.number.split("-")[0])));
  const missing = [];
  for (let n = 1; n <= last; n++) if (!present.has(n)) missing.push(n);
  if (missing.length) doc.warnings.push(`articles not found: ${missing.join(", ")}`);
  return doc;
}

const citations = (text) =>
  [...text.matchAll(/(Lei Complementar|Emenda Constitucional|Medida Provisória|Decreto|Lei)\s+n[ºo°]\s*([\d.]+)[^()]*?de\s+(\d{4})/gu)]
    .map((m) => `${m[1]} nº ${m[2]}/${m[3]}`);

export function findPending(doc) {
  const top = doc.header.filter((b) => b.type === "text").map((b) => b.text).join(" ");
  const pending = [...top.matchAll(/\(Vide ([^()]*)\)/gu)].flatMap((m) => citations(m[1]));
  const notes = new Set(amendingLaws(doc));
  return [...new Set(pending)].filter((v) => !notes.has(v));
}

function amendingLaws(doc) {
  const texts = [...doc.articles, ...doc.annexes].flatMap((p) => p.blocks).filter((b) => b.type === "text" && !b.quoted);
  return [...new Set(texts.flatMap((b) => (b.text.match(CHANGE_NOTE) ?? []).flatMap(citations)))];
}

const cell = (t) => t.replaceAll("|", "\\|");
function tableMd(rows) {
  const n = Math.max(...rows.map((l) => l.length));
  const row = (l) => `| ${Array.from({ length: n }, (_, i) => cell(l[i] ?? "")).join(" | ")} |`;
  return [row(rows[0]), `|${" --- |".repeat(n)}`, ...rows.slice(1).map(row)].join("\n");
}
export const bodyMd = (blocks) =>
  blocks.map((b) => (b.type === "table" ? tableMd(b.rows) : b.quoted ? `> ${b.text}` : b.text)).join("\n\n");

const yamlQuote = (v) => JSON.stringify(v);
function frontmatter(fields) {
  const rows = Object.entries(fields).flatMap(([k, v]) => {
    if (Array.isArray(v)) return v.length ? [`${k}:`, ...v.map((x) => `  - ${yamlQuote(x)}`)] : [`${k}: []`];
    if (v && typeof v === "object") {
      const e = Object.entries(v);
      return e.length ? [`${k}:`, ...e.map(([a, x]) => `  ${a}: ${yamlQuote(x)}`)] : [];
    }
    return [`${k}: ${typeof v === "boolean" ? v : yamlQuote(v)}`];
  });
  return `---\n${rows.join("\n")}\n---\n`;
}

export const convert = (html, law) => build(extractBlocks(html), law);

export function build({ blocks, anchors, warnings = [] }, law) {
  const doc = structure(blocks);
  doc.warnings.push(...warnings);
  const files = new Map();
  const folder = law.id;
  const local = Object.fromEntries(["applies_to", "consolidated_through", "warning"].filter((k) => law[k]).map((k) => [k, law[k]]));

  if (!doc.articles.length && law.allow_no_articles) {
    files.set("text.md", `${frontmatter({ law: folder, ...local, source: law.url })}\n# ${law.name}\n\n${bodyMd(blocks)}\n`);
  }

  const link = (candidates) => {
    const a = candidates.find((c) => anchors.has(c));
    return a ? `${law.url}#${a}` : law.url;
  };

  const write = (part, name, title, fields) => {
    const texts = part.blocks.filter((b) => b.type === "text");
    const amendments = [...new Set(texts.filter((b) => !b.quoted).flatMap((b) => (b.text.match(CHANGE_NOTE) ?? []).flatMap(citations)))];
    const target = (n, s) => `lc-214-2025/art-${n.padStart(3, "0")}${s ? `-${s.toLowerCase()}` : ""}`;
    const related = folder === "lc-214-2025" ? [] : [...new Set(texts.flatMap((b) => [
      ...b.links.map((h) => /lcp214\.htm#art(\d+)([a-z]?)(?![a-z])/i.exec(h)).filter(Boolean),
      ...b.text.matchAll(/art\.\s*(\d+)\s*[ºo°]?(?:-([A-Z]))?(?:,[^;()]{0,60}?)?,?\s+da Lei Complementar n[ºo°]\s*214\b/giu),
    ]).map((m) => target(m[1], m[2])))];
    const fm = frontmatter({ law: folder, ...local, ...fields, repealed: Boolean(part.blocks[0].repealed), amended_by: amendments, ...(related.length ? { related } : {}) });
    files.set(`${name}.md`, `${fm}\n# ${law.name}, ${title}\n\n${bodyMd(part.blocks)}\n`);
  };

  for (const a of doc.articles) {
    const [n, s] = a.number.split("-");
    const slug = `art-${n.padStart(3, "0")}${s ? `-${s.toLowerCase()}` : ""}`;
    write(a, slug, `art. ${a.number}`, {
      article: a.number,
      hierarchy: a.hierarchy,
      source: link([`art${n}${s ? s.toLowerCase() : ""}`, `art${n}${s ? `-${s.toLowerCase()}` : ""}`, `art${n}${s ?? ""}`]),
    });
  }
  for (const x of doc.annexes) {
    write(x, `annex-${x.number.padStart(2, "0")}`, x.label, { annex: x.label, source: link([`anexo${x.number}`, `anexo${x.label.split(" ")[1].toLowerCase()}`]) });
  }

  return {
    files,
    summary: {
      articles: doc.articles.length,
      annexes: doc.annexes.length,
      tables: [...doc.articles, ...doc.annexes].flatMap((p) => p.blocks).filter((b) => b.type === "table").length,
      repealed: [...doc.articles, ...doc.annexes].filter((p) => p.blocks[0].repealed).length,
      warnings: doc.warnings,
      pending: findPending(doc),
      amended_by: amendingLaws(doc),
    },
  };
}
