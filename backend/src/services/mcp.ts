import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export interface McpToolResult {
  text: string;
  raw: unknown;
}

export async function spawnMcpServer(command: string, args: string[]): Promise<Client> {
  const transport = new StdioClientTransport({ command, args });
  const client = new Client({ name: "argus-client", version: "0.1.0" }, { capabilities: {} });
  await client.connect(transport);
  return client;
}

export async function callTool(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<McpToolResult> {
  const result = await client.callTool({ name, arguments: args });

  const content = result.content as Array<{ type: string; text?: string }>;
  const firstText = content.find((c) => c.type === "text")?.text ?? "";

  return { text: firstText, raw: result };
}

export async function closeMcp(client: Client): Promise<void> {
  await client.close();
}
