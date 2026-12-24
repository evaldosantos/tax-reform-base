import assert from "node:assert/strict";
import { test } from "node:test";
import { checkCitations, checkPages, contentResults, isOfficial, quoteExists, review, reviewBoth, reviewWeb } from "../eval/check.js";

const text = "> “Art. 5º O IBS também incide sobre as operações – inclusive brindes.\n\n§ 1º Aplica-se o disposto no art. 47.";

test("quotes match despite layout, quotation marks and cuts, but not invented text", () => {
  assert.ok(quoteExists('O IBS também incide sobre as operações - inclusive brindes. § 1º Aplica-se', text));
  assert.ok(quoteExists("“O IBS também incide […] Aplica-se o disposto no art. 47”", text));
  assert.ok(!quoteExists("O IBS não incide sobre brindes", text));
  assert.ok(!quoteExists("...", text));
});

test("citations report unknown ids and invented quotes", async () => {
  const problems = await checkCitations([{ id: "a", quote: "também incide sobre" }, { id: "b", quote: "x" }, { id: "a", quote: "texto que não existe" }], async (id) => (id === "a" ? text : null));
  assert.equal(problems.length, 2);
});

test("an answer passes only with a lookup, the expected source, real quotes and the right content", () => {
  const good = { question: { documents: ["a"] }, tools: [{}], output: { citations: [{ id: "base/a.md", quote: "q" }] }, quoteProblems: [], judgement: { verdict: "certa" } };
  assert.ok(review(good).ok);
  assert.ok(!review({ ...good, tools: [] }).ok);
  assert.ok(!review({ ...good, question: { documents: ["a", "c"] } }).ok);
  assert.ok(!review({ ...good, quoteProblems: ["x"] }).ok);
  assert.ok(!review({ ...good, judgement: { verdict: "incompleta", reason: "r" } }).ok);
  assert.ok(!review({ ...good, judgement: { verdict: "certa", opening_contradicts: true } }).ok);
  const incomplete = review({ ...good, question: { documents: ["a"], detail: "d" }, judgement: { verdict: "certa", missing_detail: "x" } });
  assert.ok(incomplete.ok);
  assert.equal(incomplete.notes.length, 1);
  assert.ok(review({ ...good, question: { missing: "m" }, output: { citations: [] } }).ok);
});

test("web answers are judged by content, and quotes that do not check only warn", async () => {
  const pages = await checkPages([{ id: "https://a", quote: "também incide sobre" }, { id: "https://b", quote: "x" }, { id: "https://a", quote: "texto que não existe" }], async (url) => {
    if (url === "https://b") throw new Error("HTTP 403");
    return text;
  });
  assert.equal(pages.length, 2);
  const output = { citations: [{ id: "https://www.planalto.gov.br/x" }, { id: "https://blog.com.br/y" }] };
  const good = reviewWeb({ question: {}, tools: [{}], output, pages, judgement: { verdict: "certa" } });
  assert.deepEqual([good.ok, good.official, good.notes.length], [true, 1, 2]);
  assert.ok(!reviewWeb({ question: {}, tools: [{}], output, pages: [], judgement: { verdict: "errada", reason: "r" } }).ok);
  assert.ok(!isOfficial("https://gov.br.blog.com/x"));
});

test("old reports give the content result, without the source check", () => {
  const section = (n, problem) => `\n## ${n}. P${n}?\n\n**Resultado:** X\n\n${problem}\n\n**Resposta do Claude:**\n\n- errada: isto é da resposta\n`;
  const results = contentResults(`# A\n${section(1, "- não citou a fonte esperada: a")}${section(2, "- errada: r")}${section(3, "")}`);
  assert.deepEqual([...results], [["P1?", true], ["P2?", false], ["P3?", true]]);
});

test("both together need the base, exact base quotes and the right content", () => {
  const good = { question: {}, tools: [{ name: "mcp__tax-reform__search" }, { name: "WebSearch" }], output: { citations: [{ id: "a", quote: "q" }, { id: "https://www.planalto.gov.br/x", quote: "q" }] }, quoteProblems: [], pages: ["n"], judgement: { verdict: "certa" } };
  assert.deepEqual([reviewBoth(good).ok, reviewBoth(good).official, reviewBoth(good).notes], [true, 1, ["n"]]);
  assert.ok(!reviewBoth({ ...good, tools: [{ name: "WebSearch" }] }).ok);
  assert.ok(!reviewBoth({ ...good, quoteProblems: ["x"] }).ok);
});
