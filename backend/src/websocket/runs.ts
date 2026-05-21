import type { Server as HttpServer } from "node:http";
import { WebSocketServer } from "ws";
import { addClient, removeClient } from "../services/runRegistry.js";

const RUN_WS_PATH = /^\/ws\/runs\/([^/?]+)/;

export function setupRunsWebSocket(server: HttpServer): void {
  const wss = new WebSocketServer({ noServer: true });

  server.on("upgrade", (req, socket, head) => {
    const url = req.url ?? "";
    const match = RUN_WS_PATH.exec(url);
    if (!match) {
      socket.destroy();
      return;
    }
    const runId = match[1];
    if (!runId) {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      addClient(runId, ws);
      ws.send(JSON.stringify({ type: "ws_connected", payload: { runId } }));

      ws.on("close", () => removeClient(runId, ws));
      ws.on("error", () => removeClient(runId, ws));
    });
  });
}
