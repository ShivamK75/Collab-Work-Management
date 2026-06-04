# Task Documentation

Assignment spec: `../Advanced Full-Stack Demo Task.pdf`

| Guide                        | Audience                                                        |
| ---------------------------- | --------------------------------------------------------------- |
| [FE_GUIDE.md](./FE_GUIDE.md) | Frontend architecture, TanStack Query/Table, Zustand, Socket.IO |
| [BE_GUIDE.md](./BE_GUIDE.md) | Backend architecture, Redis, PostgreSQL, Express, cron jobs     |

Quick run (both services):

1. PostgreSQL + Redis running locally
2. `Backend`: copy `.env.example` → `.env`, `npm run db:push` (or `npm run db:reset`), `npm run dev`
3. `Frontend`: `npm run dev` → http://localhost:5173
