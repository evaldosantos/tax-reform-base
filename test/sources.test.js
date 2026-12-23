import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decode, isPdf } from "../src/download.js";
import { parse } from "yaml";
import { findPdf, readCollection, readNews } from "../src/collections.js";
import { build } from "../src/convert.js";
import { citedTerms, daysBetween, edition, priority, readArticle } from "../src/dou.js";
import { pdfBlocks } from "../src/pdf.js";

const fixture = (n) => readFileSync(new URL(`fixtures/${n}`, import.meta.url));

test("PDF: splits articles, rebuilds the º and does not mistake a reference for an article", async () => {
  const bytes = fixture("amendment.pdf");
  assert.ok(isPdf(bytes));
  const { files, summary } = build(await pdfBlocks(bytes), { id: "x", name: "X", url: "u" });
  assert.equal(summary.articles, 2);
  const first = files.get("art-001.md");
  assert.match(first, /Art\. 1º A Resolução/);
  assert.match(first, /> § 5º Texto novo do regulamento, conforme o disposto no Art\. 10 da Lei/);
  assert.match(first, /lc-214-2025\/art-010/);
  assert.match(files.get("art-002.md"), /entra em vigor/);
});

test("a scanned PDF is rejected instead of becoming an empty file", async () => {
  await assert.rejects(pdfBlocks(fixture("scanned.pdf")), { code: "NEEDS_OCR" });
});

test("accents: undeclared windows-1252 and UTF-8", () => {
  assert.equal(decode(Buffer.from("A\xe7\xe3o n\xba 1", "latin1")), "Ação nº 1");
  assert.equal(decode(Buffer.from("Ação nº 1", "utf8")), "Ação nº 1");
});

test("collection: matches each PDF to its title", () => {
  const acts = readCollection(`<h1>Atos</h1><h4>ATO CONJUNTO RFB/CGIBS Nº 9, DE 1º DE DEZEMBRO DE 2026.</h4><a href="/f/a.pdf">x</a>
    <h4>RESOLUÇÃO CGIBS Nº 23, DE 02 DE DEZEMBRO DE 2026</h4><a href="/f/b.pdf">x</a><a href="/f/c.pdf">anexo</a><a href="/other">y</a>`, "https://e.gov.br/list");
  assert.deepEqual(acts.map((a) => a.id), ["ato-conjunto-rfb-cgibs-9-2026", "resolucao-cgibs-23-2026", "resolucao-cgibs-23-2026-part-2"]);
  assert.equal(acts[0].url, "https://e.gov.br/f/a.pdf");
});

test("news: ignores short and menu links", () => {
  const n = readNews('<a href="/x">Menu</a><a href="/mni">Comitê Gestor e Fazenda preparam acordo para adiamento</a>', "https://e.gov.br/");
  assert.deepEqual(n, [{ link: "https://e.gov.br/mni", title: "Comitê Gestor e Fazenda preparam acordo para adiamento" }]);
});

const xml = (type, abstract, text) => `<xml><article idMateria="1" artType="${type}" pubName="DO1E" artCategory="Atos do Poder Legislativo" pdfPage="http://p"><body>
  <Identifica><![CDATA[${type.toUpperCase()} Nº 1]]></Identifica><Ementa><![CDATA[${abstract}]]></Ementa><Texto><![CDATA[<p>${text}</p>]]></Texto></body></article></xml>`;

test("DOU: finds terms with or without accents and with ° in place of º", () => {
  const terms = ["Lei Complementar nº 214, de 16 de janeiro de 2025", "Imposto Seletivo"];
  const law = readArticle(xml("Lei Complementar", "Altera a LEI COMPLEMENTAR N° 214, de 16 de janeiro de 2025.", "Art. 1º ..."));
  assert.deepEqual(citedTerms(law, terms), [terms[0]]);
  assert.equal(priority(law), "high");
  assert.equal(priority(readArticle(xml("Edital", "Notifica contribuinte.", "Imposto Seletivo"))), "normal");
  assert.deepEqual(citedTerms(readArticle(xml("Portaria", "Nomeia.", "Fulano")), terms), []);
});

test("days to read include both ends and the year change", () => {
  assert.deepEqual(daysBetween("2026-12-30", "2027-01-01"), ["2026-12-30", "2026-12-31", "2027-01-01"]);
});

const local = { id: "rmf/x", name: "Tax Code X", url: "https://x.gov.br/c.pdf", applies_to: "Municipality X", warning: "2017 text." };
const block = (text) => ({ type: "text", text, links: [], quoted: false });

test("local: accepts 'Art. 1.º' and records where the rule applies", () => {
  const { files, summary } = build({ anchors: new Set(), blocks: ["Art. 1.º Um.", "§ 1.º Par.", "Art. 2.° Dois.", "Art. 2.º-A. Dois A.", "Art. 3 – Três."].map(block) }, local);
  assert.equal(summary.articles, 4);
  assert.match(files.get("art-001.md"), /applies_to: "Municipality X"\nwarning: "2017 text\."/);
  assert.ok(files.has("art-002-a.md"));
});

test("decree approving a regulation: uses the regulation numbering", () => {
  const regulation = Array.from({ length: 12 }, (_, i) => `Art. ${i + 1}º Regra ${i + 1} do regulamento.`);
  const { files, summary } = build({
    anchors: new Set(),
    blocks: ["DECRETO Nº 1", "Art. 1º Fica aprovado o Regulamento.", "Art. 2º Ficam revogados os anteriores.", "Prefeito.", "TÍTULO I", "DAS REGRAS", ...regulation].map(block),
  }, local);
  assert.equal(summary.articles, 12);
  assert.match(files.get("art-001.md"), /title: "TÍTULO I - DAS REGRAS"[\s\S]*Regra 1 do regulamento/);
  assert.ok(summary.warnings.some((a) => a.includes("left out")));
});

test("city page: finds the PDF even with spaces in the name", () => {
  const html = '<a href="/other.pdf">x</a><a href="arquivos/674/LC N 07.pdf">Clique aqui</a>';
  assert.equal(findPdf(html, "https://h.ce.gov.br/leis.php?id=674", "arquivos/674/"), "https://h.ce.gov.br/arquivos/674/LC%20N%2007.pdf");
  assert.throws(() => findPdf(html, "https://h.ce.gov.br/", "missing"), /no PDF link/);
});

test("local map: all 19 municipalities, no repeated id", () => {
  const { laws } = parse(readFileSync(new URL("../local.yml", import.meta.url), "utf8"));
  const cities = new Set(laws.filter((n) => n.id.startsWith("rmf/")).map((n) => n.applies_to));
  assert.equal(cities.size, 19);
  assert.equal(new Set(laws.map((n) => n.id)).size, laws.length);
  assert.ok(laws.every((n) => n.applies_to));
});

test("DOU: a page instead of a zip means no edition, but only after a fresh login", async (t) => {
  let logins = 0;
  t.mock.method(globalThis, "fetch", async (url) => {
    if (!String(url).endsWith("/logar.php")) return new Response("\n<!DOCTYPE html><html></html>");
    logins++;
    return new Response("", { headers: { "set-cookie": "inlabs_session_cookie=new; path=/" } });
  });
  assert.equal(await edition({ cookie: "a", at: Date.now() }, "2026-12-12", "DO1"), null);
  assert.equal(logins, 0);
  const old = { cookie: "a", at: 0 };
  assert.equal(await edition(old, "2026-12-12", "DO1"), null);
  assert.equal(logins, 1);
  assert.equal(old.cookie, "inlabs_session_cookie=new");
});
