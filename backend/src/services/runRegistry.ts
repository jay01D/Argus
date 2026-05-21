import type { WebSocket } from "ws";

const wsClients = new Map<string, Set<WebSocket>>();
const abortControllers = new Map<string, AbortController>();

export function addClient(runId: string, ws: WebSocket): void {
  let set = wsClients.get(runId);
  if (!set) {
    set = new Set();
    wsClients.set(runId, set);
  }
  set.add(ws);
}

export function removeClient(runId: string, ws: WebSocket): void {
  const set = wsClients.get(runId);
  if (!set) return;
  set.delete(ws);
  if (set.size === 0) wsClients.delete(runId);
}

export function broadcast(runId: string, payload: unknown): void {
  const set = wsClients.get(runId);
  if (!set) return;
  const json = JSON.stringify(payload);
  for (const ws of set) {
    if (ws.readyState === ws.OPEN) {
      ws.send(json);
    }
  }
}

export function registerAbortController(runId: string, controller: AbortController): void {
  abortControllers.set(runId, controller);
}

export function abortRun(runId: string): boolean {
  const controller = abortControllers.get(runId);
  if (!controller) return false;
  controller.abort();
  abortControllers.delete(runId);
  return true;
}

export function removeAbortController(runId: string): void {
  abortControllers.delete(runId);
}
