import assert from "node:assert/strict";
import { test } from "node:test";
import { actDate, findLaws, gazetteCoverage, knownLaws, readRelations } from "../mcp/events.js";

const map = {
  laws: [
    { id: "lc-214-2025", name: "Lei Complementar nº 214/2025" },
    { id: "lei-214-1990", name: "Lei nº 214/1990" },
    { id: "decreto-12955-2026", name: "Decreto nº 12.955/2026" },
    { id: "ceara/fdi", name: "Lei nº 10.367/1979 (creates the FDI)", applies_to: "State of Ceará" },
  ],
  collections: [{ id: "acts" }],
  dou: { terms: ["Lei Complementar nº 214, de 16 de janeiro de 2025"] },
};
const laws = knownLaws(map, { acts: { acts: { "resolucao-cgibs-6-2026": { name: "RESOLUÇÃO CGIBS Nº 6, DE 30 DE ABRIL DE 2026", url: "u" } } } });
const relations = (text) => Object.fromEntries([...readRelations(text, laws)].map(([id, r]) => [id, `${r.relation}:${[...r.articles]}`]));

test("an amending act gives the articles of each law, without mixing them", () => {
  assert.deepEqual(relations(`Art. 1º A Lei Complementar nº 214, de 16 de janeiro de 2025, passa a vigorar com as seguintes alterações:

"Art. 10-A. Texto novo, na forma do Decreto nº 12.955, de 29 de abril de 2026.

"Art. 12. .....

§ 1º O decreto passa a vigorar." (NR)

Art. 2º O art. 6º da Lei nº 15.164, de 14 de julho de 2025, passa a vigorar com a seguinte redação:

"Art. 6º Outro texto." (NR)`), { "lc-214-2025": "amends:10-A,12", "decreto-12955-2026": "cites:" });
});

test("only the first article of a quoted block has quotes, and repealed articles count", () => {
  assert.deepEqual(relations(`Art. 1º O Decreto nº 12.955, de 29 de abril de 2026, passa a vigorar com as seguintes alterações:

> “Art. 60. Texto.” (NR)

> “Seção XIV-A

> Da correção de erros

> Art. 61-A. Texto novo.

> Art. 61-B. Outro, na forma do art. 145-A.” (NR)

Art. 2º Fica revogado o art. 477 do Decreto nº 12.955, de 29 de abril de 2026.

Art. 3º Este Decreto entra em vigor na data de sua publicação.`), { "decreto-12955-2026": "amends:60,61-A,61-B,477" });
});

test("a law cited as the reason for a change is only a mention", () => {
  assert.deepEqual(relations("Art. 2º O Anexo I da Resolução CGIBS nº 6, de 30 de abril de 2026, passa a vigorar com a seguinte redação: (Lei Complementar nº 214, de 2025, art. 5º)"), { "acts/resolucao-cgibs-6-2026": "amends:", "lc-214-2025": "cites:" });
  assert.deepEqual(relations("**Abstract:** Altera o Decreto nº 12.955, de 29 de abril de 2026, que regulamenta a Lei Complementar nº 214, de 16 de janeiro de 2025."), { "decreto-12955-2026": "amends:", "lc-214-2025": "cites:" });
});

test("names do not match other types, longer numbers or other years", () => {
  assert.deepEqual(relations("A Lei nº 2.145, a Lei Complementar nº 2140 e a Lei Complementar nº 214, de 10 de maio de 1999."), {});
  assert.deepEqual(relations("LEI COMPLEMENTAR N° 214/2025"), { "lc-214-2025": "cites:" });
});

test("laws are found by short name, number or word", () => {
  const ids = (t) => findLaws(t, laws).map((l) => l.id);
  assert.deepEqual(ids("LC 214"), ["lc-214-2025"]);
  assert.deepEqual(ids("Lei Complementar nº 214, de 16 de janeiro de 2025"), ["lc-214-2025"]);
  assert.deepEqual(ids("decreto 12955/2026"), ["decreto-12955-2026"]);
  assert.deepEqual(ids("Resolução CGIBS 6"), ["acts/resolucao-cgibs-6-2026"]);
  assert.deepEqual(ids("FDI"), ["ceara/fdi"]);
  assert.deepEqual(ids("LC 214/1999"), []);
  assert.deepEqual(laws.filter((l) => l.watched).map((l) => l.id), ["lc-214-2025", "acts/resolucao-cgibs-6-2026"]);
});

test("dates come from the name, and days without a record are gaps", () => {
  assert.equal(actDate("ATO CONJUNTO RFB/CGIBS Nº 9, DE 1º DE DEZEMBRO DE 2026"), "2026-12-01");
  assert.equal(actDate("Decreto nº 1/2026"), null);
  assert.deepEqual(gazetteCoverage({ dou: { read_until: "2026-12-11", days: { "2026-12-08": {}, "2026-12-09": {}, "2026-12-11": {} } } }), { from: "2026-12-08", until: "2026-12-11", gaps: ["2026-12-10"] });
  assert.deepEqual(gazetteCoverage({}), { from: null, until: null, gaps: [] });
});
