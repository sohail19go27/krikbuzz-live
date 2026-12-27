# Krikbuzz Live

Live cricket scores, ball-by-ball updates, predictions, fan chat, and match-grounded AI in a mobile-first app.

## Overview & features

- **M1 — Auth & roles:** Email/password signup and login with JWTs; fan and admin roles.
- **M2 — Live feed:** Cricket scorecard math and an always-live demo simulator that creates a ball every three seconds.
- **M3 — Realtime replay:** WebSocket fan-out with gapless ball replay after reconnect.
- **M4 — Predictions:** Over-run predictions, scoring, and a live leaderboard.
- **M5 — Fan chat:** Chat history, a five-messages-per-10-seconds limit, and local plus Gemini moderation.
- **M6 — AI:** Non-blocking ball commentary and “Ask the Match,” grounded in a deterministic scorecard snapshot.
- **M7 — Mobile-first UI:** Responsive Next.js match centre with live score, feed, predictions, chat, and Ask AI.

The seed creates the `demo` India–Australia match and a development admin account (`admin@krikbuzz.live` / `Admin123!`). Change or disable the demo credentials before exposing a deployment.

## Architecture

- **`/client`** — Next.js App Router, React, and Tailwind CSS.
- **`/server`** — TypeScript, Express REST API, native `ws` WebSocket server, and Mongoose models.
- **MongoDB / Atlas** — Persists users, matches, balls, predictions, and chat messages. Local development can use MongoDB Community or Atlas.
- **Demo simulator** — Generates deliveries for the `demo` match and notifies live-feed listeners.
- **Gemini AI** — `gemini-2.5-flash` provides chat moderation, ball commentary, and match answers when `GEMINI_API_KEY` is configured. Commentary and chat moderation have local fallbacks; Ask AI requires the key.

## API & WebSocket contract

All API paths are relative to the server origin. Protected routes require `Authorization: Bearer <token>`.

| Method | Path | Auth | Response / purpose |
| --- | --- | --- | --- |
| `GET` | `/api/health` | — | `200 { "status": "ok" }` |
| `POST` | `/api/auth/signup` | — | `201 { token, user }`; creates a fan. Duplicate email: `409`. |
| `POST` | `/api/auth/login` | — | `200 { token, user }`; invalid credentials: `401`. |
| `GET` | `/api/matches` | — | `200 { matches }`, including each match’s current scorecard. |
| `GET` | `/api/matches/:id/balls?since=` | — | `200 { balls }`, ordered by `seq` ascending and filtered to `seq > since`. |
| `GET` | `/api/matches/:id/chat` | — | `200 { messages }`, latest 50 in display order. |
| `POST` | `/api/matches/:id/chat` | Fan/admin | `201 { message }`; moderation block: `422`; rate limit: `429`. |
| `POST` | `/api/matches/:id/predictions` | Fan/admin | `201 { prediction }`; duplicate: `409`; started/closed over: `400`. |
| `GET` | `/api/matches/:id/leaderboard` | — | `200 { leaderboard }`. |
| `POST` | `/api/matches/:id/ask` | Fan/admin | `200 { answer }`; answers use current match data only. |
| `POST` | `/api/matches/:id/simulate` | Admin | `201 { ball }`; manually simulates a delivery. |
| WebSocket | `/ws?matchId=demo&since=0` | — | Replays missed balls, then streams live events. `matchId` defaults to `demo`; `since` defaults to `0`. |

WebSocket event types include `ball` (with integer `seq`), `commentary`, `chat`, and `leaderboard`.

## Local setup

Requirements: Node.js 22 or later, npm, and a reachable MongoDB instance.

1. Install dependencies from the repository root:

   ```sh
   npm install
   ```

2. Create `/server/.env`:

   ```dotenv
   MONGODB_URI=mongodb://127.0.0.1:27017/krikbuzz_live
   JWT_SECRET=replace-with-a-long-random-secret
   GEMINI_API_KEY=
   PORT=4000
   FRONTEND_URL=http://localhost:3000
   ```

   `GEMINI_API_KEY` is optional for local moderation and commentary fallbacks, but required for Ask AI and Gemini-generated responses.

