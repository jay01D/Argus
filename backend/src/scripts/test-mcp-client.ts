import { callTool, closeMcp, spawnMcpServer } from "../services/mcp.js";

async function main() {
  console.log("spawning calculator MCP server...");
  const client = await spawnMcpServer("npx", ["tsx", "backend/src/mcp-servers/calculator.ts"]);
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
