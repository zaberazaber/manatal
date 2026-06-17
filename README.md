# Multi-Tenant ATS

I built this as a production-ready foundation for a multi-tenant Applicant Tracking System. It lets independent recruitment organizations manage jobs, candidates, and hiring pipelines in fully isolated workspaces, with each team's data stored in the cloud region of their choice.

---

## Why I built it this way

The core challenge I was solving was serving international organizations like Hays, where multiple offices each need data sovereignty — a Tokyo office's candidates must never be visible to a London office, and both offices need to authenticate with the same credentials. I had two competing concerns to resolve:

- **Identity is global** — a user belongs to one account in Tokyo and another in Singapore, and shouldn't need two passwords
- **Data is regional** — hiring data must stay in the region the account owner chose

This led me to a **two-plane architecture**. The Global Plane owns identity, memberships, and routing. The Regional Plane owns the actual recruitment data. Every request passes through both, with mandatory `account_id` enforcement at the database query layer as a security hard-stop against cross-tenant leakage.

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                          Browser (React)                         │
│                                                                  │
│  ┌──────────────────────────────────────────────────────────┐   │
│  │  KanbanBoard.tsx — Drag-and-drop pipeline board          │   │
│  │  useKanbanState  — Optimistic updates + revert on error  │   │
│  │  useJobWebSocket — Live events + exponential backoff     │   │
│  └─────────────────────┬────────────────────┬───────────────┘   │
└────────────────────────│────────────────────│───────────────────┘
                         │ REST /v1/*          │ WebSocket ws://
                         ▼                    ▼
┌─────────────────────────────────────────────────────────────────┐
│                    GLOBAL PLANE  (Hono · port 4000)             │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────────────┐    │
│  │ Auth Service │  │Acct. Service │  │ Invitation Service │    │
│  │              │  │              │  │                    │    │
│  │ POST register│  │ POST /accts  │  │ POST invite        │    │
│  │ POST login   │  │ GET  /accts  │  │ POST accept        │    │
│  │ POST refresh │  │ PATCH /accts │  │ GET  token info    │    │
│  └──────┬───────┘  └──────┬───────┘  └────────┬───────────┘    │
│         │                 │                    │                 │
│  ┌──────▼─────────────────▼────────────────────▼─────────────┐  │
│  │                Skills Service  +  JWT Middleware           │  │
│  │  GET/POST/PATCH /v1/skills     RS256 · 15-min access token │  │
│  └─────────────────────────────────────────────────────────┬─┘  │
│                                  Global Store (PostgreSQL)  │    │
│                  users · accounts · account_members         │    │
│                  invitations · refresh_tokens · skills      │    │
└──────────────────────────────────────────────────────┬──────────┘
                                                        │ Region routing
                                                        │ (X-Account-ID header)
                    ┌───────────────────────────────────┘
                    ▼
┌───────────────────────────────────────────────────────────────────┐
│     REGIONAL PLANE  (Express · one instance per region)           │
│     Regions: us-east-1 · eu-west-1 · ap-southeast-1              │
│              ap-northeast-1 · ap-southeast-2                      │
│                                                                   │
│  ┌────────────────┐  ┌─────────────────┐  ┌──────────────────┐  │
│  │  Job Service   │  │Candidate Service│  │ Pipeline Service │  │
│  │                │  │                 │  │                  │  │
│  │ POST   /jobs   │  │ POST /candidates│  │ GET  pipeline    │  │
│  │ GET    /jobs   │  │ GET  /candidates│  │ POST status      │  │
│  │ PATCH  /jobs   │  │ PATCH candidate │  │ PATCH status     │  │
│  │ DELETE /jobs   │  │ POST  skills    │  │ DELETE status    │  │
│  │                │  │ DELETE skills   │  │ POST  add cand.  │  │
│  └────────┬───────┘  └────────┬────────┘  │ PATCH move cand. │  │
│           │                   │            │ GET   history    │  │
│           └───────────────────┴──────┬─────┘                  │  │
│                                      │                         │  │
│                    ┌─────────────────▼──────────────────┐     │  │
│                    │  Regional DB (PostgreSQL)           │     │  │
│                    │  jobs · pipeline_statuses           │     │  │
│                    │  candidates · candidate_skills      │     │  │
│                    │  pipeline_entries                   │     │  │
│                    │  pipeline_transitions               │     │  │
│                    └────────────────────────────────────┘     │  │
│                                                                │  │
│  ┌─────────────────────────────────────────────────────────┐  │  │
│  │  Notification Service  →  WebSocket Hub (/v1/ws)        │  │  │
│  │  Pipeline commits event → fans out CANDIDATE_STATUS_    │  │  │
│  │  CHANGED to all subscribers of that job  (<1 second)    │  │  │
│  └─────────────────────────────────────────────────────────┘  │  │
└───────────────────────────────────────────────────────────────────┘

Cross-cutting: mandatory account_id filter on every DB query (TenantFilterMiddleware)
```

---

## Monorepo structure

```
.
├── apps/
│   └── web/                  # React front end (Vite, port 3000)
├── packages/
│   ├── shared/               # Shared types, error codes, tenant middleware
│   ├── global/               # Global Plane — auth, accounts, invitations, skills (Hono)
│   └── regional/             # Regional Plane — jobs, candidates, pipeline, WebSocket (Express)
└── package.json              # npm workspaces root
```

---

## What each layer does

### `packages/shared`
I put all TypeScript types (`User`, `Job`, `Candidate`, `PipelineEntry`, etc.), error codes, and the `TenantFilterMiddleware` that enforces `account_id` scoping here. Both backend packages and the frontend depend on this — it's the single source of truth for the data contract.

### `packages/global`
The identity and routing plane. I built this with Hono. It handles:
- Registration, login, RS256 JWT issuance (15-min access token + 30-day rotating refresh token)
- Account creation with region selection
- Team invitations (72-hour expiry, single-use tokens)
- Global skills catalog
- Lockout after 5 failed logins within 15 minutes

### `packages/regional`
The recruitment data plane. I built this with Express. It owns jobs, candidates, and the job pipeline. Every route validates the JWT and the `X-Account-ID` header before touching the database, and every DB query is automatically scoped to that account. The WebSocket hub pushes pipeline status changes to connected clients in under 1 second.

### `apps/web`
The React front end. I built the Kanban board so each pipeline stage is a column and each candidate is a draggable card. Key behaviors:
- Drag-and-drop applies an optimistic update immediately, submits the API call, and reverts the card if the call fails
- `useJobWebSocket` keeps the board live and reconnects automatically using exponential backoff (1s → 2s → 4s → … capped at 30s)
- Horizontally scrollable on viewports narrower than 1024px
- Virtual scrolling kicks in for columns with more than 50 candidates

---

## Supported regions

| Region ID | Location |
|---|---|
| `us-east-1` | US East (N. Virginia) |
| `eu-west-1` | Europe (Ireland) |
| `ap-southeast-1` | Asia Pacific (Singapore) |
| `ap-northeast-1` | Asia Pacific (Tokyo) |
| `ap-southeast-2` | Asia Pacific (Sydney) |

---

## Running locally

### Prerequisites

- Node.js ≥ 20
- PostgreSQL (one instance for the Global Store, one per region for the Regional Plane)

### Install dependencies

```bash
npm install
```

### Start the web app (front end only)

```bash
cd apps/web
npm run dev
# → http://localhost:3000
```

The Vite dev server proxies all `/v1/*` requests to `http://localhost:4000` (Global Plane).

### Build all packages

```bash
npm run build
```

### Run all tests

```bash
npm run test
```

---

## Environment variables

### Global Plane (`packages/global`)

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string for the Global Store |
| `JWT_PRIVATE_KEY` | RS256 private key (PEM) for signing access tokens |
| `JWT_PUBLIC_KEY` | RS256 public key (PEM) for verifying tokens |
| `REDIS_URL` | Redis connection string for login attempt tracking |

### Regional Plane (`packages/regional`)

| Variable | Description |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string for this region's store |
| `JWT_PUBLIC_KEY` | RS256 public key (PEM) — same key as the Global Plane |
| `GLOBAL_API_URL` | URL of the Global Plane for membership lookups |

---

## API overview

All endpoints are versioned under `/v1/`.

### Global Plane

| Method | Path | Description |
|---|---|---|
| `POST` | `/v1/auth/register` | Register a new user |
| `POST` | `/v1/auth/login` | Login and receive JWT + refresh token |
| `POST` | `/v1/auth/refresh` | Rotate refresh token |
| `POST` | `/v1/accounts` | Create an account in a region |
| `GET` | `/v1/accounts` | List accounts for the authenticated user |
| `PATCH` | `/v1/accounts/:id` | Update account name |
| `POST` | `/v1/accounts/:id/invitations` | Invite a user to an account |
| `GET` | `/v1/invitations/:token` | Get invitation details |
| `POST` | `/v1/invitations/:token/accept` | Accept an invitation |
| `GET` | `/v1/skills` | List active skills |
| `POST` | `/v1/skills` | Create a skill (administrator only) |
| `PATCH` | `/v1/skills/:id` | Rename or deactivate a skill (administrator only) |

### Regional Plane

| Method | Path | Description |
|---|---|---|
| `POST` | `/v1/jobs` | Create a job opening |
| `GET` | `/v1/jobs` | List job openings (paginated) |
| `GET` | `/v1/jobs/:id` | Get a job opening |
| `PATCH` | `/v1/jobs/:id` | Update or publish a job opening |
| `DELETE` | `/v1/jobs/:id` | Archive a job opening |
| `GET` | `/v1/jobs/:id/pipeline` | Get pipeline stages |
| `POST` | `/v1/jobs/:id/pipeline/statuses` | Add a pipeline stage |
| `PATCH` | `/v1/jobs/:id/pipeline/statuses/:sid` | Rename or reorder a stage |
| `DELETE` | `/v1/jobs/:id/pipeline/statuses/:sid` | Remove a stage (with candidate reassignment) |
| `POST` | `/v1/jobs/:id/candidates` | Add a candidate to a job |
| `PATCH` | `/v1/jobs/:id/candidates/:cid/status` | Move a candidate to a different stage |
| `GET` | `/v1/jobs/:id/candidates/:cid/history` | Get full stage transition history |
| `POST` | `/v1/candidates` | Create a candidate |
| `GET` | `/v1/candidates` | List candidates (paginated) |
| `GET` | `/v1/candidates/:id` | Get a candidate |
| `PATCH` | `/v1/candidates/:id` | Update a candidate |
| `POST` | `/v1/candidates/:id/skills` | Attach a skill to a candidate |
| `DELETE` | `/v1/candidates/:id/skills/:sid` | Remove a skill from a candidate |

All error responses follow the structure:

```json
{
  "error_code": "MACHINE_READABLE_CODE",
  "message": "Human-readable description."
}
```

---

## Why I used a monorepo for the MVP

**Shared types were the main reason.** The `packages/shared` package is imported by `global`, `regional`, and `web`. In a monorepo, TypeScript resolves the path alias at build time — no publishing, no versioning, no `npm install` across repos. When I change `PipelineEntry`, the compiler immediately tells me every caller that breaks. In separate repos I'd have to publish a new version of shared, bump it in three places, and hope nothing drifts.

**Single test run, single build command.** `npm run test` from the root runs all packages in one shot. When I was iterating fast on the MVP, I didn't want to context-switch between five terminal tabs.

**Atomic commits.** When a backend API change needed a front-end update, both landed in the same commit. There was no risk of the web app being ahead of or behind the API contract.

**Simplified local dev.** npm workspaces handles the symlinks between packages. `@ats/shared` just works as an import without a local registry or `npm link` gymnastics.

The tradeoff is that the monorepo blurs deployment boundaries — `global` and `regional` are separate HTTP servers but they live in the same repo and share a build pipeline. That's fine for an MVP because I'm not yet at the scale where independent deployment cadence matters.

---

## How I'd migrate this to a microservice architecture

The code is already shaped correctly — `global` and `regional` are separate processes with their own databases. The changes are mostly operational and organizational, not architectural rewrites.

### 1. Publish `packages/shared` as a versioned package

Right now it's a local workspace dependency. For true microservices it becomes a versioned npm package (private registry or GitHub Packages).

```
@ats/shared@1.0.0  →  published to your registry
```

Each service pins an exact version. The discipline cost: I'd need to version and publish shared types on every change, and coordinate upgrades across services. Schema evolution becomes an explicit contract, which is the right forcing function.

### 2. Give each service its own CI/CD pipeline

Two options I'd consider:

**Polyrepo** — each service gets its own git repo, Dockerfile, CI pipeline, and deploy pipeline. Full independence. Cost: harder to do cross-cutting changes, shared type updates require PRs in multiple repos.

**Monorepo with path-based CI** — keep one repo but configure CI so that a change in `packages/global` only triggers the global service pipeline, not regional or web. Tools like Nx, Turborepo, or GitHub Actions path filters handle this. This is the more pragmatic path — independent deployments without the coordination overhead of polyrepo.

### 3. Replace the in-process event bus with a real message broker

Currently `Pipeline Service → Notification Service` is a direct in-process function call inside the regional package (`packages/regional/src/events/event-bus.ts`). For microservices that's a hard coupling.

I'd replace it with a publish to a message broker:

```
Pipeline Service  →  publishes CANDIDATE_STATUS_CHANGED to Kafka / SQS / NATS
Notification Service  →  subscribes, fans out to WebSocket Hub
```

This decouples the two services — Notification Service can be scaled, restarted, or replaced independently. It also gives an audit trail of all status transitions as an event log.

### 4. Extract the WebSocket Hub into a dedicated service

Right now `websocket-hub.ts` is attached to the same Express server as the Regional API. At scale, WebSocket connections are stateful and resource-intensive — I'd want to scale them independently from the REST API.

The hub becomes its own deployable: a stateless pub/sub fan-out process (or a managed service like Ably or Pusher) that subscribes to the message broker and maintains client connections.

### 5. Put a proper API gateway in front

Currently the Vite proxy in dev hits `localhost:4000`. In production I'd need something that:

- Terminates TLS
- Routes `/v1/auth/*` and `/v1/accounts/*` to the Global Plane
- Routes `/v1/jobs/*` and `/v1/candidates/*` to the correct Regional Plane based on the `X-Account-ID` header
- Handles rate limiting at the edge

AWS API Gateway, Kong, or nginx with Lua are all reasonable choices depending on the cloud.

### 6. Decouple database migrations from service startup

Right now migrations are co-located in each package. For microservices, running migrations at startup is risky — two instances race on deploy. I'd move migrations to a dedicated step in the CI/CD pipeline that runs before the new service version goes live.

### Summary

| Concern | MVP (monorepo) | Microservices |
|---|---|---|
| Shared types | Local workspace symlink | Published versioned package |
| Event bus | In-process function call | Kafka / SQS / NATS |
| WebSocket hub | Attached to Regional API server | Separate scalable service |
| CI/CD | One pipeline for all | Per-service pipelines (path-filtered or polyrepo) |
| API routing | Vite proxy (dev) / single gateway | Dedicated API gateway with region routing logic |
| DB migrations | Co-located, run at startup | Separate pipeline step, run before deploy |
| Type safety across services | Compile-time (same build) | Contract testing (Pact or similar) |

Because I drew the domain boundaries correctly from the start — Global Plane vs Regional Plane, separate databases, no cross-tenant queries — the actual service extraction would be mostly plumbing work. The business logic doesn't change.
