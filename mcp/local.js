import { fileURLToPath } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer } from "./server.js";
import { openIndex } from "./sqlite.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const { documents, query } = openIndex(root);
if (!documents) {
  console.error("No documents found. Run git pull or npm run update first.");
  process.exit(1);
}
console.error(`tax-reform-base: ${documents} documents indexed`);
await createServer(query).connect(new StdioServerTransport());
