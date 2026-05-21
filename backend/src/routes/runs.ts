import Anthropic from "@anthropic-ai/sdk";
import { Router } from "express";
import { env } from "../config/env.js";
import { getDb } from "../db/connection.js";
import { createRunSchema } from "../schemas/runs.js";
import { executeRun } from "../services/agent.js";
import { broadcast } from "../services/runRegistry.js";
import { createRun, getEvents, getRun, listRuns } from "../services/runs.js";
import { fail, ok } from "../utils/response.js";

const db = getDb();
const anthropic = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY ?? "" });

export const runsRouter: Router = Router();

runsRouter.post("/", (req, res) => {
  if (!env.ANTHROPIC_API_KEY) {
    res.status(500).json(fail("no_api_key", "ANTHROPIC_API_KEY not set in backend/.env"));
    return;
  }

  const parsed = createRunSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json(fail("invalid_body", "validation failed", parsed.error.flatten()));
    return;
  }
  const body = parsed.data;

  const runId = createRun(db, {
    model: body.model,
    systemPrompt: body.systemPrompt,
    task: body.task,
  });

  res.status(201).json(ok({ runId }, "run started"));

  void executeRun({
    db,
    anthropic,
    runId,
    model: body.model,
    systemPrompt: body.systemPrompt,
    task: body.task,
    mcpServers: body.mcpServers,
    onEvent: (e) => broadcast(runId, e),
  }).catch((err) => {
    console.error(`run ${runId} failed:`, err);
  });
});

runsRouter.get("/", (_req, res) => {
  const runs = listRuns(db);
  res.json(ok(runs));
});

runsRouter.get("/:runId", (req, res) => {
  const run = getRun(db, req.params.runId);
  if (!run) {
    res.status(404).json(fail("not_found", "run not found"));
    return;
  }
  res.json(ok(run));
});

runsRouter.get("/:runId/events", (req, res) => {
  const sinceId = Number(req.query.sinceId ?? 0) || 0;
  const events = getEvents(db, req.params.runId, sinceId);
  res.json(ok(events));
});
