import type { EventRow, RunRow, StartRunInput } from "./types";

export const API_BASE = "http://localhost:4900";
export const WS_BASE = "ws://localhost:4900";

interface ApiResponse<T> {
  data: T | null;
  error: { code: string; details?: unknown } | null;
  message: string;
}

async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, options);
  const body = (await res.json()) as ApiResponse<T>;
  if (body.error) {
    throw new Error(`${body.error.code}: ${body.message}`);
  }
  return body.data as T;
}

export function startRun(input: StartRunInput): Promise<{ runId: string }> {
  return api("/api/runs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
}

export function getRun(runId: string): Promise<RunRow> {
  return api(`/api/runs/${runId}`);
}

export function getEvents(runId: string, sinceId = 0): Promise<EventRow[]> {
  return api(`/api/runs/${runId}/events?sinceId=${sinceId}`);
}

export function listRuns(): Promise<RunRow[]> {
  return api("/api/runs");
}

export function cancelRun(runId: string): Promise<{ runId: string }> {
  return api(`/api/runs/${runId}/cancel`, { method: "POST" });
}

// one row per JSON-RPC frame that flowed in/out of an MCP server, captured by mcphawk
export interface WireFrame {
  id: number;
  ts: number;
  direction: string; // "client_to_server" or "server_to_client"
  kind: string; // "msg", "notification", etc.
  method: string | null;
  tool_name: string | null;
  jsonrpc_id: string | null;
  is_error: number;
  raw: string; // the original JSON-RPC text
}

export function getWires(runId: string): Promise<WireFrame[]> {
  return api(`/api/runs/${runId}/wires`);
}

// what the backend returns after re-running one past tool call
export interface ReplayResult {
  eventId: number;
  name: string;
  input: Record<string, unknown>;
  original: string;
  replay: string;
  match: boolean;
  error: string | null;
}

export function replayTool(eventId: number): Promise<ReplayResult> {
  return api(`/api/runs/replay/${eventId}`, { method: "POST" });
}
