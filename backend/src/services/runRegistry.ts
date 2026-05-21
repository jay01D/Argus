import type { WebSocket } from "ws";

const registry = new Map<string, Set<WebSocket>>();

export function addClient(runId: string, ws: WebSocket): void {
  let set = registry.get(runId);
  if (!set) {
    set = new Set();
    registry.set(runId, set);
  }
  set.add(ws);
}

export function removeClient(runId: string, ws: WebSocket): void {
  const set = registry.get(runId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) registry.delete(runId);
}

export function broadcast(runId: string, payload: unknown): void {
  const set = registry.get(runId);
  if (!set) return;
  const json = JSON.stringify(payload);
  for (const ws of set) {
    if (ws.readyState === ws.OPEN) {
      ws.send(json);
    }
  }
}
