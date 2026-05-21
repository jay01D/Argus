import type Anthropic from "@anthropic-ai/sdk";
import type Database from "better-sqlite3";
import { callTool, closeMcp, spawnMcpServer } from "./mcp.js";
import { completeRun, errorRun, writeEvent } from "./runs.js";

export interface McpServerSpec {
  command: string;
  args: string[];
}

export interface AgentEvent {
  type: string;
  payload: unknown;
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
  onEvent?: (event: AgentEvent) => void;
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
    onEvent,
  } = input;

  const mcpClients = await Promise.all(mcpServers.map((s) => spawnMcpServer(s.command, s.args)));

  const toolRouting = new Map<string, (typeof mcpClients)[number]>();
  const TOOLS: Anthropic.Tool[] = [];
  for (const client of mcpClients) {
    const discovered = await client.listTools();
    for (const t of discovered.tools) {
      TOOLS.push({
        name: t.name,
        description: t.description ?? "",
        input_schema: t.inputSchema as Anthropic.Tool["input_schema"],
      });
      toolRouting.set(t.name, client);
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

  // first spawn all mcp servers then list all the tools in Tools array then in
  // toolRouting map tools to its mcp client
  // then write to DB tool_discovered event

  const messages: Anthropic.MessageParam[] = [{ role: "user", content: task }];

  let totalInput = 0;
  let totalOutput = 0;
  let totalCacheRead = 0;
  let totalCacheCreate = 0;
  let turn = 0;

  try {
    while (true) {
      turn++;
      if (turn > maxTurns) {
        writeEvent(db, runId, "max_turns_exceeded", { limit: maxTurns });
        throw new Error(`max turns exceeded (${maxTurns})`);
      }

      const stream = anthropic.messages.stream({
        model,
        max_tokens: maxTokens,
        system: systemPrompt,
        tools: TOOLS,
        messages,
      });

      for await (const event of stream) {
        writeEvent(db, runId, event.type, event);
        onEvent?.({ type: event.type, payload: event });
      }

      const final = await stream.finalMessage();
      totalInput += final.usage.input_tokens;
      totalOutput += final.usage.output_tokens;
      totalCacheRead += final.usage.cache_read_input_tokens ?? 0;
      totalCacheCreate += final.usage.cache_creation_input_tokens ?? 0;

      messages.push({ role: "assistant", content: final.content });

      if (final.stop_reason !== "tool_use") break;

      const toolResults: Anthropic.ToolResultBlockParam[] = [];
      for (const block of final.content) {
        if (block.type !== "tool_use") continue;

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

        const client = toolRouting.get(block.name);
        if (!client) {
          throw new Error(`no MCP server owns tool: ${block.name}`);
        }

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

        writeEvent(db, runId, "tool_executed", {
          tool_use_id: block.id,
          name: block.name,
          input: block.input,
          output: resultText,
        });

        toolResults.push({
          type: "tool_result",
          tool_use_id: block.id,
          content: resultText,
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
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errorRun(db, runId, msg);
    throw err;
  } finally {
    await Promise.all(mcpClients.map((c) => closeMcp(c)));
  }
}
