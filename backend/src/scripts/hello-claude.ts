import Anthropic from "@anthropic-ai/sdk";
import { env } from "../config/env.js";
import { getDb } from "../db/connection.js";
import { runMigrations } from "../db/migrate.js";
import { completeRun, createRun, errorRun, writeEvent } from "../services/runs.js";

if (!env.ANTHROPIC_API_KEY) {
  console.error("missing ANTHROPIC_API_KEY in backend/.env");
  process.exit(1);
}

const db = getDb();
runMigrations(db);

const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });

const MODEL = "claude-sonnet-4-6";
const SYSTEM = "You are a helpful assistant.";
const TASK = "What is 17 + 25? Use the add_numbers tool.";

const TOOLS: Anthropic.Tool[] = [
  {
    name: "add_numbers",
    description: "Add two numbers and return the sum.",
    input_schema: {
      type: "object",
      properties: {
        a: { type: "number", description: "First number" },
        b: { type: "number", description: "Second number" },
      },
      required: ["a", "b"],
    },
  },
];

function runTool(name: string, input: unknown): string {
  if (name === "add_numbers") {
    const { a, b } = input as { a: number; b: number };
    return String(a + b);
  }
  throw new Error(`unknown tool: ${name}`);
}

async function main() {
  const runId = createRun(db, {
    model: MODEL,
    systemPrompt: SYSTEM,
    task: TASK,
  });

  console.log(`run started: ${runId}`);

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: TASK }];

  let totalInput = 0;
  let totalOutput = 0;
  let totalCacheRead = 0;
  let totalCacheCreate = 0;
  let turn = 0;
  let finalStopReason: string | null = null;

  try {
    while (true) {
      turn++;
      console.log(`\n[turn ${turn}] streaming...`);

      const stream = client.messages.stream({
        model: MODEL,
        max_tokens: 1024,
        system: SYSTEM,
        tools: TOOLS,
        messages,
      });

      for await (const event of stream) {
        writeEvent(db, runId, event.type, event);

        if (event.type === "content_block_start" && event.content_block.type === "tool_use") {
          console.log(
            `\n[tool_use start] name=${event.content_block.name} id=${event.content_block.id}`,
          );
        }

        if (event.type === "content_block_delta") {
          if (event.delta.type === "text_delta") {
            process.stdout.write(event.delta.text);
          }
          if (event.delta.type === "input_json_delta") {
            process.stdout.write(event.delta.partial_json);
          }
        }
      }

      const final = await stream.finalMessage();
      totalInput += final.usage.input_tokens;
      totalOutput += final.usage.output_tokens;
      totalCacheRead += final.usage.cache_read_input_tokens ?? 0;
      totalCacheCreate += final.usage.cache_creation_input_tokens ?? 0;
      finalStopReason = final.stop_reason;

      messages.push({ role: "assistant", content: final.content });

      if (final.stop_reason !== "tool_use") {
        process.stdout.write("\n");
        break;
      }

      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of final.content) {
        if (block.type !== "tool_use") continue;

        const result = runTool(block.name, block.input);
        console.log(`\n[tool executed] ${block.name}(${JSON.stringify(block.input)}) -> ${result}`);

        writeEvent(db, runId, "tool_executed", {
          tool_use_id: block.id,
          name: block.name,
          input: block.input,
          output: result,
        });

        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: result,
        });
      }

      messages.push({ role: "user", content: toolResults });
    }

    completeRun(db, runId, {
      input_tokens: totalInput,
      output_tokens: totalOutput,
      cache_read_input_tokens: totalCacheRead,
      cache_creation_input_tokens: totalCacheCreate,
    });

    console.log("\n--- run summary ---");
    console.log("run_id:        ", runId);
    console.log("turns:         ", turn);
    console.log("stop_reason:   ", finalStopReason);
    console.log("input_tokens:  ", totalInput);
    console.log("output_tokens: ", totalOutput);
    console.log("");
    console.log("inspect events with:");
    console.log(
      `  sqlite3 backend/argus.db "SELECT type, ts FROM events WHERE run_id='${runId}' ORDER BY id;"`,
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errorRun(db, runId, msg);
    throw err;
  }
}

main().catch((err) => {
  console.error("error:", err);
  process.exit(1);
});
