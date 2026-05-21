import cors from "cors";
import express from "express";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { getDb } from "./db/connection.js";
import { runMigrations } from "./db/migrate.js";
import { healthRouter } from "./routes/health.js";
import { runsRouter } from "./routes/runs.js";
import { setupRunsWebSocket } from "./websocket/runs.js";

const db = getDb();
runMigrations(db);

const app = express();

app.use(cors());
app.use(pinoHttp({ level: env.NODE_ENV === "production" ? "info" : "debug" }));
app.use(express.json({ limit: "1mb" }));

app.use("/api/health", healthRouter);
app.use("/api/runs", runsRouter);

const server = app.listen(env.PORT, () => {
  console.log(`argus backend listening on http://localhost:${env.PORT}`);
});

setupRunsWebSocket(server);

const shutdown = (signal: string) => {
  console.log(`received ${signal}, shutting down`);
  server.close(() => process.exit(0));
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
