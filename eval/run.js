import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { createStore } from "../mcp/search.js";
import { openIndex } from "../mcp/sqlite.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const questions = parse(readFileSync(new URL("questions.yml", import.meta.url), "utf8"));
const store = createStore(openIndex(root).query);

let failures = 0;
for (const [i, { question, search = [], changes, place, documents = [], missing }] of questions.entries()) {
  const results = await Promise.all(search.map((query) => store.search({ query, place })));
  const listed = changes ? await store.changes(changes) : null;
  if (listed) results.push({ laws: [...listed.amends, ...listed.applies, ...listed.others].map((e) => ({ id: e.doc })), amendments: [], updates: [], missing: [] });
  const found = new Set(results.flatMap((r) => [...r.laws, ...r.amendments, ...r.updates].map((d) => d.id)));
  const gaps = new Set(results.flatMap((r) => r.missing.map((s) => s.id)));
  const lost = [...documents.filter((ids) => !ids.split("|").some((id) => found.has(id))), ...(missing && !gaps.has(missing) ? [missing] : [])];
  if (lost.length) failures++;
  console.log(`${lost.length ? "FAIL" : "ok  "} ${String(i + 1).padStart(2)}. ${question}`);
  for (const id of lost) console.log(`         not found: ${id}`);
}
console.log(`\n${questions.length - failures} of ${questions.length} searches found the right text`);
process.exit(failures ? 1 : 0);
