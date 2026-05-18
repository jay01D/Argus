/**
 * Argus test MCP server — calculator.
 * Speaks JSON-RPC 2.0 over stdio. Exposes one tool: add_numbers.
 * Used by hello-claude.ts to validate the MCP integration end-to-end.
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const server = new Server(
  { name: "argus-calculator", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "add_numbers",
      description: "Add two numbers and return the sum.",
      inputSchema: {
        type: "object",
        properties: {
          a: { type: "number", description: "First number" },
          b: { type: "number", description: "Second number" },
        },
        required: ["a", "b"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  if (request.params.name !== "add_numbers") {
    throw new Error(`Unknown tool: ${request.params.name}`);
  }
  const args = request.params.arguments as { a: number; b: number };
  const sum = args.a + args.b;
  return {
    content: [{ type: "text", text: String(sum) }],
  };
});

const transport = new StdioServerTransport();
await server.connect(transport);
