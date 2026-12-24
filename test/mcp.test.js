import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildIndex } from "../mcp/build.js";
import { toMatch } from "../mcp/search.js";
import { createServer } from "../mcp/server.js";
import { openIndex } from "../mcp/sqlite.js";

const root = mkdtempSync(join(tmpdir(), "mcp-"));
const put = (path, text) => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const law = (path, fields, title, text) => put(`base/${path}.md`, `---\nlaw: "${dirname(path)}"\nsource: "https://example.gov.br/${path}"\n${fields}---\n\n# ${title}\n\n${text}\n`);

put("laws.yml", `laws:
  - {id: lc-1-2025, name: "Lei Complementar nº 1/2025", url: "https://example.gov.br/1"}
  - {id: lc-2-2026, name: "Lei Complementar nº 2/2026", url: "https://example.gov.br/2", amends: [lc-1-2025], date: "2026-12-18"}
  - {id: mp-3-2026, name: "Medida Provisória nº 3/2026", url: "https://example.gov.br/3", replaced_by: lei-4-2026}
  - {id: lei-4-2026, name: "Lei nº 4/2026", url: "https://example.gov.br/4"}
  - {id: mp-5-2026, name: "Medida Provisória nº 5/2026", url: "https://example.gov.br/5", replaced_by: lei-6-2026}
  - {id: lei-6-2026, name: "Lei nº 6/2026", url: "https://example.gov.br/6"}
collections:
  - {id: acts, name: Acts, url: "https://example.gov.br/acts"}
`);
put("local.yml", `laws:
  - {id: rmf/a, name: Tax Code A, applies_to: Municipality of Eusébio, url: "https://example.gov.br/a"}
  - {id: rmf/b, name: Tax Code B, applies_to: Municipality of Maracanaú, url: "https://example.gov.br/b", auto: false}
`);
put("checks.json", JSON.stringify({
  "lc-1-2025": { checked_at: "2026-12-23T10:00:00Z", pending: ["Lei Complementar nº 2/2026"] },
  "rmf/a": { checked_at: "2026-12-21T10:00:00Z" },
  dou: { read_until: "2026-12-22", days: { "2026-12-19": {}, "2026-12-20": {}, "2026-12-22": {} } },
}));
law("lc-1-2025/art-007", 'article: "7"\n', "Lei Complementar nº 1/2025, art. 7", "Art. 7º O crédito sobre operações será apropriado em 30 dias.");
law("lc-1-2025/annex-01", 'annex: "Anexo I"\n', "Lei Complementar nº 1/2025, Anexo I", "Tabela. ".repeat(6000));
law("lc-2-2026/art-001", 'article: "1"\n', "Lei Complementar nº 2/2026, art. 1", "Art. 1º A Lei Complementar nº 1 passa a vigorar com as seguintes alterações:\n\n> “Art. 7º O crédito será apropriado em 60 dias, na forma do regulamento da operação.” (NR)");
law("rmf/a/art-001", 'article: "1"\napplies_to: "Municipality of Eusébio"\n', "Tax Code A, art. 1", "Art. 1º O crédito do ISS segue esta lei.");
law("acts/resolucao-cgibs-6-2026/art-005", 'article: "5"\n', "RESOLUÇÃO CGIBS Nº 6, art. 5", "Art. 5º Brinde é tributado.");
law("acts/resolucao-cgibs-23-2026/art-001", 'article: "1"\n', "RESOLUÇÃO CGIBS Nº 23, art. 1", "Art. 1º A Resolução CGIBS nº 6, de 30 de abril de 2026, passa a vigorar com as seguintes alterações:\n\n> “Art. 5º.......\n\n> § 1º Brinde novo.” (NR)");
law("mp-3-2026/art-001", 'article: "1"\n', "Medida Provisória nº 3/2026, art. 1", "Art. 1º O fator de conversão das bebidas é 1,23.");
law("lei-4-2026/art-019", 'article: "19"\n', "Lei nº 4/2026, art. 19", "Art. 19. O fator de conversão das bebidas é 1,23, nos termos desta Lei.");
law("mp-5-2026/art-001", 'article: "1"\n', "Medida Provisória nº 5/2026, art. 1", "Art. 1º Fumígenos.");
for (const n of [1, 2, 3, 4, 5, 6]) law(`rmf/a/art-01${n}`, `article: "1${n}"\napplies_to: "Municipality of Eusébio"\n`, `Tax Code A, art. 1${n}`, `Art. 1${n}. Incentivo municipal de turismo, faixa ${n}.`);
law("lc-1-2025/art-020", 'article: "20"\n', "Lei Complementar nº 1/2025, art. 20", "Art. 20. Incentivo federal de turismo.");
put("updates/2026-12-21-x.md", '---\ndate: "2026-12-21"\ntitle: "Prazo adiado"\norigin: "STF"\nsource: "https://example.gov.br/stf"\npriority: "high"\nreviewed: false\naffects: ["lc-1-2025"]\n---\n\n# Prazo adiado\n\nCobrança adiada.\n');

let client;
const call = async (name, args = {}) => {
  const r = await client.callTool({ name, arguments: args });
  return { text: r.content[0].text, isError: r.isError };
};

before(async () => {
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createServer(openIndex(root).query).connect(a);
  client = new Client({ name: "test", version: "1" });
  await client.connect(b);
});
after(() => client.close());

