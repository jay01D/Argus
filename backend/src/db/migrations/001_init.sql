-- catalog of user-saved MCP server configs (the picker UI reads this)
CREATE TABLE IF NOT EXISTS mcp_servers (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  transport  TEXT NOT NULL CHECK (transport IN ('stdio', 'sse')),
  command    TEXT,
  url        TEXT,
  env_json   TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mcp_servers_name ON mcp_servers(name);

-- one row per agent run (status + totals + snapshot of servers used)
CREATE TABLE IF NOT EXISTS runs (
  id                          TEXT PRIMARY KEY,
  model                       TEXT NOT NULL,
  system_prompt               TEXT NOT NULL,
  task                        TEXT NOT NULL,
  server_configs_json         TEXT NOT NULL DEFAULT '[]',
  status                      TEXT NOT NULL CHECK (status IN ('queued', 'running', 'paused', 'completed', 'cancelled', 'errored')),
  total_input_tokens          INTEGER NOT NULL DEFAULT 0,
  total_output_tokens         INTEGER NOT NULL DEFAULT 0,
  total_cache_read_tokens     INTEGER NOT NULL DEFAULT 0,
  total_cache_creation_tokens INTEGER NOT NULL DEFAULT 0,
  total_cost_usd              REAL NOT NULL DEFAULT 0,
  error_message               TEXT,
  started_at                  INTEGER,
  ended_at                    INTEGER,
  created_at                  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_runs_status ON runs(status);
CREATE INDEX IF NOT EXISTS idx_runs_created_at ON runs(created_at);

-- every event during a run (LLM tokens, tool_use, status changes, errors)
CREATE TABLE IF NOT EXISTS events (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id       TEXT NOT NULL,
  type         TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  ts           INTEGER NOT NULL,
  FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_events_run_id_ts ON events(run_id, ts);

-- denormalized from mcphawk's SQLite for fast timeline rendering
CREATE TABLE IF NOT EXISTS mcp_calls (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id      TEXT NOT NULL,
  server_name TEXT,
  method      TEXT,
  tool_name   TEXT,
  args_json   TEXT,
  result_json TEXT,
  is_error    INTEGER NOT NULL DEFAULT 0,
  latency_ms  INTEGER,
  request_ts  INTEGER NOT NULL,
  response_ts INTEGER,
  FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_mcp_calls_run_id_request_ts ON mcp_calls(run_id, request_ts);

-- signed tokens for public read-only run views
CREATE TABLE IF NOT EXISTS shared_links (
  token      TEXT PRIMARY KEY,
  run_id     TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER,
  FOREIGN KEY (run_id) REFERENCES runs(id) ON DELETE CASCADE
);
