import { config } from "dotenv";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { registerChoreTools } from "./tools/chores.js";
import { registerShoppingTools } from "./tools/shopping.js";
import { registerCalendarTools } from "./tools/calendar.js";

// Load .env from this package's own root, not whatever cwd the agent host happens
// to launch the process from. Works from both `tsx src/index.ts` (dev,
// __dirname = .../mcp-server/src) and the built `dist/src/index.js` (prod,
// __dirname = .../mcp-server/dist/src).
const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = [resolve(__dirname, "../.env"), resolve(__dirname, "../../.env")].find(existsSync);
config({ ...(envPath ? { path: envPath } : {}), quiet: true });

const server = new McpServer({
  name: "my-family-genius",
  version: "0.1.0",
});

registerChoreTools(server);
registerShoppingTools(server);
registerCalendarTools(server);

const transport = new StdioServerTransport();
await server.connect(transport);
