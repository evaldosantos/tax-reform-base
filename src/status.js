import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { readState, readMap } from "./state.js";

const map = readMap(".");
const state = readState(".");
const MAX_HOURS = 48;
const MAX_HOURS_LOCAL = 9 * 24;
const dateOf = (iso) => iso.slice(0, 10);
let issues = 0;

const row = (mark, text) => {
  if (mark !== "OK" && mark !== "MANUAL") issues++;
  console.log(`${mark.padEnd(9)} ${text}`);
};
const markOf = (e, limit = MAX_HOURS) => {
  if (e?.needs_ocr) return "MANUAL";
  if (!e?.checked_at) return "NEVER";
  if (e.error) return "ERROR";
  if (Date.now() - Date.parse(e.checked_at) > limit * 3600_000) return "STALE";
  if (e.pending?.length) return "PENDING";
  return e.awaiting_review ? "REVIEW" : "OK";
};
const details = (e) => [
  e?.checked_at && `checked on ${dateOf(e.checked_at)}`,
  e?.pending?.length && `not yet consolidated: ${e.pending.join(", ")}`,
  e?.not_in_map?.length && `not in map: ${e.not_in_map.join(", ")}`,
  e?.awaiting_review && `${e.awaiting_review} files changed in the last run`,
  e?.needs_ocr && "scanned PDF, needs OCR",
  e?.error && `last failure: ${e.error}`,
].filter(Boolean).join("; ");

for (const n of map.laws) {
  if (n.auto === false && !state[n.id]?.checked_at) row("MANUAL", `${n.name}: check at ${n.url}`);
  else row(markOf(state[n.id], n.applies_to ? MAX_HOURS_LOCAL : MAX_HOURS), `${n.name}: ${[details(state[n.id]) || "not fetched yet", n.warning].filter(Boolean).join("; ")}`);
}
for (const c of map.collections ?? []) {
  const e = state[c.id];
  row(markOf(e), `${c.name}: ${e?.acts ? `${Object.keys(e.acts).length} acts; ` : ""}${details(e) || "not fetched yet"}`);
  for (const a of Object.values(e?.acts ?? {}).filter((x) => x.needs_ocr)) row("MANUAL", `${a.name}: scanned PDF, read it at ${a.url}`);
}
for (const n of map.news ?? []) row(markOf(state[`news-${n.id}`]), `News, ${n.name}: ${details(state[`news-${n.id}`]) || "not fetched yet"}`);

const d = state.dou;
row(markOf(d), `Official gazette: ${d?.read_until ? `read through ${d.read_until}` : "not read yet"}${d?.error ? `; last failure: ${d.error}` : ""}`);

const updates = existsSync("updates") ? readdirSync("updates").filter((f) => f.endsWith(".md")) : [];
const open = updates.filter((f) => /^reviewed: false$/m.test(readFileSync(join("updates", f), "utf8")));
if (open.length) {
  issues++;
  console.log(`\n${open.length} updates to review:`);
  for (const f of open.sort().reverse().slice(0, 15)) console.log(`  updates/${f}`);
}
console.log(issues ? `\nThe base is NOT consolidated: ${issues} open items.` : "\nEvery tracked source is checked and reviewed. Manual sources are not counted.");
