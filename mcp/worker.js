import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createServer } from "./server.js";

const digest = async (text) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));

async function authorized(request, token) {
  if (!token) return false;
  const [given, expected] = await Promise.all([digest(request.headers.get("authorization") ?? ""), digest(`Bearer ${token}`)]);
  return given.reduce((diff, byte, i) => diff | (byte ^ expected[i]), 0) === 0;
}

const plain = (status, text) => new Response(`${text}\n`, { status });

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/mcp") return plain(404, "Not found");
    if (!(await authorized(request, env.MCP_TOKEN))) return plain(401, "Unauthorized");
    if (request.method !== "POST") return plain(405, "Method not allowed");
    const query = async (sql, params = []) => (await env.DB.prepare(sql).bind(...params).all()).results;
    const server = createServer(query);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    return transport.handleRequest(request);
  },
};
