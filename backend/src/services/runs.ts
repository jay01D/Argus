import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";

export interface CreateRunInput {
  model: string;
  systemPrompt: string;
  task: string;
}

export interface UsageStats {
  input_tokens: number;
  output_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
}

export function createRun(db: Database.Database, input: CreateRunInput): string {
  const id = `r_${randomUUID()}`;
  const now = Date.now();
  db.prepare(
    `INSERT INTO runs (id, model, system_prompt, task, status, created_at, started_at)
       VALUES (?, ?, ?, ?, 'running', ?, ?)`,
  ).run(id, input.model, input.systemPrompt, input.task, now, now);
  return id;
}

export function completeRun(
  db: Database.Database,
  runId: string,
  usage: UsageStats,
  costUsd = 0,
): void {
  db.prepare(
    `UPDATE runs
       SET status = 'completed',
           total_input_tokens = ?,
           total_output_tokens = ?,
           total_cache_read_tokens = ?,
           total_cache_creation_tokens = ?,
           total_cost_usd = ?,
           ended_at = ?
       WHERE id = ?`,
  ).run(
    usage.input_tokens,
    usage.output_tokens,
    usage.cache_read_input_tokens ?? 0,
    usage.cache_creation_input_tokens ?? 0,
    costUsd,
    Date.now(),
    runId,
  );
}

export function errorRun(db: Database.Database, runId: string, errorMessage: string): void {
  db.prepare(
    `UPDATE runs
       SET status = 'errored',
           error_message = ?,
           ended_at = ?
       WHERE id = ?`,
  ).run(errorMessage, Date.now(), runId);
}

export function cancelRun(
  db: Database.Database,
  runId: string,
  usage: UsageStats,
  costUsd = 0,
): void {
  db.prepare(
    `UPDATE runs
       SET status = 'cancelled',
           total_input_tokens = ?,
           total_output_tokens = ?,
           total_cache_read_tokens = ?,
           total_cache_creation_tokens = ?,
           total_cost_usd = ?,
           ended_at = ?
       WHERE id = ?`,
  ).run(
    usage.input_tokens,
    usage.output_tokens,
    usage.cache_read_input_tokens ?? 0,
    usage.cache_creation_input_tokens ?? 0,
    costUsd,
    Date.now(),
    runId,
  );
}

export function writeEvent(
  db: Database.Database,
  runId: string,
  type: string,
  payload: unknown,
): void {
  db.prepare(
    `INSERT INTO events (run_id, type, payload_json, ts)
       VALUES (?, ?, ?, ?)`,
  ).run(runId, type, JSON.stringify(payload), Date.now());
}

export interface RunRow {
  id: string;
  model: string;
  system_prompt: string;
  task: string;
  status: string;
  total_input_tokens: number;
  total_output_tokens: number;
  total_cache_read_tokens: number;
  total_cache_creation_tokens: number;
  total_cost_usd: number;
  error_message: string | null;
  started_at: number | null;
  ended_at: number | null;
  created_at: number;
}

export interface EventRow {
  id: number;
  run_id: string;
  type: string;
  payload_json: string;
  ts: number;
}

export function getRun(db: Database.Database, runId: string): RunRow | undefined {
  return db.prepare("SELECT * FROM runs WHERE id = ?").get(runId) as RunRow | undefined;
}

export function listRuns(db: Database.Database, limit = 50): RunRow[] {
  return db.prepare("SELECT * FROM runs ORDER BY created_at DESC LIMIT ?").all(limit) as RunRow[];
}

export function getEvents(db: Database.Database, runId: string, sinceId = 0): EventRow[] {
  return db
    .prepare("SELECT * FROM events WHERE run_id = ? AND id > ? ORDER BY id ASC")
    .all(runId, sinceId) as EventRow[];
}
