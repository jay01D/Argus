# Argus

A self-hostable web app that runs Claude-powered agents with deep observability — live event timeline, three-layer tracing, and the ability to **replay any past tool call** against a freshly spawned MCP server.

The 100-eyed watcher for your AI agents.

---

## What it does

You give Argus a task and a list of MCP servers. It spawns the servers, runs Claude in a multi-turn loop, and shows you everything happening live in a browser:

- Every Claude streaming event as it arrives
- Every MCP tool call (request + response)
- Every JSON-RPC frame on the wire (captured by [mcphawk](https://github.com/jay01D/mcphawk))
- Live cost meter as tokens accumulate
- Cancel button to stop a runaway agent
- **Replay** — click any past tool call, re-execute it against a fresh server, diff the new output against the original

Everything writes to a local SQLite database, so runs are persistent and shareable later.

---

## Why this exists

Most MCP observability today logs JSON-RPC frames to a dashboard and stops there. That tells you _what happened_ but not _what would happen now_. Argus adds the missing piece:

- **3-layer trace.** Anthropic SDK events (what the model said) + Argus events (what the harness did) + mcphawk frames (what flowed on the wire) — all keyed to the same run id.
- **Replay.** When a tool starts misbehaving in production, you don't have to "set up the conversation again and hope it reproduces." Click the captured request, see the new response next to the original.

This is the feature gap between Argus and Phoenix / Sentry / Logfire.

---

## Stack

Backend

- Node 20+ / TypeScript
- Express (HTTP) + `ws` (WebSocket)
- better-sqlite3 (single-file DB)
- `@anthropic-ai/sdk` (streaming agent loop)
- `@modelcontextprotocol/sdk` (spawn + talk to MCP servers)
- mcphawk (global CLI, captures wire-level JSON-RPC)

Frontend

- React 19 + Vite + TypeScript
- React Router v7
- Tailwind v3 + shadcn (classic)
- Plain `useState` + `useEffect` — no state library

Tooling

- npm workspaces (monorepo)
- Biome (lint + format)
- Lefthook (pre-commit checks)

---

## Setup

### Prerequisites

- Node 20 or later
- An Anthropic API key
- mcphawk installed globally: `npm install -g mcphawk`

### One-time install

```bash
git clone <this-repo>
cd Argus
npm install            # installs backend + frontend workspaces
```

### Configure env

Copy `backend/.env.example` to `backend/.env` and add your key:

```
ANTHROPIC_API_KEY=sk-ant-...
```

### Run

Two terminals:

```bash
# terminal 1 — backend on http://localhost:4900
npm run dev:backend

# terminal 2 — frontend on http://localhost:5173
npm run dev:frontend
```

Open `http://localhost:5173`, type a task, hit Run.

---

## How it works (one-page mental model)

```
[Browser]                  [Backend]                  [executeRun]
   │                          │                            │
   │  POST /api/runs   ───────►  createRun() → runId        │
   │ ◄────  { runId }  ─────── │  start executeRun async ───►
   │                          │                            │
   │  open WS               ──►  register socket           │
   │  /ws/runs/:id            │                            │
   │                          │ ◄───── onEvent fires ──────│
   │ ◄── push event ────────  │                            │
   │  (render in UI)          │                            │
   │                          │                            │
   │  POST /api/runs/replay  ─►  spawn fresh MCP server    │
   │     /:eventId            │  re-run that one tool      │
   │ ◄── { original, replay } │  ◄── close MCP             │
```

- **agent.ts** is the heart — spawns MCP servers (wrapped in mcphawk for wire capture), discovers their tools, runs the Claude loop, fires events for every step.
- **runs.ts** is the only place that writes to the `runs` and `events` tables.
- **routes/runs.ts** exposes 5 HTTP endpoints: start, list, get, get events, cancel, replay.
- **websocket/runs.ts** broadcasts every fired event to any browser subscribed to that runId.
- **RunPage.tsx** fetches past events via REST, then opens the WebSocket for new ones, then renders the timeline + assistant text + replay panel.

Each tool call gets logged at three layers:

| Layer                                              | Captured by                | Where it goes                    |
| -------------------------------------------------- | -------------------------- | -------------------------------- |
| Anthropic SDK events                               | for-await loop in agent.ts | `events` table                   |
| Argus events (`mcp_request`, `tool_executed`, ...) | `writeEvent()` calls       | `events` table                   |
| Wire-level JSON-RPC frames                         | mcphawk subprocess         | `backend/wires/<runId>-<idx>.db` |

---

## Use cases

- **Debug agent runs.** See exactly which turn went wrong, what Claude sent to the tool, what came back.
- **Watch drift over time.** Replay an old tool call. Did the answer change? Your server logic drifted.
- **Cost analysis.** Sort runs by `total_cost_usd`. Find the expensive ones.
- **Demo to teammates.** "Here's exactly what the agent did" — shareable run pages, no recreating from logs.

## License

MIT
