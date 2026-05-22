import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import {
  cancelRun,
  getEvents,
  getRun,
  getWires,
  type ReplayResult,
  replayTool,
  type WireFrame,
  WS_BASE,
} from "@/lib/api";
import type { RunRow } from "@/lib/types";

interface TimelineEvent {
  type: string;
  payload: unknown;
  ts: number;
  localId: number;
  // DB id when we know it (from REST fetch or WS dbId field). Only present for tool_executed.
  dbId?: number;
}

type ConnectionStatus = "loading" | "connected" | "closed";

export default function RunPage() {
  const { runId } = useParams<{ runId: string }>();
  const [run, setRun] = useState<RunRow | null>(null);
  const [events, setEvents] = useState<TimelineEvent[]>([]);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("loading");
  const [error, setError] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<number>>(new Set());
  const [liveCost, setLiveCost] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [wires, setWires] = useState<WireFrame[] | null>(null);
  const [wiresLoading, setWiresLoading] = useState(false);
  // replay results keyed by event dbId — one entry per replayed event
  const [replays, setReplays] = useState<Record<number, ReplayResult>>({});
  const [replayingId, setReplayingId] = useState<number | null>(null);

  useEffect(() => {
    if (!runId) return;
    let cancelledFlag = false;
    let ws: WebSocket | null = null;
    let localIdCounter = 0;

    async function init() {
      try {
        const runData = await getRun(runId as string);
        if (cancelledFlag) return;
        setRun(runData);

        const pastEvents = await getEvents(runId as string);
        if (cancelledFlag) return;

        const parsed: TimelineEvent[] = pastEvents.map((e) => ({
          type: e.type,
          payload: JSON.parse(e.payload_json) as unknown,
          ts: e.ts,
          localId: localIdCounter++,
          // every REST event carries its DB id, useful for replaying tool_executed rows
          dbId: e.id,
        }));
        setEvents(parsed);

        // Initialize liveCost from any past usage_update event
        for (let i = parsed.length - 1; i >= 0; i--) {
          if (parsed[i].type === "usage_update") {
            const p = parsed[i].payload as { cost_usd?: number };
            if (typeof p.cost_usd === "number") setLiveCost(p.cost_usd);
            break;
          }
        }

        ws = new WebSocket(`${WS_BASE}/ws/runs/${runId}`);
        ws.onopen = () => setConnectionStatus("connected");
        ws.onmessage = (msg) => {
          const data = JSON.parse(msg.data) as {
            type: string;
            payload: unknown;
            dbId?: number;
          };
          if (data.type === "ws_connected") return;
          setEvents((prev) => [
            ...prev,
            {
              type: data.type,
              payload: data.payload,
              ts: Date.now(),
              localId: localIdCounter++,
              dbId: data.dbId,
            },
          ]);
          if (data.type === "usage_update") {
            const p = data.payload as { cost_usd?: number };
            if (typeof p.cost_usd === "number") setLiveCost(p.cost_usd);
          }
          if (data.type === "message_stop" || data.type === "cancelled" || data.type === "error") {
            getRun(runId as string)
              .then((r) => {
                if (!cancelledFlag) setRun(r);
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
      cancelledFlag = true;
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

  async function handleCancel() {
    if (!runId || cancelling) return;
    setCancelling(true);
    try {
      await cancelRun(runId);
    } catch (err) {
      console.error("cancel failed:", err);
      setCancelling(false);
    }
  }

  async function loadWires() {
    if (!runId) return;
    setWiresLoading(true);
    try {
      const data = await getWires(runId);
      setWires(data);
    } catch (err) {
      console.error("loading wires failed:", err);
    } finally {
      setWiresLoading(false);
    }
  }

  async function handleReplay(dbId: number) {
    if (replayingId !== null) return;
    setReplayingId(dbId);
    try {
      const result = await replayTool(dbId);
      setReplays((prev) => ({ ...prev, [dbId]: result }));
    } catch (err) {
      console.error("replay failed:", err);
    } finally {
      setReplayingId(null);
    }
  }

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

  const isRunning = run.status === "running";
  const displayCost = liveCost ?? run.total_cost_usd ?? 0;

  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="text-xl font-bold font-mono">{run.id}</h1>
          <StatusBadge status={run.status} />
          <ConnectionBadge status={connectionStatus} />
          <span className="ml-auto font-mono text-sm">${displayCost.toFixed(4)}</span>
          {isRunning && (
            <Button variant="destructive" size="sm" onClick={handleCancel} disabled={cancelling}>
              {cancelling ? "Cancelling…" : "Cancel"}
            </Button>
          )}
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
              const isReplayable = e.type === "tool_executed" && typeof e.dbId === "number";
              const replayResult = e.dbId != null ? replays[e.dbId] : undefined;
              return (
                <div key={e.localId} className="px-3 py-1.5">
                  <div className="flex items-center gap-2">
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
                      className="flex-1 text-left flex items-center gap-3 font-mono text-xs"
                    >
                      <span className="text-muted-foreground shrink-0">
                        {new Date(e.ts).toLocaleTimeString()}
                      </span>
                      <span className={typeColor(e.type)}>{e.type}</span>
                    </button>
                    {isReplayable && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleReplay(e.dbId as number)}
                        disabled={replayingId !== null}
                      >
                        {replayingId === e.dbId ? "Replaying…" : "Replay"}
                      </Button>
                    )}
                  </div>
                  {expanded && (
                    <pre className="mt-2 text-xs bg-muted p-2 rounded overflow-x-auto">
                      {JSON.stringify(e.payload, null, 2)}
                    </pre>
                  )}
                  {replayResult && (
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs font-mono">
                      <div className="rounded border border-border p-2">
                        <p className="text-muted-foreground mb-1">Original</p>
                        <pre className="whitespace-pre-wrap">{replayResult.original}</pre>
                      </div>
                      <div
                        className={`rounded border p-2 ${
                          replayResult.error
                            ? "border-red-500 bg-red-950/30"
                            : replayResult.match
                              ? "border-green-700 bg-green-950/30"
                              : "border-orange-500 bg-orange-950/30"
                        }`}
                      >
                        <p className="text-muted-foreground mb-1">
                          Replay{" "}
                          {replayResult.match
                            ? "(match)"
                            : replayResult.error
                              ? "(error)"
                              : "(differs)"}
                        </p>
                        <pre className="whitespace-pre-wrap">
                          {replayResult.error ?? replayResult.replay}
                        </pre>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
            Wire frames {wires ? `(${wires.length})` : ""}
          </h2>
          <Button onClick={loadWires} disabled={wiresLoading} size="sm" variant="outline">
            {wiresLoading ? "Loading…" : wires ? "Refresh" : "Show wire frames"}
          </Button>
        </div>
        {wires && (
          <div className="rounded-md border border-border divide-y divide-border max-h-[400px] overflow-y-auto">
            {wires.length === 0 ? (
              <p className="px-3 py-3 text-sm text-muted-foreground">
                No wire frames captured. (mcphawk may not be installed, or the run had no MCP
                servers.)
              </p>
            ) : (
              wires.map((w) => (
                <div
                  key={w.id}
                  className="px-3 py-1.5 font-mono text-xs flex items-center gap-2 flex-wrap"
                >
                  <span className="text-muted-foreground shrink-0">
                    {new Date(w.ts).toLocaleTimeString()}
                  </span>
                  <span
                    className={
                      w.direction === "client_to_server" ? "text-blue-400" : "text-green-400"
                    }
                  >
                    {w.direction === "client_to_server" ? "→" : "←"}
                  </span>
                  <span className="text-zinc-400">{w.kind}</span>
                  {w.method && <span className="text-yellow-400">{w.method}</span>}
                  {w.tool_name && <span className="text-cyan-400">{w.tool_name}</span>}
                  {w.is_error === 1 && <span className="text-red-400">error</span>}
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  const color =
    status === "completed"
      ? "bg-green-700"
      : status === "errored"
        ? "bg-red-700"
        : status === "cancelled"
          ? "bg-orange-700"
          : "bg-blue-700";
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
  if (type === "usage_update") return "text-yellow-400";
  if (type === "cancelled") return "text-orange-400";
  if (type === "max_turns_exceeded" || type === "error") return "text-red-400";
  return "text-zinc-300";
}
