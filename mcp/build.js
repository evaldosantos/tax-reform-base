import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { parse } from "yaml";
import { readMap, readState, slug } from "../src/state.js";
import { buildEvents, gazetteCoverage } from "./events.js";
import { hashOf, rowidOf, splitText } from "./parts.js";
import { SCHEMA } from "./schema.js";

function readDoc(file) {
  const [, header, body] = /^---\n([\s\S]*?)\n---\n+([\s\S]*)$/.exec(readFileSync(file, "utf8"));
  const [, title, text] = /^# (.*)\n+([\s\S]*)$/.exec(body);
  return { fields: parse(header), title, text: text.trim() };
}

const markdownIn = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".md")).map((f) => join(dir, f)).sort()
    : [];

const idOf = (dir, file) => relative(dir, file).split(sep).join("/").replace(/\.md$/, "");

function lawDocs(root) {
  const dir = join(root, "base");
  return markdownIn(dir).map((file) => {
    const { fields, title, text } = readDoc(file);
    const { law, hierarchy = {}, applies_to = null, source, repealed = false, amended_by = [], related = [], warning, consolidated_through } = fields;
    return {
      id: idOf(dir, file), kind: "law", law, title, hierarchy: Object.values(hierarchy).join(" > "), applies_to, url: source,
      date: null, repealed, meta: { amended_by, warning, consolidated_through }, text, links: related,
    };
  });
}

function markReplaced(map, docs) {
  const available = new Set(docs.map((d) => d.law));
  const replacements = new Map(map.laws.filter((l) => available.has(l.replaced_by)).map((l) => [l.id, `${map.laws.find((n) => n.id === l.replaced_by).name} (${l.replaced_by})`]));
  return docs.map((d) => (replacements.has(d.law) ? { ...d, meta: { ...d.meta, replaced_by: replacements.get(d.law) } } : d));
}

function updateDocs(root) {
  const dir = join(root, "updates");
  return markdownIn(dir).map((file) => {
    const { fields, title, text } = readDoc(file);
    const { date, published, origin, source, priority = "normal", reviewed = false, affects = [] } = fields;
    return {
      id: `updates/${idOf(dir, file)}`, kind: "update", law: "updates", title, hierarchy: "", applies_to: null, url: source,
      date: published ?? date, repealed: false, meta: { origin, priority, reviewed }, text, links: affects,
    };
  });
}

const LONG_TEXT = 40_000;
const isQuoted = (line) => line.startsWith("> ");

function weightOf(doc) {
  const size = (list) => list.reduce((sum, line) => sum + line.length, 0);
  const all = doc.text.split("\n");
  if (doc.meta.replaced_by) return 0.35;
  if (doc.text.length > LONG_TEXT) return 0.5;
  return size(all.filter(isQuoted)) > size(all) / 2 ? 0.35 : 1;
}

