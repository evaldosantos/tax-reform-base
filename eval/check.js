const flat = (t) => t.normalize("NFC").replace(/^> /gm, "").replace(/[*_`]/g, "").replace(/[“”"«»]/g, "").replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/\s+/g, " ").trim().toLowerCase();

export function quoteExists(quote, text) {
  const source = flat(text);
  const pieces = quote.split(/\[?(?:…|\.{3,})\]?/).map(flat).map((p) => p.replace(/^[\s,;:.]+|[\s,;:.]+$/g, "")).filter((p) => p.length >= 12);
  return pieces.length > 0 && pieces.every((p) => source.includes(p));
}

export async function checkCitations(citations, textOf) {
  const problems = [];
  for (const { id, quote } of citations) {
    const text = await textOf(id);
    if (text === null) problems.push(`id inexistente: ${id}`);
    else if (!quoteExists(quote, text)) problems.push(`trecho não encontrado em ${id}: "${quote.slice(0, 80)}"`);
  }
  return problems;
}

const cleanId = (id) => id.trim().replace(/^base\//, "").replace(/\.md$/, "");

const contentProblems = (judgement) => [
  ...(judgement.verdict === "certa" ? [] : [`${judgement.verdict}: ${judgement.reason}`]),
  ...(judgement.opening_contradicts ? ["a abertura da resposta contradiz o gabarito"] : []),
];
const detailNotes = (question, judgement) => (question.detail && judgement.missing_detail?.trim() ? [`faltou um detalhe: ${judgement.missing_detail.trim()}`] : []);

export function review({ question, tools, output, quoteProblems, judgement }) {
  const cited = new Set(output.citations.map((c) => cleanId(c.id)));
  const { documents = [], missing, base_only } = question;
  const uncited = documents.filter((ids) => !ids.split("|").some((id) => cited.has(id)));
  const problems = [
    ...(tools.length ? [] : ["não consultou o MCP"]),
    ...(missing || base_only || output.citations.length ? [] : ["não citou nenhuma fonte"]),
    ...uncited.map((id) => `não citou a fonte esperada: ${id.replaceAll("|", " ou ")}`),
    ...quoteProblems,
    ...contentProblems(judgement),
  ];
  return { ok: problems.length === 0, problems, notes: detailNotes(question, judgement) };
}

export function isOfficial(url) {
  try {
    return /\.(?:gov|leg|jus|mp)\.br$/.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export async function checkPages(citations, readPage) {
  const pages = new Map();
  const notes = [];
  for (const { id, quote } of citations) {
    if (!pages.has(id)) pages.set(id, await readPage(id).catch(() => null));
    const text = pages.get(id);
    if (text === null) notes.push(`página que o script não conseguiu abrir: ${id}`);
    else if (!quoteExists(quote, text)) notes.push(`trecho não encontrado na página ${id}: "${quote.slice(0, 80)}"`);
  }
  return [...new Set(notes)];
}

export function reviewWeb({ question, tools, output, pages, judgement }) {
  const problems = [...(tools.length ? [] : ["não pesquisou na web"]), ...contentProblems(judgement)];
  return { ok: problems.length === 0, problems, notes: [...detailNotes(question, judgement), ...pages], official: output.citations.filter((c) => isOfficial(c.id)).length };
}

export const isUrl = (id) => /^https?:\/\//.test(id.trim());

export function reviewBoth({ question, tools, output, quoteProblems, pages, judgement }) {
  const problems = [...(tools.some((t) => t.name.startsWith("mcp__")) ? [] : ["não consultou o MCP"]), ...quoteProblems, ...contentProblems(judgement)];
  return { ok: problems.length === 0, problems, notes: [...detailNotes(question, judgement), ...pages], official: output.citations.filter((c) => isUrl(c.id) && isOfficial(c.id)).length };
}

export function contentResults(report) {
  const sections = report.split(/\n(?=## \d+\. [^\n]*\n\n\*\*Resultado:)/).slice(1);
  return new Map(sections.map((s) => {
    const [head] = s.split("**Resposta do Claude:**");
    return [/^## \d+\. (.*)/.exec(s)[1], !/^- (?:incompleta: |errada: |a abertura da resposta contradiz)/m.test(head)];
  }));
}
