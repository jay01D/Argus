import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type Anthropic from "@anthropic-ai/sdk";
import type Database from "better-sqlite3";
import { callTool, closeMcp, spawnMcpServer } from "./mcp.js";
import { computeCost } from "./pricing.js";
import { cancelRun, completeRun, errorRun, writeEvent } from "./runs.js";

// where mcphawk dumps wire-level JSON-RPC for each run, one .db per MCP server
// path is backend/wires/, resolved from this file's location so cwd doesn't matter
const __dirname = dirname(fileURLToPath(import.meta.url));
const WIRES_DIR = resolve(__dirname, "../../wires");

export interface McpServerSpec {
  command: string;
  args: string[];
}

export interface AgentEvent {
  type: string;
  payload: unknown;
  // DB id of the corresponding events row — frontend uses this as the replay key
  dbId?: number;
}

export interface ExecuteRunInput {
  db: Database.Database;
  anthropic: Anthropic;
  runId: string;
  model: string;
  systemPrompt: string;
  task: string;
  mcpServers: McpServerSpec[];
  maxTokens?: number;
  maxTurns?: number;
  signal?: AbortSignal;
  onEvent?: (event: AgentEvent) => void;
}

class CancelledError extends Error {
  constructor() {
    super("run cancelled by user");
    this.name = "CancelledError";
  }
}

export async function executeRun(input: ExecuteRunInput): Promise<void> {
  const {
    db,
    anthropic,
    runId,
    model,
    systemPrompt,
    task,
    mcpServers,
    maxTokens = 1024,
    maxTurns = 20,
    signal,
    onEvent,
  } = input;

  // wrap each MCP server with mcphawk so wire-level frames get captured to a .db file
  // mcphawk must be installed globally: `npm install -g mcphawk`
  mkdirSync(WIRES_DIR, { recursive: true });
  const wrappedSpecs = mcpServers.map((s, i) => ({
    command: "mcphawk",
    args: [
      "--db",
      join(WIRES_DIR, `${runId}-${i}.db`),
      "--no-dashboard",
      "--quiet",
      "--",
      s.command,
      ...s.args,
    ],
  }));

  const mcpClients = await Promise.all(wrappedSpecs.map((s) => spawnMcpServer(s.command, s.args)));

  // for each tool name, remember (a) which spawned client to call and (b) which server INDEX
  // in the user's original mcpServers list — the index is what replay needs to re-spawn the
  // right server.
  const toolRouting = new Map<
    string,
    { client: (typeof mcpClients)[number]; serverIndex: number }
  >();
  const TOOLS: Anthropic.Tool[] = [];
  for (let i = 0; i < mcpClients.length; i++) {
    const client = mcpClients[i];
    if (!client) continue;
    const discovered = await client.listTools();
    for (const t of discovered.tools) {
      TOOLS.push({
        name: t.name,
        description: t.description ?? "",
        input_schema: t.inputSchema as Anthropic.Tool["input_schema"],
      });
      toolRouting.set(t.name, { client, serverIndex: i });
    }
  }

  const toolsSummary = TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
  }));
  writeEvent(db, runId, "tools_discovered", {
    source: "mcp",
    tools: toolsSummary,
  });
  onEvent?.({ type: "tools_discovered", payload: { tools: toolsSummary } });

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: task }];

  let totalInput = 0;
  let totalOutput = 0;
  let totalCacheRead = 0;
  let totalCacheCreate = 0;
  let turn = 0;

  const checkCancelled = () => {
    if (signal?.aborted) throw new CancelledError();
  };

  const emitUsageUpdate = () => {
    const usage = {
      input_tokens: totalInput,
      output_tokens: totalOutput,
      cache_read_input_tokens: totalCacheRead,
      cache_creation_input_tokens: totalCacheCreate,
    };
    const cost_usd = computeCost(model, usage);
    const payload = { ...usage, cost_usd };
    writeEvent(db, runId, "usage_update", payload);
    onEvent?.({ type: "usage_update", payload });
  };

  try {
    while (true) {
      checkCancelled();
      turn++;
      if (turn > maxTurns) {
        writeEvent(db, runId, "max_turns_exceeded", { limit: maxTurns });
        throw new Error(`max turns exceeded (${maxTurns})`);
      }

      const stream = anthropic.messages.stream(
        {
          model,
          max_tokens: maxTokens,
          system: systemPrompt,
          tools: TOOLS,
          messages,
        },
        signal ? { signal } : {},
      );

      for await (const event of stream) {
        writeEvent(db, runId, event.type, event);
        onEvent?.({ type: event.type, payload: event });
      }

      const final = await stream.finalMessage();
      totalInput += final.usage.input_tokens;
      totalOutput += final.usage.output_tokens;
      totalCacheRead += final.usage.cache_read_input_tokens ?? 0;
      totalCacheCreate += final.usage.cache_creation_input_tokens ?? 0;

      emitUsageUpdate();

      messages.push({ role: "assistant", content: final.content });

      if (final.stop_reason !== "tool_use") break;

      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of final.content) {
        if (block.type !== "tool_use") continue;
        checkCancelled();

        writeEvent(db, runId, "mcp_request", {
          tool_use_id: block.id,
          name: block.name,
          input: block.input,
        });
        onEvent?.({
          type: "mcp_request",
          payload: {
            tool_use_id: block.id,
            name: block.name,
            input: block.input,
          },
        });

        const route = toolRouting.get(block.name);
        if (!route) {
          throw new Error(`no MCP server owns tool: ${block.name}`);
        }
        const { client, serverIndex } = route;

        const mcpResult = await callTool(
          client,
          block.name,
          block.input as Record<string, unknown>,
        );
        const resultText = mcpResult.text;

        writeEvent(db, runId, "mcp_response", {
          tool_use_id: block.id,
          name: block.name,
          output: resultText,
        });
        onEvent?.({
          type: "mcp_response",
          payload: {
            tool_use_id: block.id,
            name: block.name,
            output: resultText,
          },
        });

        // capture the DB id so the frontend can use it as the replay key later
        // server_index lets replay know which entry in serverConfigs to re-spawn
        const toolExecutedPayload = {
          tool_use_id: block.id,
          name: block.name,
          input: block.input,
          output: resultText,
          server_index: serverIndex,
        };
        const toolExecutedId = writeEvent(db, runId, "tool_executed", toolExecutedPayload);
        onEvent?.({
          type: "tool_executed",
          payload: toolExecutedPayload,
          dbId: toolExecutedId,
        });

        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: resultText,
        });
      }

      messages.push({ role: "user", content: toolResults });
    }

    const finalUsage = {
      input_tokens: totalInput,
      output_tokens: totalOutput,
      cache_read_input_tokens: totalCacheRead,
      cache_creation_input_tokens: totalCacheCreate,
    };
    completeRun(db, runId, finalUsage, computeCost(model, finalUsage));
  } catch (err) {
    const finalUsage = {
      input_tokens: totalInput,
      output_tokens: totalOutput,
      cache_read_input_tokens: totalCacheRead,
      cache_creation_input_tokens: totalCacheCreate,
    };

    if (err instanceof CancelledError || signal?.aborted) {
      writeEvent(db, runId, "cancelled", { reason: "user_request" });
      onEvent?.({ type: "cancelled", payload: { reason: "user_request" } });
      cancelRun(db, runId, finalUsage, computeCost(model, finalUsage));
      return;
    }

    const msg = err instanceof Error ? err.message : String(err);
    errorRun(db, runId, msg);
    throw err;
  } finally {
    await Promise.all(mcpClients.map((c) => closeMcp(c)));
  }
}