test("search terms ignore accents, plurals and stop words", () => {
  assert.equal(toMatch("Créditos das operações", "AND"), '"credito"* AND "operac"*');
  assert.equal(toMatch('de "*) OR', "AND"), '"or"');
});

test("search returns the law, the pending amendment, the linked update and the dates", async () => {
  const { text } = await call("search", { query: "prazo do crédito nas operações" });
  assert.match(text, /## Law[\s\S]*lc-1-2025\/art-007[\s\S]*Prazo adiado[\s\S]*Not reviewed/);
  assert.match(text, /AMENDED, NOT YET IN THE TEXT: Lei Complementar nº 2\/2026/);
  assert.match(text, /last checked 2026-12-23[\s\S]*read through 2026-12-22[\s\S]*not tax advice/);
  assert.doesNotMatch(text, /Tax Code A/);
});

test("local rules appear only for the place asked, and gaps are stated", async () => {
  assert.match((await call("search", { query: "crédito ISS", place: "Eusebio" })).text, /Applies only to: Municipality of Eusébio/);
  assert.match((await call("search", { query: "crédito ISS", place: "Maracanaú" })).text, /Not in the base for this place[\s\S]*Tax Code B: missing: manual source/);
  assert.match((await call("search", { query: "crédito ISS", place: "Recife" })).text, /"Recife" is not covered/);
});

test("an article shows the act that changes it, by map and by citation", async () => {
  assert.match((await call("get_article", { ids: ["lc-1-2025/art-7"] })).text, /AMENDED, NOT YET IN THE TEXT BELOW[\s\S]*lc-2-2026\/art-001/);
  assert.match((await call("get_article", { ids: ["acts/resolucao-cgibs-6-2026/art-005"] })).text, /resolucao-cgibs-23-2026\/art-001/);
});

test("long texts come in parts and unknown ids are errors", async () => {
  assert.match((await call("get_article", { ids: ["lc-1-2025/annex-01"], part: 2 })).text, /Part 2 of 3/);
  assert.equal((await call("get_article", { ids: ["lc-9/art-001"] })).isError, true);
});

test("several articles open in one call, with the dates only once", async () => {
  const { text, isError } = await call("get_article", { ids: ["lc-1-2025/art-007", "rmf/a/art-001", "lc-9/art-001"] });
  assert.equal(isError, undefined);
  assert.match(text, /No document with id lc-9\/art-001[\s\S]*30 dias[\s\S]*ISS segue/);
  assert.equal(text.match(/## Freshness/g).length, 1);
});

test("only changed documents are published again", () => {
  const first = buildIndex(root);
  const published = first.statements.filter((s) => s.sql.startsWith("INSERT INTO docs VALUES")).map((s) => ({ id: s.params[0], parts: s.params[11], hash: s.params[13] }));
  assert.equal(first.changed, published.length);
  const again = buildIndex(root, [...published.map((d) => (d.id === "rmf/a/art-001" ? { ...d, hash: "old" } : d)), { id: "gone/art-001", parts: 2, hash: "x" }]);
  assert.deepEqual([again.changed, again.removed], [1, 1]);
  assert.equal(again.statements.filter((s) => s.sql.startsWith("DELETE FROM docs_fts")).length, 3);
});

test("coverage lists what is missing", async () => {
  assert.match((await call("coverage")).text, /Municipality of Maracanaú[\s\S]*missing: manual source/);
});

test("a replaced law comes after the new one and says so, but only when the new one is in the base", async () => {
  const { text } = await call("search", { query: "fator de conversão das bebidas" });
  assert.match(text, /lei-4-2026\/art-019[\s\S]*mp-3-2026\/art-001[\s\S]*REPLACED BY: Lei nº 4\/2026 \(lei-4-2026\)/);
  assert.doesNotMatch((await call("search", { query: "fumígenos" })).text, /REPLACED BY/);
});

test("a place gets more local rules without losing the federal ones", async () => {
  const { text } = await call("search", { query: "incentivo de turismo", place: "Eusébio" });
  assert.equal(text.match(/id: rmf\/a\/art-01/g).length, 4);
  assert.match(text, /lc-1-2025\/art-020/);
});

test("changes separates what changed the law from what affects it and states the days not read", async () => {
  const { text } = await call("changes", { law: "LC 1", since: "2026-12-10" });
  assert.match(text, /## Changed the text \(1\)[\s\S]*Lei Complementar nº 2\/2026[\s\S]*Changes: Lei Complementar nº 1\/2025 \(arts\. 7\)/);
  assert.match(text, /## Affects how it applies \(1\)[\s\S]*Prazo adiado/);
  assert.match(text, /BEFORE 2026-12-19 THE GAZETTE WAS NOT READ/);
  assert.match(text, /NOT READ YET: after 2026-12-22/);
  assert.match(text, /DAYS MISSED: 2026-12-21/);
  assert.match(text, /EXTRA EDITIONS: 2026-12-22/);
  assert.doesNotMatch((await call("changes", { law: "LC 1", since: "2026-12-10", until: "2026-12-20" })).text, /EXTRA EDITIONS/);
});

test("changes does not vouch for laws nobody watches, and rejects unknown laws and dates", async () => {
  assert.match((await call("changes", { law: "Tax Code A", since: "2026-12-10" })).text, /Tax Code A IS NOT WATCHED/);
  assert.ok((await call("changes", { law: "LC 999", since: "2026-12-10" })).isError);
  assert.ok((await call("changes", { since: "2026-12-10", until: "2026-12-01" })).isError);
  assert.ok((await call("changes", { since: "ontem" })).isError);
});
