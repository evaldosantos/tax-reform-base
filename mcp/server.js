import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createStore } from "./search.js";

const DISCLAIMER = "Lookup tool, not tax advice. Confirm in the official source and with a professional.";

const INSTRUCTIONS = `Brazilian consumption tax reform (IBS, CBS, Imposto Seletivo), plus ICMS and FDI in Ceará and municipal tax codes in the Fortaleza metropolitan area.
Always search before answering and open the articles you rely on with get_article, all in one call.
Search terms must be in Portuguese. Try other legal terms if the first search is weak.
Answer in the user's language, in this order: what the law says today, recent updates that change or may change it, then references with links.
When a result lists amendments not yet in the text, open them: they override the wording of the article.
Updates marked "not reviewed" were collected automatically: present them as leads, not as settled law.
Mention warnings, amendments not yet in the text and the date of the last check whenever they affect the answer.
State and municipal rules apply only to the place shown. Ask for the place when the question depends on it.
If the base does not answer, say so. Never fill the gap from memory.
End with a short reminder that this is a lookup tool, not tax advice.`;

const day = (iso) => iso?.slice(0, 10) ?? "never";
const lines = (...items) => items.filter(Boolean).join("\n");

const lawEntry = (d) => lines(
  `### ${d.title}${d.repealed ? " (REPEALED)" : ""}`,
  `id: ${d.id}${d.parts > 1 ? ` (${d.part ? `excerpt from part ${d.part} of ` : "parts: "}${d.parts})` : ""}`,
  d.applies_to && `Applies only to: ${d.applies_to}`,
  d.hierarchy && `Section: ${d.hierarchy}`,
  d.meta.amended_by?.length && `Text already includes changes by: ${d.meta.amended_by.join(", ")}`,
  d.meta.replaced_by && `REPLACED BY: ${d.meta.replaced_by}. Use the new law and cite this one only for history.`,
  `Link: ${d.url}`,
  d.excerpt && `Excerpt: ${d.excerpt.replace(/\s+/g, " ")}`,
);

const updateEntry = (d) => lines(
  `### ${d.date}: ${d.title}`,
  `id: ${d.id}`,
  `${d.meta.reviewed ? "Reviewed" : "Not reviewed"}, priority ${d.meta.priority}, from ${d.meta.origin}`,
  `Link: ${d.url}`,
  d.excerpt && `Excerpt: ${d.excerpt.replace(/\s+/g, " ")}`,
);

const sourceEntry = (s) => lines(
  `- ${s.name}: ${s.state}, last checked ${day(s.checked_at)}`,
  s.pending.length && `  AMENDED, NOT YET IN THE TEXT: ${s.pending.join(", ")}`,
  s.warning && `  Warning: ${s.warning}`,
);

const articleText = (r) => [
  r.doc.kind === "law" ? lawEntry(r.doc) : updateEntry(r.doc),
  r.parts > 1 && `Part ${r.part} of ${r.parts}`,
  r.amendments.length > 0 && `## AMENDED, NOT YET IN THE TEXT BELOW\n\nOpen these to see the new wording:\n\n${r.amendments.map(lawEntry).join("\n\n")}`,
  `## Text\n\n${r.doc.text}`,
  r.linked.length > 0 && `## Related articles\n\n${r.linked.map((l) => `- ${l.title} (${l.id})`).join("\n")}`,
].filter(Boolean).join("\n\n");

const freshness = (sources, gazette) => lines("## Freshness", ...sources.map(sourceEntry), `- Federal official gazette read through ${gazette ?? "never"}`);
const reply = (...sections) => ({ content: [{ type: "text", text: [...sections.filter(Boolean), DISCLAIMER].join("\n\n") }] });
const readOnly = (title) => ({ title, readOnlyHint: true, openWorldHint: false });

export function createServer(query) {
  const store = createStore(query);
  const server = new McpServer({ name: "tax-reform-base", version: "0.1.0" }, { instructions: INSTRUCTIONS });

  server.registerTool("search", {
    title: "Search tax reform base",
    description: "Searches law articles and recent updates by topic. Returns the current law, related updates, links and when each source was last checked.",
    inputSchema: {
      query: z.string().min(2).max(300).describe("Keywords in Portuguese, e.g. 'crédito energia elétrica uso e consumo'"),
      place: z.string().max(80).optional().describe("Ceará or a municipality in the Fortaleza metropolitan area, to include ICMS, FDI or ISS rules"),
      limit: z.number().int().min(1).max(12).optional().describe("Number of law articles, default 6. With a place, local rules may add a few more"),
    },
    annotations: readOnly("Search tax reform base"),
  }, async (input) => {
    const r = await store.search(input);
    return reply(
      !r.placeFound && `"${input.place}" is not covered. Only federal rules were searched. Use coverage to list the places available.`,
      `## Law\n\n${r.laws.map(lawEntry).join("\n\n") || "Nothing found. Try other terms."}`,
      r.amendments.length > 0 && `## Amendments not yet in the text above\n\n${r.amendments.map(lawEntry).join("\n\n")}`,
      `## Updates\n\n${r.updates.map(updateEntry).join("\n\n") || "Nothing found."}`,
      r.missing.length > 0 && `## Not in the base for this place\n\n${r.missing.map((s) => `- ${s.name}: ${s.state}. See ${s.url}`).join("\n")}`,
      freshness(r.sources, r.gazette),
    );
  });

  server.registerTool("get_article", {
    title: "Open articles or updates",
    description: "Returns the full text of up to 8 articles, annexes or updates by the ids given by search, e.g. lc-214-2025/art-047. Open everything you need in one call. Long texts come in parts.",
    inputSchema: {
      ids: z.array(z.string().min(3).max(300)).min(1).max(8),
      part: z.number().int().min(1).optional().describe("Part number for long texts, default 1"),
    },
    annotations: readOnly("Open articles or updates"),
  }, async ({ ids, part }) => {
    const results = await Promise.all([...new Set(ids)].map(async (id) => ({ id, found: await store.article({ id, part }) })));
    const open = results.filter((r) => r.found).map((r) => r.found);
    const missing = results.filter((r) => !r.found).map((r) => `No document with id ${r.id}. Use search to find the right id.`);
    if (!open.length) return { isError: true, content: [{ type: "text", text: missing.join("\n") }] };
    const unique = (list) => [...new Map(list.map((x) => [x.id, x])).values()];
    const updates = unique(open.flatMap((r) => (r.doc.kind === "law" ? r.updates : [])));
    return reply(
      ...missing,
      ...open.map(articleText),
      updates.length > 0 && `## Updates about these laws\n\n${updates.map(updateEntry).join("\n\n")}`,
      freshness(unique(open.flatMap((r) => r.sources)), open[0].gazette),
    );
  });

  server.registerTool("coverage", {
    title: "List coverage",
    description: "Lists every source in the base, where it applies, when it was last checked and what is missing.",
    inputSchema: {},
    annotations: readOnly("List coverage"),
  }, async () => {
    const { sources, gazette } = await store.coverage();
    const groups = Map.groupBy(sources, (s) => s.applies_to ?? "Federal");
    return reply(...[...groups].map(([place, list]) => `## ${place}\n\n${list.map(sourceEntry).join("\n")}`), `Federal official gazette read through ${gazette ?? "never"}`);
  });

  return server;
}
