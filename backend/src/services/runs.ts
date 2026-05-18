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

export function completeRun(db: Database.Database, runId: string, usage: UsageStats): void {
  db.prepare(
    `UPDATE runs
       SET status = 'completed',
           total_input_tokens = ?,
           total_output_tokens = ?,
           total_cache_read_tokens = ?,
           total_cache_creation_tokens = ?,
           ended_at = ?
       WHERE id = ?`,
  ).run(
    usage.input_tokens,
    usage.output_tokens,
    usage.cache_read_input_tokens ?? 0,
    usage.cache_creation_input_tokens ?? 0,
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
