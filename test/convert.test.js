import assert from "node:assert/strict";
import { test } from "node:test";
import { convert } from "../src/convert.js";

const law = { id: "lei-x", name: "Lei X", url: "https://example.gov.br/x.htm" };
const page = (body) => `<html><body>
  <table><tr><td><p>(Vide Decreto nº 5, de 2026)</p><p><a>(Vide Lei Complementar nº 242, de 2026)</a></p></td><td><p>Ementa</p></td></tr></table>
  ${body}<p>Brasília, 1º de janeiro de 2026</p><p>FULANO</p></body></html>`;

test("splits articles and keeps the hierarchy, including book", () => {
  const { files, summary } = convert(page(`
    <p>LIVRO I</p><p>DAS REGRAS</p><p>CAPÍTULO I</p><p>DO COMEÇO</p>
    <p><a name="art1"></a>Art. 1<sup>o</sup> Primeiro.</p><p>I - inciso;</p>
    <p>LIVRO II</p><p>DO RESTO</p><p>Art. 2º Segundo.</p>`), law);
  assert.equal(summary.articles, 2);
  const first = files.get("art-001.md");
  assert.match(first, /book: "LIVRO I - DAS REGRAS"/);
  assert.match(first, /x\.htm#art1"/);
  assert.doesNotMatch(first, /LIVRO II/);
  assert.doesNotMatch(files.get("art-002.md"), /chapter|FULANO|#art2/);
});

test("drops struck text and keeps the number of repealed provisions", () => {
  const { files, summary } = convert(page(`
    <p>Art. 1º Um.</p>
    <p><strike>§ 1º Texto velho.</strike></p>
    <p>§ 1º Texto novo. (Redação dada pela Lei Complementar nº 227, de 2026)</p>
    <p><strike>Art. 2º Obrigação antiga.</strike> <a>(Revogado pela Lei Complementar nº 227, de 2026)</a></p>
    <p><strike>I - inciso do artigo revogado;</strike></p>
    <p>Art. 3º Três.</p>`), law);
  assert.deepEqual(summary.warnings, []);
  assert.equal(summary.repealed, 1);
  assert.doesNotMatch(files.get("art-001.md"), /velho/);
  assert.match(files.get("art-002.md"), /repealed: true[\s\S]*Art\. 2º \(Revogado/);
  assert.doesNotMatch(files.get("art-002.md"), /antiga|inciso/);
});

test("a quoted article from another law does not become an article of this one", () => {
  const { files, summary } = convert(page(`
    <p>Art. 1º A Lei Y passa a vigorar com as seguintes alterações:</p>
    <blockquote><p>“Art. 2º Texto da lei Y.</p><p>CAPÍTULO IX</p><p>Art. 2º-A. Outro da lei Y.” (NR)</p></blockquote>
    <p>Art. 2º Este é da Lei X.</p>`), law);
  assert.equal(summary.articles, 2);
  assert.match(files.get("art-001.md"), /> “Art\. 2º Texto da lei Y/);
  assert.match(files.get("art-002.md"), /Este é da Lei X/);
  assert.doesNotMatch(files.get("art-002.md"), /chapter/);
});

test("annexes keep their table, and an annex of another law stays inside the right one", () => {
  const { files, summary } = convert(`<body><p>Art. 1º Um.</p><p>Brasília, 1º de maio</p><p>FULANO</p>
    <p><a name="anexo1"></a>ANEXO I</p>
    <table><tr><td><p>ITEM</p></td><td><p>NCM/SH</p></td></tr><tr><td><p>Arroz</p></td><td><p>1006.20</p></td></tr>
      <tr><td><strike>Velho</strike></td><td><strike>9999</strike></td></tr></table>
    <p>ANEXO II</p><p>ANEXO I</p><p>Tabela do Simples</p>
    <p><strike>ANEXO III</strike> (Revogado pela Lei Complementar nº 227, de 2026)</p></body>`, law);
  assert.equal(summary.annexes, 3);
  assert.match(files.get("annex-01.md"), /\| ITEM \| NCM\/SH \|\n\| --- \| --- \|\n\| Arroz \| 1006\.20 \|/);
  assert.doesNotMatch(files.get("annex-01.md"), /Velho|FULANO/);
  assert.match(files.get("annex-02.md"), /Tabela do Simples/);
  assert.match(files.get("annex-03.md"), /repealed: true/);
});

test("reports a law cited at the top that has not reached the articles", () => {
  const without = convert(page("<p>Art. 1º Um.</p>"), law).summary.pending;
  assert.ok(without.includes("Lei Complementar nº 242/2026"));
  const withNote = convert(page("<p>Art. 1º Um. (Redação dada pela Lei Complementar nº 242, de 2026)</p>"), law).summary.pending;
  assert.ok(!withNote.includes("Lei Complementar nº 242/2026"));
});

test("a regulation keeps the LC 214 article it details", () => {
  const { files } = convert('<body><p>Art. 1º Regra. <a href="../../../leis/lcp/lcp214.htm#art7a">(Art. 7º-A da LC 214)</a></p></body>', law);
  assert.match(files.get("art-001.md"), /related:\n  - "lc-214-2025\/art-007-a"/);
});

test("the ISS service list becomes an annex", () => {
  const { files, summary } = convert(page('<p>Art. 1º Um.</p>').replace("</body>", "<p>Lista de serviços anexa à Lei Complementar nº 116, de 31 de julho de 2003.</p><p>1 – Serviços de informática e congêneres.</p><p><strike>1.02 – Velho.</strike></p></body>"), law);
  assert.equal(summary.annexes, 1);
  assert.match(files.get("annex-01.md"), /Lista de serviços\n[\s\S]*1 – Serviços de informática/);
  assert.doesNotMatch(files.get("annex-01.md"), /Velho|FULANO/);
});

test("a note printed before an article goes to that article, and a repeal marks it", () => {
  const { files } = convert(`<p>Art. 1º Um.</p><p>NOTA: o § 1º do art. 1.º com nova redação.</p><p>§ 1º Texto.</p><p>NOTA: o art. 2.º fica revogado pelo art. 1.º do Decreto n.º 9, de 2026.</p><p>Redação original:</p><p>Art. 2º Dois.</p><p>(NOTA: o art. 2-A foi declarado inconstitucional pelo STF)</p><p>Art. 2-A Dois A.</p><p>Nota: ver a instrução normativa.</p><p>CAPÍTULO II</p><p>DO RESTO</p><p>NOTA: o caput do art. 3.º com nova redação.</p><p>Art. 3º Três.</p>`, { id: "x", name: "X", url: "u" });
  assert.match(files.get("art-001.md"), /repealed: false[\s\S]*nova redação[\s\S]*Texto\.\n$/);
  assert.match(files.get("art-002.md"), /repealed: true[\s\S]*fica revogado[\s\S]*Redação original[\s\S]*Dois\.\n$/);
  assert.match(files.get("art-002-a.md"), /repealed: false[\s\S]*inconstitucional[\s\S]*Dois A\.\n\nNota: ver/);
  assert.match(files.get("art-003.md"), /caput do art\. 3\.º[\s\S]*Três/);
});
