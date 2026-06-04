# Collaborative Work Management — Backend

Node.js + Express + Socket.IO + Redis + PostgreSQL.

## Quick start

1. Copy `.env.example` to `.env` and adjust connection strings.
2. Start PostgreSQL and Redis locally.
3. Create database: `createdb collab_work` (or use your tool).
4. Apply schema: `npm run db:push` (or `npm run db:migrate` for migration history)
5. Reset database (clear all data): `npm run db:reset`
6. Install & run: `npm install && npm run dev`

API base: `http://localhost:4000`

See `../Task/BE_GUIDE.md` for architecture and manager talking points.

### Notifications

- Unread dedupe: partial unique index on `(user_id, dedupe_key)` where `is_read = false` (see `prisma/migrations/20250603120000_notification_dedupe_index`).
- Cross-device read sync: Redis channel `collab:notif:read:{userId}` → Socket.IO `notification:read` in `user:{userId}` room.
- Optional async delivery: workers can `BRPOP` `collab:notif:queue:{userId}` (pushed on enqueue); in-app delivery uses Socket.IO directly.
