import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { callTool, closeMcp, spawnMcpServer } from "../services/mcp.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CALCULATOR_PATH = resolve(__dirname, "../mcp-servers/calculator.ts");

async function main() {
  console.log("spawning calculator MCP server...");
  const client = await spawnMcpServer("npx", ["tsx", CALCULATOR_PATH]);
  console.log("connected.\n");

  console.log("listing tools...");
  const tools = await client.listTools();
  for (const t of tools.tools) {
    console.log(`  - ${t.name}: ${t.description}`);
  }
  console.log("");

  console.log("calling add_numbers(17, 25)...");
  const result = await callTool(client, "add_numbers", { a: 17, b: 25 });
  console.log(`  result: ${result.text}\n`);

  await closeMcp(client);
  console.log("closed.");
}

main().catch((err) => {
  console.error("error:", err);
  process.exit(1);
});
