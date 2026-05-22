import type { FormEvent } from "react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { startRun } from "@/lib/api";

// each row in the form — one MCP server config
// id is a stable key for React (using array index breaks if rows are removed/reordered)
// args is a single string (space-separated) for easy editing, we split on submit
interface ServerRow {
  id: number;
  command: string;
  argsString: string;
}

const DEFAULT_ROWS: ServerRow[] = [
  {
    id: 1,
    command: "npx",
    argsString: "tsx /Users/jaydoshi/Desktop/Argus/backend/src/mcp-servers/calculator.ts",
  },
  {
    id: 2,
    command: "npx",
    argsString: "tsx /Users/jaydoshi/Desktop/Argus/backend/src/mcp-servers/multiplier.ts",
  },
];

export default function HomePage() {
  const navigate = useNavigate();
  const [task, setTask] = useState(
    "What is 17 + 25, then multiply that result by 3? Use the tools.",
  );
  const [model, setModel] = useState("claude-sonnet-4-6");
  const [systemPrompt, setSystemPrompt] = useState("You are a helpful assistant.");
  const [servers, setServers] = useState<ServerRow[]>(DEFAULT_ROWS);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function updateServer(id: number, patch: Partial<ServerRow>) {
    setServers((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  }

  function addServer() {
    // Date.now() is good enough for a stable, unique React key per click
    setServers((prev) => [...prev, { id: Date.now(), command: "npx", argsString: "" }]);
  }

  function removeServer(id: number) {
    setServers((prev) => prev.filter((s) => s.id !== id));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      // turn each row's argsString into a real array, drop empty rows
      const mcpServers = servers
        .filter((s) => s.command.trim().length > 0)
        .map((s) => ({
          command: s.command.trim(),
          args: s.argsString.trim().split(/\s+/).filter(Boolean),
        }));

      const { runId } = await startRun({
        task,
        model,
        systemPrompt,
        mcpServers,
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
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-sm font-medium">MCP servers</span>
            <Button type="button" size="sm" variant="outline" onClick={addServer}>
              + Add server
            </Button>
          </div>
          <p className="text-xs text-muted-foreground mb-2">
            Each row spawns one MCP server. Args are space-separated.
          </p>
          <div className="space-y-2">
            {servers.length === 0 && (
              <p className="text-sm text-muted-foreground italic">
                No MCP servers — Claude will answer from its own knowledge only.
              </p>
            )}
            {servers.map((s) => (
              <div
                key={s.id}
                className="flex gap-2 items-start rounded-md border border-border p-2"
              >
                <div className="flex-1 space-y-1">
                  <input
                    type="text"
                    value={s.command}
                    onChange={(e) => updateServer(s.id, { command: e.target.value })}
                    placeholder="command (e.g. npx)"
                    className="w-full rounded border border-input bg-background px-2 py-1 text-xs font-mono"
                  />
                  <input
                    type="text"
                    value={s.argsString}
                    onChange={(e) => updateServer(s.id, { argsString: e.target.value })}
                    placeholder="args (space-separated, e.g. tsx /path/to/server.ts)"
                    className="w-full rounded border border-input bg-background px-2 py-1 text-xs font-mono"
                  />
                </div>
                <Button type="button" size="sm" variant="ghost" onClick={() => removeServer(s.id)}>
                  ✕
                </Button>
              </div>
            ))}
          </div>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button type="submit" disabled={submitting}>
          {submitting ? "Starting..." : "Start run"}
        </Button>
      </form>
    </div>
  );
}
