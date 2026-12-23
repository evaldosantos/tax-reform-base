import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const START = /^["“]?(?:Art\.\s*\d+(?:\.\d{3})*\s*(?:\.?\s*[ºo°])?(?:-[A-Z])?\.?\s*(?=[\p{Lu}("“.…–—-]|$)|§\s*\d+|Parágrafo único|[IVXLCDM]+(?:-[A-Z])?\s*[-–—]\s|[a-z]\)\s|\d{1,2}\.\s|ANEXO\b|(?:LIVRO|TÍTULO|CAPÍTULO|SEÇÃO|Seção|SUBSEÇÃO|Subseção)\s+[IVXLC]+\b)/u;
const TOC_LINE = /[.…]{6,}\s*\d{1,4}$/u;
const GAZETTE_PRINT = /^(?:https?:\/\/\S*in\.gov\.br\S*.*|DI[ÁA]RIO OFICIAL DA UNI[ÃA]O|Este conteúdo não substitui o publicado.*|(?:P[áa]gina\s+)?\d+\s*(?:\/|de)\s*\d+|\d{1,4})$/iu;
const clean = (t) => t.replace(/[\s\u00a0]+/g, " ").replace(/\s+([,;:.)])/g, "$1").trim();
const key = (t) => t.replace(/\d+/g, "#");

function pageRows(items) {
  const rows = [];
  const measured = items.filter((it) => it.str.trim()).map((it) => ({
    x: it.transform[4], y: it.transform[5], end: it.transform[4] + it.width, str: it.str,
    height: Math.abs(it.transform[3]) || it.height || 10,
  }));
  measured.sort((a, b) => b.height - a.height);
  for (const it of measured) {
    let best = null;
    for (const l of rows) {
      const d = Math.abs(l.y - it.y);
      const small = it.height < l.height * 0.8;
      if (d < l.height * (small ? 0.75 : 0.35) && (!best || d < best.d)) best = { l, d, small };
    }
    if (!best) { rows.push({ y: it.y, height: it.height, items: [it] }); continue; }
    if (best.small && it.y > best.l.y && /^[oa]\s*$/.test(it.str)) it.str = it.str.trim() === "o" ? "º" : "ª";
    best.l.items.push(it);
  }
  return rows.sort((a, b) => b.y - a.y).map((l) => {
    l.items.sort((a, b) => a.x - b.x);
    let text = "";
    let end = null;
    let columns = 0;
    for (const it of l.items) {
      const gap = end === null ? 0 : it.x - end;
      if (gap > l.height * 2.5) { text = `${text.trimEnd()} | `; columns++; }
      else if (gap > l.height * 0.15 && !/^[ºª]$/.test(it.str) && !text.endsWith(" ")) text += " ";
      text += it.str;
      end = it.end;
    }
    return { y: l.y, height: l.height, x: l.items[0].x, text: clean(text), columns };
  });
}

export async function pdfBlocks(bytes) {
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, isEvalSupported: false, verbosity: 0 }).promise;
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const content = await (await pdf.getPage(n)).getTextContent();
    pages.push(pageRows(content.items.filter((i) => "str" in i)));
  }
  const total = pages.flat().reduce((s, l) => s + l.text.length, 0);
  if (total < 40 * pages.length) throw Object.assign(new Error("PDF has no text (probably scanned); it needs OCR"), { code: "NEEDS_OCR" });

  const counts = new Map();
  const edges = (p) => [...p.slice(0, 3), ...p.slice(-3)];
  for (const p of pages) for (const k of new Set(edges(p).map((l) => key(l.text)))) counts.set(k, (counts.get(k) ?? 0) + 1);
  const repeated = (p, l) => pages.length >= 3 && edges(p).includes(l) && counts.get(key(l.text)) >= pages.length * 0.6;

  const blocks = [];
  let active = null;
  let tables = 0;
  const close = () => { if (active) blocks.push({ type: "text", text: clean(active), links: [], quoted: false }); active = null; };

  for (const p of pages) {
    let previous = null;
    for (const l of p) {
      if (!l.text || repeated(p, l) || GAZETTE_PRINT.test(l.text) || TOC_LINE.test(l.text)) continue;
      const spaced = previous && previous.y - l.y > Math.max(l.height, previous.height) * 2.1;
      if (l.columns) { close(); tables++; active = l.text; close(); }
      else if (active === null || START.test(l.text) || (spaced && /[.;:)"”]$/.test(active))) { close(); active = l.text; }
      else active = /\p{Ll}-$/u.test(active) && /^\p{Ll}/u.test(l.text) ? active + l.text : `${active} ${l.text}`;
      previous = l;
    }
  }
  close();
  return { blocks, anchors: new Set(), warnings: tables ? [`${tables} rows in columns: check the tables against the original PDF`] : [], pages: pdf.numPages };
}
