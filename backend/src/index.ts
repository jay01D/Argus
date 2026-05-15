import express from "express";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { getDb } from "./db/connection.js";
import { runMigrations } from "./db/migrate.js";
import { healthRouter } from "./routes/health.js";

const db = getDb();
runMigrations(db);

const app = express();

app.use(pinoHttp({ level: env.NODE_ENV === "production" ? "info" : "debug" }));
app.use(express.json({ limit: "1mb" }));

app.use("/api/health", healthRouter);

const server = app.listen(env.PORT, () => {
  console.log(`argus backend listening on http://localhost:${env.PORT}`);
});

// const shutdown = (signal: string) => () => {
//   console.log(`received ${signal}, shutting down`);
//   closeDb();
//   server.close(() => process.exit(0));
// };
// process.on("SIGTERM", shutdown("SIGTERM"));
// process.on("SIGINT", shutdown("SIGINT"));

const shutdown = (signal: string) => {
  console.log(`received ${signal}, shutting down`);
  server.close(() => process.exit(0));
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