3. Create `/client/.env.local`:

   ```dotenv
   NEXT_PUBLIC_API_URL=http://localhost:4000
   NEXT_PUBLIC_WS_URL=ws://localhost:4000
   ```

   These values are server origins without a trailing slash; the client adds the API paths and `/ws`.

4. Run the app in two terminals from the repository root:

   ```sh
   npm run dev:server
   npm run dev:client
   ```

   The server connects to MongoDB, seeds the demo admin and match, then starts the simulator. The app is available at `http://localhost:3000`.

Useful commands:

```sh
npm run build
npm run seed
```

Run unit and contract tests from `/server` (contract tests use an isolated temporary database, dropped in `afterAll`; set `TEST_MONGODB_URI` to override the default MongoDB connection):

```sh
cd server
npm test
```

Run the 50-client WebSocket latency and reconnect replay test against a running server:

```sh
cd server
TARGET_URL=http://localhost:4000 npm run load-test
```

The load test logs in with the seeded admin by default. Override credentials with `ADMIN_EMAIL` and `ADMIN_PASSWORD`. In PowerShell:

```powershell
$env:TARGET_URL = "http://localhost:4000"
npm run load-test
```

## Deployment

### Server on Render or Railway

1. Create a MongoDB Atlas cluster and a dedicated database named `krikbuzz_live`. Create a least-privilege database user and allow the hosting provider to reach the cluster.
2. Deploy the repository as a Node service from the repository root so npm workspaces and the root lockfile are available.
3. Configure the build and start commands:

   ```sh
   npm install
   npm run build --workspace server
   npm run start --workspace server
   ```

4. Set server environment variables in the host dashboard:
   - `MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>/<database>?retryWrites=true&w=majority` — use `krikbuzz_live` as `<database>`.
   - `JWT_SECRET` — a long, randomly generated secret.
   - `GEMINI_API_KEY` — your Gemini API key.
   - `PORT` — use the port supplied by the platform, or `4000` where required.
   - `FRONTEND_URL` — the exact deployed Vercel origin, such as `https://krikbuzz-live.vercel.app`.
5. Confirm the host supports WebSocket upgrades on the same server origin. The server seeds the demo match/admin at startup and begins its simulator after MongoDB connects.

### Client on Vercel

1. Import the repository and configure the project for the `/client` Next.js workspace.
2. Set these environment variables for each Vercel environment:

   ```dotenv
   NEXT_PUBLIC_API_URL=https://<your-server-host>
   NEXT_PUBLIC_WS_URL=wss://<your-server-host>
   ```

   Use the server’s HTTPS origin for the API and `wss://` for WebSockets. Do not add `/api` or `/ws` or a trailing slash.
3. Deploy the client, then set the server’s `FRONTEND_URL` to the resulting Vercel origin and redeploy/restart the server.
4. Verify the health endpoint, live connection badge, ball feed, and authenticated actions on the deployed app.

## Engineering decisions — walkthrough notes

- **Gapless reconnect replay:** A new socket joins its match room with `replaying: true`, queries MongoDB for balls with `seq > since`, and buffers live arrivals in `liveBuffer` while replay runs. It sends replay results in sequence, drains buffered results only when their `seq` exceeds `lastSentSeq`, then switches to live delivery. The client also deduplicates balls by sequence.
- **Grounded AI answers:** `computeScorecard` produces a deterministic current-cycle stats snapshot. Ask AI sends that JSON with the question at low temperature and an explicit system instruction to use only supplied data and refuse questions requiring unavailable facts.
- **Scaling past 100,000 fans:** The first limits are per-process WebSocket memory/event-loop fan-out and many clients issuing simultaneous MongoDB replay queries during reconnects. Run multiple WebSocket nodes with Redis Pub/Sub for cross-node fan-out, and keep replayable balls in Redis Sorted Sets keyed by match and `seq` so reconnect replay avoids a thundering herd of database reads. MongoDB remains the durable source of record.
