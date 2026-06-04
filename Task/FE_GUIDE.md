# Frontend Guide — Collaborative Work Management

Use this document when explaining the frontend to seniors, managers, or in a technical review.

---

## What the UI does

Users sign in, create/open projects, manage tasks in a **server-driven data table**, see **live updates** when teammates change tasks, and view **analytics** and **activity** for a project.

---

## Tech stack (from assignment)

| Concern | Library |
|---------|---------|
| UI | React 18 (hooks only) + TypeScript |
| Server state | TanStack Query |
| Tables | TanStack Table |
| Client UI state | Zustand |
| Real-time | socket.io-client |
| Routing | react-router-dom |
| Build | Vite |

**TanStack Query (“Transact” clarification):** The assignment names **TanStack Query** for server state (fetching, caching, mutations). This is separate from PostgreSQL transactions on the backend.

---

## Folder map (beginner-friendly)

```
Frontend/
├── src/
│   ├── main.tsx           # React root + QueryClientProvider
│   ├── App.tsx            # Routes + auth guard + socket lifecycle
│   ├── types/
│   │   └── api.ts         # Shared API / domain types
│   ├── api/
│   │   └── client.ts      # fetch wrapper, auth headers, device ID
│   ├── stores/            # Zustand (UI only + socket + optimistic helpers)
│   │   ├── authStore.ts
│   │   ├── uiStore.ts
│   │   ├── socketStore.ts
│   │   └── optimisticStore.ts
│   ├── hooks/
│   │   ├── useTasks.ts    # TanStack Query + optimistic mutations
│   │   └── useSocketSync.ts
│   ├── components/        # TaskTable, modals, notifications, analytics
│   ├── pages/             # Login, Dashboard, Project
│   └── styles/global.css
├── tsconfig.json          # TypeScript project references
├── vite.config.ts         # Dev proxy to API :4000
└── .env.example
```

**Rule of thumb:** TanStack Query = data from API; Zustand = modals, theme, filters, socket connection state.

---

## Requirement → implementation map

### State management split

| State type | Tool | Example |
|------------|------|---------|
| API data (projects, tasks) | TanStack Query | `useQuery(['projects'])` |
| Table filters, theme, modals | Zustand `uiStore` | `tableFilters`, `taskModalOpen` |
| Socket connection | Zustand `socketStore` | `connected`, `joinProject` |
| Optimistic rollback helpers | Zustand `optimisticStore` | pending task patches |

### TanStack Query features used

- **Query caching** — `staleTime: 30s` in `main.tsx`
- **Background refetch** — `refetchOnWindowFocus`, socket invalidation in `useSocketSync`
- **Mutations with optimistic UI** — `useUpdateTask` in `hooks/useTasks.ts`
- **Placeholder data** — keeps previous page while refetching (`placeholderData`)

### TanStack Table features used

- **Server-side pagination** — `manualPagination`, page state in `TaskTable.tsx`
- **Sorting** — `sortBy` / `sortDir` sent to API
- **Column filtering / global search** — filters in `uiStore`, query params to API

### Zustand (strict usage per PDF)

- Modals: `openTaskModal` / `closeTaskModal`
- Filters: `tableFilters`
- Theme: `theme` + `data-theme` on `<html>`
- Socket: `socketStore`
- Optimistic helpers: `optimisticStore`

### Real-time collaboration

1. On login, `App.tsx` connects socket with JWT.
2. On project page, `useSocketSync` joins `project:{id}` room.
3. Events `task:updated`, `comment:created` invalidate TanStack Query keys → UI refreshes.
4. Status dropdown uses **optimistic update**; on 409 conflict, rolls back previous row.

### Authentication UX

- Device ID in `localStorage` (sent as `X-Device-Id`)
- Tokens in `localStorage` (demo; production might use httpOnly cookies)
- Suspicious login alert on dashboard after login
- “Force logout all devices” on dashboard

---

## Data flow diagram

```mermaid
sequenceDiagram
  participant UI as React UI
  participant TQ as TanStack Query
  participant API as Express API
  participant WS as Socket.IO

  UI->>TQ: useQuery / useMutation
  TQ->>API: REST + JWT
  API-->>TQ: JSON
  TQ-->>UI: render table/cards
  WS-->>UI: task:updated
  UI->>TQ: invalidateQueries
  TQ->>API: background refetch
```

---

## How to run

```bash
cd Frontend
npm install
npm run dev
```

Open http://localhost:5173 — Vite proxies `/api` and `/socket.io` to port 4000.

Production build: `npm run build` (TypeScript check + Vite) → `dist/`

Optional `.env`:

```
VITE_API_URL=http://localhost:4000
```

---

## Talking points for managers

1. **Separation of concerns:** Server data (Query) vs UI preferences (Zustand) keeps bugs easier to trace.
2. **Resilience:** Optimistic updates feel instant; version conflicts show an error and restore the old row.
3. **Scalable table:** All heavy filtering/pagination runs on the server—UI only renders one page.
4. **Live collaboration:** Sockets trigger cache invalidation instead of duplicating full state in the client.

---

## Assumptions

- No dedicated mobile layout (desktop-first demo).
- Auth tokens in localStorage for simplicity.
- File upload uses `fetch` + `FormData` in task modal (no separate upload library).

---

## Manager-friendly one-liner

> “The React app uses TanStack Query as the single source of truth for API data, Zustand only for UI and connection state, and Socket.IO to keep everyone’s task board in sync without manual refresh.”
