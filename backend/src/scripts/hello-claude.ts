import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "../config/env.js";
import { getDb } from "../db/connection.js";
import { runMigrations } from "../db/migrate.js";
import { executeRun } from "../services/agent.js";
import { createRun } from "../services/runs.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const CALCULATOR_PATH = resolve(__dirname, "../mcp-servers/calculator.ts");

if (!env.ANTHROPIC_API_KEY) {
  console.error("missing ANTHROPIC_API_KEY in backend/.env");
  process.exit(1);
}

const db = getDb();
runMigrations(db);

const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

const MODEL = "claude-sonnet-4-6";
const SYSTEM = "You are a helpful assistant.";
const TASK = "What is 17 + 25? Use the add_numbers tool.";

async function main() {
  const runId = createRun(db, {
    model: MODEL,
    systemPrompt: SYSTEM,
    task: TASK,
  });

  console.log(`run started: ${runId}`);

  await executeRun({
    db,
    anthropic,
    runId,
    model: MODEL,
    systemPrompt: SYSTEM,
    task: TASK,
    mcpServers: [{ command: "npx", args: ["tsx", CALCULATOR_PATH] }],
    onEvent: (e) => {
      if (e.type === "tools_discovered") {
        const payload = e.payload as { tools: { name: string }[] };
        console.log(
          `discovered ${payload.tools.length} tool(s): ${payload.tools.map((t) => t.name).join(", ")}\n`,
        );
      }

      if (e.type === "content_block_start") {
        const ev = e.payload as {
          content_block: { type: string; name?: string; id?: string };
        };
        if (ev.content_block.type === "tool_use") {
          console.log(`\n[tool_use start] name=${ev.content_block.name} id=${ev.content_block.id}`);
        }
      }

      if (e.type === "content_block_delta") {
        const ev = e.payload as {
          delta: { type: string; text?: string; partial_json?: string };
        };
        if (ev.delta.type === "text_delta" && ev.delta.text) {
          process.stdout.write(ev.delta.text);
        }
        if (ev.delta.type === "input_json_delta" && ev.delta.partial_json) {
          process.stdout.write(ev.delta.partial_json);
        }
      }

      if (e.type === "mcp_response") {
        const p = e.payload as { name: string; output: string };
        console.log(`\n[tool executed via mcp] ${p.name} -> ${p.output}`);
      }
    },
  });

  console.log("\n--- run summary ---");
  console.log("run_id:        ", runId);
  console.log("");
  console.log("inspect events with:");
  console.log(
    `  sqlite3 backend/argus.db "SELECT type, ts FROM events WHERE run_id='${runId}' ORDER BY id;"`,
  );
}

main().catch((err) => {
  console.error("error:", err);
  process.exit(1);
});
