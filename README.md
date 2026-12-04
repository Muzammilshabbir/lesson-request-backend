# Lesson Request API

A TypeScript + Express service for creating learner lesson requests, accepting them once, and viewing them as an admin. SQLite persists requests, assignments, and pending push notifications across restarts.

## Run

Requires Node.js 20 or newer.

```sh
npm install
Copy-Item .env.example .env
npm run dev
```

The default database is `./data/lessons.sqlite`; set `DATABASE_PATH` to move it. `npm run build` compiles to `dist/`; `npm start` runs the compiled service.

## API

Creating requests and accepting them do not require a role header. Include `x-learner-id` when creating a request and `x-instructor-id` when accepting one. The admin endpoint uses `x-role` to deny instructor access.

- `POST /api/lesson-requests` — `x-learner-id: learner-1`; JSON `{ "postcode": "TW3 2DP", "transmission": "automatic", "hours": 2 }`. Returns `201` with `requestId` and `status: "open"`.
- `POST /api/lesson-requests/:requestId/accept` — `x-instructor-id: instructor-1`. First claim returns `201`; a retry by the same instructor returns the existing assignment with `200`; another instructor gets `409`.
- `GET /api/admin/lesson-requests/:requestId` — `x-role: admin`. Returns status, accepted instructor, and acceptance time. Other roles receive `403`.
- `GET /health` — basic health check.

An acceptance and its assignment, request status update, and one pending learner push notification are committed in a single SQLite `BEGIN IMMEDIATE` transaction. The notification is stored in `push_notifications` with status `pending`; delivery is left to a worker.




