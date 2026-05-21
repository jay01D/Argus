import type { FormEvent } from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { startRun } from "@/lib/api";

const DEFAULT_CALCULATOR_PATH =
  "/Users/jaydoshi/Desktop/Argus/backend/src/mcp-servers/calculator.ts";

export default function HomePage() {
  const navigate = useNavigate();
  const [task, setTask] = useState("What is 17 + 25? Use the add_numbers tool.");
  const [model, setModel] = useState("claude-sonnet-4-6");
  const [systemPrompt, setSystemPrompt] = useState("You are a helpful assistant.");
  const [calculatorPath, setCalculatorPath] = useState(DEFAULT_CALCULATOR_PATH);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const { runId } = await startRun({
        task,
        model,
        systemPrompt,
        mcpServers: calculatorPath ? [{ command: "npx", args: ["tsx", calculatorPath] }] : [],
      });
      navigate(`/runs/${runId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "unknown error");
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold">Start a new run</h1>
        <p className="text-muted-foreground mt-1">Send a task to Claude with MCP-backed tools.</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label htmlFor="task" className="block text-sm font-medium mb-1.5">
            Task
          </label>
          <textarea
            id="task"
            value={task}
            onChange={(e) => setTask(e.target.value)}
            rows={4}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            required
          />
        </div>

        <div>
          <label htmlFor="model" className="block text-sm font-medium mb-1.5">
            Model
          </label>
          <input
            id="model"
            type="text"
            value={model}
            onChange={(e) => setModel(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div>
          <label htmlFor="systemPrompt" className="block text-sm font-medium mb-1.5">
            System prompt
          </label>
          <textarea
            id="systemPrompt"
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
            rows={2}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div>
          <label htmlFor="calc" className="block text-sm font-medium mb-1.5">
            Calculator MCP server path (leave empty to disable)
          </label>
          <input
            id="calc"
            type="text"
            value={calculatorPath}
            onChange={(e) => setCalculatorPath(e.target.value)}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button type="submit" disabled={submitting}>
          {submitting ? "Starting..." : "Start run"}
        </Button>
      </form>
    </div>
  );
}
