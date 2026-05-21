import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getEvents, getRun, WS_BASE } from "@/lib/api";
import type { RunRow } from "@/lib/types";

interface TimelineEvent {
  type: string;
  payload: unknown;
  ts: number;
  localId: number;
}

type ConnectionStatus = "loading" | "connected" | "closed";

export default function RunPage() {
  const { runId } = useParams<{ runId: string }>();
  const [run, setRun] = useState<RunRow | null>(null);
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!runId) return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    let localIdCounter = 0;

    async function init() {
      try {
        const runData = await getRun(runId as string);
        if (cancelled) return;
        setRun(runData);

        const pastEvents = await getEvents(runId as string);
        if (cancelled) return;

        const parsed: TimelineEvent[] = pastEvents.map((e) => ({
          type: e.type,
          payload: JSON.parse(e.payload_json) as unknown,
          ts: e.ts,
          localId: localIdCounter++,
        }));
        setEvents(parsed);

        ws = new WebSocket(`${WS_BASE}/ws/runs/${runId}`);
        ws.onopen = () => setConnectionStatus("connected");
        ws.onmessage = (msg) => {
          const data = JSON.parse(msg.data) as {
            type: string;
            payload: unknown;
          };
          if (data.type === "ws_connected") return;
          setEvents((prev) => [
            ...prev,
            {
              type: data.type,
              payload: data.payload,
              ts: Date.now(),
              localId: localIdCounter++,
            },
          ]);
          if (data.type === "message_stop") {
            getRun(runId as string)
              .then((r) => {
                if (!cancelled) setRun(r);
              })
              .catch(() => {});
          }
        };
        ws.onclose = () => setConnectionStatus("closed");
        ws.onerror = () => setConnectionStatus("closed");
      } catch (err) {
        setError(err instanceof Error ? err.message : "unknown error");
      }
    }

    init();

    return () => {
      cancelled = true;
      ws?.close();
    };
  }, [runId]);

  const assistantText = useMemo(() => {
    const byIndex = new Map<number, string[]>();
    for (const e of events) {
      if (e.type !== "content_block_delta") continue;
      const p = e.payload as {
        index?: number;
        delta?: { type?: string; text?: string };
      };
      if (p.delta?.type !== "text_delta") continue;
      const idx = p.index ?? 0;
      const arr = byIndex.get(idx) ?? [];
      arr.push(p.delta.text ?? "");
      byIndex.set(idx, arr);
    }
    return Array.from(byIndex.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, arr]) => arr.join(""))
      .join("\n\n");
  }, [events]);

  if (error) {
    return (
      <div className="space-y-2">
        <p className="text-destructive">{error}</p>
        <Link to="/" className="text-sm underline text-muted-foreground">
          Back home
        </Link>
      </div>
    );
  }

  if (!run) {
    return <p className="text-muted-foreground">Loading…</p>;
  }

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-xl font-bold font-mono">{run.id}</h1>
          <StatusBadge status={run.status} />
          <ConnectionBadge status={connectionStatus} />
        </div>
        <p className="text-sm text-muted-foreground">
          {run.model} · {run.total_input_tokens} in / {run.total_output_tokens} out tokens
        </p>
        <p className="text-sm bg-muted px-3 py-2 rounded">{run.task}</p>
        {run.error_message && (
          <p className="text-sm text-destructive bg-destructive/10 px-3 py-2 rounded">
            {run.error_message}
          </p>
        )}
      </header>

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2">
          Assistant output
        </h2>
        <div className="rounded-md border border-border bg-card p-4 min-h-[80px] whitespace-pre-wrap text-sm">
          {assistantText || <span className="text-muted-foreground">No text yet…</span>}
        </div>
      </section>

      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground mb-2">
          Event timeline ({events.length})
        </h2>
        <div className="rounded-md border border-border divide-y divide-border max-h-[600px] overflow-y-auto">
          {events.length === 0 ? (
            <p className="px-3 py-3 text-sm text-muted-foreground">No events yet…</p>
          ) : (
            events.map((e) => {
              const expanded = expandedIds.has(e.localId);
              return (
                <div key={e.localId} className="px-3 py-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setExpandedIds((prev) => {
                        const next = new Set(prev);
                        if (next.has(e.localId)) next.delete(e.localId);
                        else next.add(e.localId);
                        return next;
                      });
                    }}
                    className="w-full text-left flex items-center gap-3 font-mono text-xs"
                  >
                    <span className="text-muted-foreground shrink-0">
                      {new Date(e.ts).toLocaleTimeString()}
                    </span>
                    <span className={typeColor(e.type)}>{e.type}</span>
                  </button>
                  {expanded && (
                    <pre className="mt-2 text-xs bg-muted p-2 rounded overflow-x-auto">
                      {JSON.stringify(e.payload, null, 2)}
                    </pre>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "completed" ? "bg-green-700" : status === "errored" ? "bg-red-700" : "bg-blue-700";
  return <span className={`text-xs px-2 py-0.5 rounded-full ${color} text-white`}>{status}</span>;
}

function ConnectionBadge({ status }: { status: ConnectionStatus }) {
  const color =
    status === "connected"
      ? "bg-green-600/20 text-green-400"
      : status === "loading"
        ? "bg-yellow-600/20 text-yellow-400"
        : "bg-zinc-600/20 text-zinc-400";
  return <span className={`text-xs px-2 py-0.5 rounded-full ${color}`}>WS: {status}</span>;
}

function typeColor(type: string): string {
  if (type.startsWith("mcp_")) return "text-purple-400";
  if (type === "tool_executed") return "text-green-400";
  if (type === "tools_discovered") return "text-cyan-400";
  if (type === "max_turns_exceeded" || type === "error") return "text-red-400";
  return "text-zinc-300";
}
