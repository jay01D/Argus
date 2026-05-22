/**
 * Argus test MCP server — multiplier.
 * Same shape as calculator.ts but exposes multiply_numbers instead.
 * Used to validate multi-MCP-server runs end-to-end.
 */
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const server = new Server(
  { name: "argus-multiplier", version: "0.1.0" },
  { capabilities: { tools: {} } },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "multiply_numbers",
      description: "Multiply two numbers and return the product.",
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
  if (request.params.name !== "multiply_numbers") {
    throw new Error(`Unknown tool: ${request.params.name}`);
  }
  const args = request.params.arguments as { a: number; b: number };
  const product = args.a * args.b;
  return {
    content: [{ type: "text", text: String(product) }],
  };
});

const transport = new StdioServerTransport();
await server.connect(transport);
