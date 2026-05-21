import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listRuns } from "@/lib/api";
import type { RunRow } from "@/lib/types";

export default function RunsListPage() {
  const [runs, setRuns] = useState<RunRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listRuns()
      .then(setRuns)
      .catch((err: unknown) => setError(err instanceof Error ? err.message : "unknown error"))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-muted-foreground">Loading…</p>;
  if (error) return <p className="text-destructive">{error}</p>;

  return (
    <div className="space-y-4">
      <h1 className="text-3xl font-bold">Run history</h1>
      {runs.length === 0 ? (
        <p className="text-muted-foreground">
          No runs yet.{" "}
          <Link to="/" className="underline">
            Start one
          </Link>
          .
        </p>
      ) : (
        <div className="rounded-md border border-border divide-y divide-border">
          {runs.map((r) => (
            <Link
              key={r.id}
              to={`/runs/${r.id}`}
              className="block px-4 py-3 hover:bg-muted/50 transition"
            >
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-sm truncate flex-1">{r.task}</p>
                <span className="text-xs text-muted-foreground font-mono shrink-0">{r.status}</span>
              </div>
              <p className="text-xs text-muted-foreground font-mono mt-1 truncate">
                {r.id} · {new Date(r.created_at).toLocaleString()} · {r.total_input_tokens}/
                {r.total_output_tokens} tokens
              </p>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
