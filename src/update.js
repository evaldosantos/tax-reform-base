import { readdirSync, existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { download, downloadBytes, decode, isPdf } from "./download.js";
import { findPdf, readCollection, readNews } from "./collections.js";
import { extractBlocks, build } from "./convert.js";
import { saveState, saveUpdate, saveFolder, readState, readMap } from "./state.js";
import { pdfBlocks } from "./pdf.js";
import { NOT_READ, fillUnread } from "./news.js";

const { values: opts } = parseArgs({
  options: { only: { type: "string" }, group: { type: "string" }, file: { type: "string" }, force: { type: "boolean", default: false }, root: { type: "string", default: "." } },
});
if (opts.file && !opts.only) {
  console.error("--file requires --only with the law id.");
  process.exit(2);
}

const { laws, collections = [], news = [] } = readMap(opts.root);
const selected = (x) => (opts.only || opts.group || !x.applies_to) && (!opts.only || x.id === opts.only) && (!opts.group || x.id.startsWith(`${opts.group}/`));
const targets = laws.filter((n) => selected(n) && (n.auto !== false || opts.file));
const collectionTargets = opts.file ? [] : collections.filter(selected);
const newsTargets = opts.file ? [] : news.filter(selected);
if (!targets.length && !collectionTargets.length && !newsTargets.length) {
  console.error(`Nothing to fetch${opts.only || opts.group ? ` for ${opts.only ?? opts.group}` : ""}.`);
  process.exit(2);
}

const byName = new Map(laws.map((n) => [n.name, n]));
const state = readState(opts.root);
const normalize = (t) => t.replace(/<[^>]+>/g, " ").replace(/&nbsp;|\u00a0/g, " ").replace(/&ordm;|&#186;|°/g, "º").replace(/\s+/g, " ").toUpperCase();
const now = () => new Date().toISOString();
let failures = 0;

function fail(id, error, optional = false) {
  if (error.code === "NEEDS_OCR") {
    state[id] = { ...state[id], needs_ocr: true };
    delete state[id].error;
    delete state[id].error_at;
    console.log(`MANUAL ${id}: ${error.message}`);
    return;
  }
  if (!optional) failures++;
  state[id] = { ...state[id], error: error.message, error_at: now() };
  console.error(`${optional ? "SKIP " : "FAIL "} ${id}: ${error.message}`);
}

async function convertBytes(bytes, type, law) {
  if (isPdf(bytes)) {
    const parsed = await pdfBlocks(bytes);
    const text = parsed.blocks.map((b) => b.text).join(" ");
    if (law.expects && !normalize(text).includes(law.expects.toUpperCase())) throw new Error(`the PDF does not contain "${law.expects}"`);
    return build(parsed, { ...law, allow_no_articles: true });
  }
  const html = decode(bytes, type);
  if (law.expects && !normalize(html).includes(law.expects.toUpperCase())) throw new Error(`the page does not contain "${law.expects}"`);
  const r = build(extractBlocks(html), law);
  if (!r.summary.articles) throw new Error("no articles found");
  return r;
}

for (const law of targets) {
  try {
    let downloaded = opts.file ? { bytes: readFileSync(opts.file), type: "" } : await downloadBytes(law.url);
    if (!opts.file && law.pdf_link) {
      const pdf = findPdf(decode(downloaded.bytes, downloaded.type), law.url, law.pdf_link);
      downloaded = await downloadBytes(pdf);
      law.url = pdf;
    }
    const { bytes, type } = downloaded;
    const { files, summary } = await convertBytes(bytes, type, law);
    const changed = saveFolder(join(opts.root, "base", law.id), files, opts);

    const recent = (v) => !law.applies_to && Number(v.slice(-4)) >= 2023;
    summary.pending = summary.pending.filter((v) => recent(v) && (!byName.has(v) || byName.get(v).amends?.includes(law.id)));
    const notInMap = [...new Set([...summary.pending, ...summary.amended_by])].filter((v) => recent(v) && !byName.has(v));

    state[law.id] = {
      status: summary.pending.length ? "amended, awaiting consolidation" : "no pending amendment on the page",
      checked_at: now(),
      changed_at: changed ? now() : state[law.id]?.changed_at,
      awaiting_review: changed,
      ...summary,
      not_in_map: notInMap,
    };
    console.log(`ok    ${law.id}: ${summary.articles} articles, ${summary.annexes} annexes, ${changed} files changed`);
    for (const v of summary.pending) console.log(`      PENDING: ${v} cited at the top, not yet in the articles`);
    for (const v of notInMap) console.log(`      NOT IN MAP: ${v} changes this law; consider adding it to laws.yml`);
    for (const a of [law.warning, ...summary.warnings].filter(Boolean)) console.log(`      warning: ${a}`);
  } catch (error) {
    fail(law.id, error, law.optional);
  }
}

for (const c of collectionTargets) {
  try {
    const acts = readCollection(await download(c.url), c.url);
    const previous = state[c.id]?.acts ?? {};
    if (!acts.length) throw new Error("no PDF acts found; the page layout may have changed");
    if (acts.length < Object.keys(previous).length * 0.8) throw new Error(`the list shrank from ${Object.keys(previous).length} to ${acts.length} acts`);

    const record = {};
    const errors = [];
    let changed = 0;
    for (const act of acts) {
      const folder = join(opts.root, "base", c.id, act.id);
      if (previous[act.id]?.needs_ocr && previous[act.id].url === act.url && !opts.force) {
        record[act.id] = previous[act.id];
        continue;
      }
      const ready = existsSync(folder) && readdirSync(folder).length > 0;
      if (ready && previous[act.id]?.url === act.url && !previous[act.id].error && !opts.force) {
        record[act.id] = previous[act.id];
        continue;
      }
      try {
        const { bytes, type } = await downloadBytes(act.url);
        if (!isPdf(bytes)) throw new Error("the link did not return a PDF");
        const { files, summary } = await convertBytes(bytes, type, { ...act, id: `${c.id}/${act.id}` });
        changed += saveFolder(folder, files, { force: true });
        record[act.id] = { name: act.name, url: act.url, articles: summary.articles, warnings: summary.warnings };
        console.log(`ok    ${c.id}/${act.id}: ${summary.articles || "no"} articles`);
        for (const a of summary.warnings) console.log(`      warning: ${a}`);
      } catch (error) {
        if (error.code === "NEEDS_OCR") {
          record[act.id] = { name: act.name, url: act.url, needs_ocr: true };
          console.log(`MANUAL ${c.id}/${act.id}: ${error.message}`);
          continue;
        }
        record[act.id] = { name: act.name, url: act.url, error: error.message };
        errors.push(`${act.name}: ${error.message}`);
      }
    }
    state[c.id] = { checked_at: now(), awaiting_review: changed, acts: record };
    if (errors.length) {
      failures++;
      state[c.id].error = `${errors.length} of ${acts.length} acts failed`;
      for (const e of errors) console.error(`FAIL  ${c.id}: ${e}`);
    }
    console.log(`ok    ${c.id}: ${acts.length} acts listed, ${changed} files changed`);
  } catch (error) {
    fail(c.id, error);
  }
}

for (const n of newsTargets) {
  const id = `news-${n.id}`;
  try {
    const items = readNews(await download(n.url), n.url);
    if (!items.length) throw new Error("no news found; the page layout may have changed");
    const seen = new Set(state[id]?.seen ?? []);
    const fresh = items.filter((i) => !seen.has(i.link));
    for (const i of fresh) {
      saveUpdate(opts.root, { date: now().slice(0, 10), title: i.title, origin: n.name, source: i.link, text: NOT_READ });
      console.log(`NEW   ${n.name}: ${i.title}`);
    }
    for (const r of await fillUnread(opts.root, n.name, download)) console.log(r.error ? `WAIT  ${r.name}: ${r.error}; will try again in the next run` : `ok    ${r.name}: text saved`);
    state[id] = { checked_at: now(), seen: [...new Set([...seen, ...items.map((i) => i.link)])].slice(-300) };
  } catch (error) {
    fail(id, error);
  }
}

saveState(opts.root, state);
process.exit(failures ? 1 : 0);
