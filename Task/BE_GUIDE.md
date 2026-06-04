# Backend Guide — Collaborative Work Management

Use this document when explaining the backend to seniors, managers, or in a technical review.

---

## What problem this backend solves

The API powers a **real-time collaborative work management** platform: multiple users edit tasks on shared projects, see live updates, and rely on consistent rules (dependencies, priorities, sessions).

---

## Tech stack (from assignment)

| Layer            | Technology               |
| ---------------- | ------------------------ |
| Runtime          | Node.js 18+ + TypeScript |
| HTTP             | Express                  |
| Real-time        | Socket.IO                |
| Cache / sessions | Redis                    |
| Database         | PostgreSQL (Prisma ORM)  |
| Auth             | JWT (access + refresh)   |

**Note on “Transact”:** The PDF does not use AWS QLDB. In this project, **data integrity “transactions”** mean Prisma `$transaction` (see `src/config/db.ts` → `withTransaction`) and **optimistic versioning** on task updates. If you meant **TanStack Query**, that lives on the frontend (server state), not the backend.

---

## Folder map (beginner-friendly)

```
Backend/
├── src/
│   ├── server.ts          # App entry: Express + Socket.IO + routes
│   ├── types/             # Express augmentation, HTTP errors
│   ├── config/            # env, Prisma client, connection settings
│   ├── redis/
│   │   └── client.ts      # Redis connection + key naming + TTL constants
│   ├── middleware/        # JWT auth, errors, validation
│   ├── routes/            # HTTP endpoints (thin — delegate to services)
│   ├── services/          # Business logic (auth, tasks, cache, notifications…)
│   ├── events/            # Internal event bus (event-driven activity)
│   ├── listeners/         # Subscribe to events (side effects)
│   ├── socket/            # Socket.IO auth + project rooms
│   ├── jobs/              # Cron: analytics, overdue escalation, session cleanup
│   └── db/
│       ├── schema.sql     # Tables, FKs, partial/composite indexes
│       └── migrate.ts     # Apply schema
├── tsconfig.json
├── dist/                  # Compiled output (`npm run build`)
├── tests/                 # Unit tests (dependency engine rules)
├── uploads/               # Local file storage (created at runtime)
└── .env.example
```

**Rule of thumb:** `routes` = “what URL”, `services` = “what rules”, `redis` / `config` = “infrastructure”.

---

## Requirement → implementation map

### 1. Advanced authentication

| Requirement                     | Where                                                       |
| ------------------------------- | ----------------------------------------------------------- |
| JWT access + refresh            | `services/authService.ts`                                   |
| Redis session per device        | `redis/client.ts` keys `collab:session:{userId}:{deviceId}` |
| Multi-device sessions           | `userSessions` Redis set + `refresh_tokens` table           |
| Forced logout all               | `POST /api/auth/force-logout-all`                           |
| Token blacklist                 | `collab:blacklist:{jti}` with TTL                           |
| Suspicious login (IP/UA change) | `checkSuspiciousLogin` in authService                       |
| Session cleanup cron            | `jobs/cron.ts` (expired refresh tokens)                     |

### 2. Smart task engine

| Requirement                             | Where                                                     |
| --------------------------------------- | --------------------------------------------------------- |
| Dependencies + cycle detection          | `services/taskEngine.ts` → `detectCycle`, `addDependency` |
| Auto-block when deps incomplete         | `recomputeBlockedState`                                   |
| Parent auto-complete when subtasks done | `checkParentAutoComplete`                                 |
| Status transition rules                 | `canTransition` + `updateTaskWithVersion`                 |
| Overdue priority escalation             | `escalateOverduePriorities` + cron every 15 min           |
| Optimistic locking                      | `version` column + 409 on mismatch                        |

### 3. Real-time (Socket.IO)

| Requirement                    | Where                                                        |
| ------------------------------ | ------------------------------------------------------------ |
| JWT on socket handshake        | `socket/index.ts`                                            |
| Project rooms                  | `project:join` / `project:leave`                             |
| Broadcast task/comment/project | `routes/tasks.ts`, `comments.ts`, `projects.ts` via `req.io` |

