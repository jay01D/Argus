import { existsSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { afterAll, describe, expect, it } from "vitest";
import { runMigrations } from "../src/db/migrate.js";

const TMP_DB = join(tmpdir(), `argus-test-${Date.now()}.db`);

describe("db migrations", () => {
  afterAll(() => {
    if (existsSync(TMP_DB)) unlinkSync(TMP_DB);
  });

  it("creates all 5 domain tables + the _migrations tracker", () => {
    const db = new Database(TMP_DB);
    db.pragma("foreign_keys = ON");
    runMigrations(db);

    const rows = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name")
      .all() as { name: string }[];
    const tables = rows.map((r) => r.name);

    expect(tables).toContain("runs");
    expect(tables).toContain("events");
    expect(tables).toContain("mcp_calls");
    expect(tables).toContain("mcp_servers");
    expect(tables).toContain("shared_links");
    expect(tables).toContain("_migrations");

    db.close();
  });

  it("is idempotent — running twice does not error", () => {
    const db = new Database(TMP_DB);
    runMigrations(db);
    runMigrations(db);
    db.close();
  });
});