const quotedArticles = (doc, law) =>
  [...doc.text.matchAll(/^> ["“]Art\. ?(\d+)[º°o.]*(?:-([A-Z]))?/gm)].map((m) => `${law}/art-${m[1].padStart(3, "0")}${m[2] ? `-${m[2].toLowerCase()}` : ""}`);

function amendmentRows(map, checks, docs) {
  const byLaw = Map.groupBy(docs, (d) => d.law);
  const rows = [];
  const add = (law, doc) => {
    rows.push([law, "", doc.id]);
    for (const article of new Set(quotedArticles(doc, law))) rows.push([law, article, doc.id]);
  };
  for (const law of map.laws) {
    for (const name of checks[law.id]?.pending ?? []) {
      const amending = map.laws.find((l) => l.name === name);
      for (const doc of byLaw.get(amending?.id) ?? []) if (doc.text.split("\n").some(isQuoted)) add(law.id, doc);
    }
  }
  for (const doc of docs) {
    const collection = (map.collections ?? []).find((c) => doc.law.startsWith(`${c.id}/`));
    const cited = collection && /((?:Resolução|Ato(?: Técnico)? Conjunto|Portaria Conjunta) [\w/ -]*?n[º°o] \d+), de [^,]*?de (\d{4}),? passam? a vigorar/iu.exec(doc.text.slice(0, 600));
    const law = cited && `${collection.id}/${slug(cited[1])}-${cited[2]}`;
    if (law && law !== doc.law && byLaw.has(law)) add(law, doc);
  }
  return rows;
}

function stateOf(entry, check, documents) {
  if (check?.needs_ocr) return "missing: scanned PDF";
  if (!documents) return entry.auto === false ? "missing: manual source" : "missing: not fetched";
  if (check?.error) return "last check failed";
  return "available";
}

function sourceRows(map, checks, docs) {
  return [...map.laws, ...(map.collections ?? [])].map((entry) => {
    const check = checks[entry.id];
    const documents = docs.filter((d) => d.law === entry.id || d.law.startsWith(`${entry.id}/`)).length;
    return {
      id: entry.id, name: entry.name, applies_to: entry.applies_to ?? null, url: entry.url, state: stateOf(entry, check, documents),
      checked_at: check?.checked_at ?? null, pending: check?.pending ?? [], warning: entry.warning ?? null, documents,
    };
  });
}

function docStatements(doc) {
  const parts = splitText(doc.text);
  const row = [doc.id, doc.kind, doc.law, doc.title, doc.hierarchy, doc.applies_to, doc.url, doc.date, doc.repealed ? 1 : 0, weightOf(doc), JSON.stringify(doc.meta), parts.length, rowidOf(doc.id, 1), doc.hash];
  return [
    ["INSERT INTO docs VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ...row],
    ...parts.flatMap((text, i) => [
      ["INSERT INTO parts VALUES (?, ?, ?)", rowidOf(doc.id, i + 1), doc.id, i + 1],
      ["INSERT INTO docs_fts (rowid, title, hierarchy, text) VALUES (?, ?, ?, ?)", rowidOf(doc.id, i + 1), doc.title, doc.hierarchy, text],
    ]),
    ...[...new Set(doc.links)].map((target) => ["INSERT INTO links VALUES (?, ?)", doc.id, target]),
  ];
}

const removeStatements = (id, parts) => [
  ...Array.from({ length: parts }, (_, i) => rowidOf(id, i + 1)).flatMap((rowid) => [
    ["DELETE FROM docs_fts WHERE rowid = ?", rowid],
    ["DELETE FROM parts WHERE rowid = ?", rowid],
  ]),
  ["DELETE FROM links WHERE doc = ?", id],
  ["DELETE FROM docs WHERE id = ?", id],
];

export function buildIndex(root, published = []) {
  const checks = readState(root);
  const map = readMap(root);
  const docs = [...markReplaced(map, lawDocs(root)), ...updateDocs(root)].map((d) => ({ ...d, hash: hashOf(d) }));
  const before = new Map(published.map((d) => [d.id, d]));
  const now = new Set(docs.map((d) => d.id));
  const changed = docs.filter((d) => before.get(d.id)?.hash !== d.hash);
  const removed = published.filter((d) => !now.has(d.id));
  const { laws, events } = buildEvents(map, checks, docs);
  const statements = [
    ...SCHEMA.map((sql) => [sql]),
    ...removed.flatMap((d) => removeStatements(d.id, d.parts)),
    ...changed.flatMap((d) => [...(before.has(d.id) ? removeStatements(d.id, before.get(d.id).parts) : []), ...docStatements(d)]),
    ["DELETE FROM amendments"],
    ...amendmentRows(map, checks, docs).map((row) => ["INSERT OR IGNORE INTO amendments VALUES (?, ?, ?)", ...row]),
    ["DELETE FROM sources"],
    ...sourceRows(map, checks, docs).map((s) => ["INSERT INTO sources VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", s.id, s.name, s.applies_to, s.url, s.state, s.checked_at, JSON.stringify(s.pending), s.warning, s.documents]),
    ["DELETE FROM known_laws"],
    ...laws.map((l) => ["INSERT OR IGNORE INTO known_laws VALUES (?, ?, ?, ?, ?)", l.id, l.name, l.applies_to ?? null, l.url, l.watched ? 1 : 0]),
    ["DELETE FROM events"],
    ...events.map((e) => ["INSERT INTO events VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", e.id, e.date, e.title, e.url, e.doc, e.kind, e.origin, e.reviewed ? 1 : 0, e.summary ?? ""]),
    ["DELETE FROM event_laws"],
    ...events.flatMap((e) => [...e.relations].map(([law, r]) => ["INSERT INTO event_laws VALUES (?, ?, ?, ?)", e.id, law, r.relation, JSON.stringify([...r.articles])])),
    ["INSERT OR REPLACE INTO info VALUES (?, ?)", "gazette_read_until", checks.dou?.read_until ?? null],
    ["INSERT OR REPLACE INTO info VALUES (?, ?)", "gazette_coverage", JSON.stringify(gazetteCoverage(checks))],
  ].map(([sql, ...params]) => ({ sql, params }));
  return { statements, documents: docs.length, changed: changed.length, removed: removed.length };
}