### 4. Redis caching

| Requirement                       | Where                                              |
| --------------------------------- | -------------------------------------------------- |
| Project list cache                | `cacheService` + `routes/projects.ts`              |
| Task list cache (per filter hash) | `routes/tasks.ts`                                  |
| Stale-while-revalidate            | `getOrLoad` returns stale, refreshes in background |
| Cache stampede lock               | `collab:lock:{key}` with NX                        |
| Invalidation on mutation          | `invalidateProjectCaches`                          |

### 5. Server-side table API

| Requirement                      | Where                                     |
| -------------------------------- | ----------------------------------------- |
| Pagination, sort, filter, search | `buildTaskListQuery` in `routes/tasks.ts` |
| Indexes                          | `db/schema.sql` (composite, partial)      |

### 6. Activity log (event-driven)

| Requirement             | Where                         |
| ----------------------- | ----------------------------- |
| Event bus               | `events/eventBus.ts`          |
| Batched inserts + diffs | `services/activityService.ts` |
| Read API                | `routes/activity.ts`          |

### 7. Notifications

| Requirement            | Where                                |
| ---------------------- | ------------------------------------ |
| PostgreSQL persistence | `notifications` table                |
| Redis queue list       | `collab:notif:queue:{userId}`        |
| Deduplication          | unique partial index on `dedupe_key` |
| Real-time push         | Socket `notification:new`            |
| Mark read sync         | `markRead` + socket event            |

### 8. Analytics

| Requirement      | Where                          |
| ---------------- | ------------------------------ |
| Aggregations     | `services/analyticsService.ts` |
| Redis precompute | `keys.analytics`               |
| Hourly cron      | `jobs/cron.ts`                 |

### 9. File uploads

| Requirement     | Where                         |
| --------------- | ----------------------------- |
| Multer upload   | `routes/files.ts`             |
| Metadata in DB  | `attachments` table           |
| Secure download | auth middleware + read stream |

---

## Redis key design (talking point for review)

Prefix: `collab:` — groups all keys.

- `collab:session:{userId}:{deviceId}` — active session payload (TTL 7 days)
- `collab:blacklist:{jti}` — revoked access token IDs
- `collab:cache:projects:{userId}` — cached project list
- `collab:cache:tasks:{projectId}:{queryHash}` — cached task table page
- `collab:lock:{cacheKey}` — short lock to prevent stampede
- `collab:analytics:{projectId}:summary` — precomputed metrics

**Best practices used:** consistent naming, TTL on cache/session keys, connection pooling via node-redis, selective invalidation (not `FLUSHALL`).

---

## PostgreSQL transactions (integrity)

- **Task update:** `withTransaction` + `FOR UPDATE` prevents lost updates; version column gives optimistic conflict (409).
- **Migrations:** run once with `npm run db:migrate`.

---

## How to run

```bash
cd Backend
cp .env.example .env
# Start PostgreSQL + Redis
npm install
npm run db:push        # or npm run db:reset to clear and re-apply schema
npm run dev          # tsx watch on src/server.ts
```

Production: `npm run build` then `npm start` (runs `dist/src/server.js`).

Health check: `GET http://localhost:4000/health`

Tests: `npm test` (tsx + node:test on `tests/**/*.test.ts`)

---

## Assumptions & limits (be transparent in review)

- File storage is **local disk** (`uploads/`), not S3 signed URLs (bonus in PDF).
- Integration tests against a live DB are minimal; unit tests cover task transition rules.
- Load testing is not included (PDF bonus).
- Project membership is simplified (owner auto-added; no invite flow).

---

## Manager-friendly one-liner

> “We built an Express API with PostgreSQL as the source of truth, Redis for sessions and caching, and Socket.IO for live collaboration—with explicit rules for task dependencies, version conflicts, and audit logging.”
