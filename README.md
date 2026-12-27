# Krikbuzz Live — Real-Time AI Cricket Match Centre

A mobile-first, real-time cricket match centre engineered for sub-second ball fan-out, zero-gap WebSocket reconnect replay, live over predictions, moderated fan chat, and strictly grounded AI commentary & Q&A.

---

## Feature Status Matrix

| Category | ID | Requirement | Status | Implementation Highlights |
|---|---|---|---|---|
| **Mandatory** | M1 | Auth & Roles (`fan` / `admin`) | ✅ Implemented | `bcryptjs` password hashing, JWT Bearer tokens, server-forced `fan` role on signup, `401`/`403` enforcement on `/simulate` |
| **Mandatory** | M2 | Live Feed & Accurate Scorecard | ✅ Implemented | Monotonic `seq` per delivery; legal-only overs (`wide`/`no_ball` add runs, not balls; `bye`/`leg_bye` advance overs without bowler ER) |
| **Mandatory** | M3 | Realtime Fan-Out & Reconnect Replay | ✅ Implemented | Native `ws` `/ws?matchId=demo&since=<seq>` with race-free live buffer + DB replay; verified across 50 concurrent clients (`<50ms` fanout) |
| **Mandatory** | M4 | Predictions & Leaderboard | ✅ Implemented | Over-start lock (`started_over`), DB `UNIQUE(match_id, cycle_number, user_id, innings, over_number)`, `+10`/`+3`/`0` auto-scoring |
| **Mandatory** | M5 | Fan Chat, Rate Limit & AI Moderation | ✅ Implemented | Realtime WS chat, 5 msgs / 10s sliding window (`429`), hybrid rule + LLM moderation returning HTTP `422` |
| **Mandatory** | M6 | Grounded AI Commentary & Ask the Match | ✅ Implemented | Non-blocking async 1-line ball commentary; SQL-verified `MATCH_DATA` JSON Q&A with out-of-scope refusal |
| **Mandatory** | M7 | Product Quality & Accessibility | ✅ Implemented | Mobile-first responsive tabs, loading skeletons, offline banner, ARIA live regions, keyboard navigation |
| **Good-to-Have** | G1 | 2-Instance WS Scaling via Redis | ✅ Implemented | `PubSubAdapter` (`ioredis` pub/sub + distributed simulator leader lock) with local in-memory fallback |
| **Good-to-Have** | G2 | AI Innings Summary (3 Highlights) | ✅ Implemented | Automatic 3-highlight innings summary persisted and broadcast when each innings concludes |
| **Bonus** | B1 | PWA Offline Scorecard | ✅ Implemented | Service Worker (`sw.js`) + `manifest.webmanifest` + cached scorecard & `lastSeq` catchup on reconnect |
| **Bonus** | B2 | Push Notifications for Wickets | ✅ Implemented | Web Push (`web-push` VAPID) + Service Worker wicket alerts toggle in header |
| **Bonus** | B3 | Voice "Ask the Match" | ✅ Implemented | Web Speech API microphone input + optional SpeechSynthesis voice read-back |

---

## Quick Local Setup

### Prerequisites
- Node.js `>= 20` (tested on Node `v22.21.0`)
- Optional for production/scaling: PostgreSQL (`DATABASE_URL`), Redis (`REDIS_URL`), and an LLM API key (`GROQ_API_KEY`, `GEMINI_API_KEY`, or `OPENROUTER_API_KEY`).
  - **Zero-config local mode:** If `DATABASE_URL` and `REDIS_URL` are omitted, the server runs an embedded **PGlite** PostgreSQL-compatible database and in-memory Pub/Sub automatically!

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
See `.env.example` for all supported variables (`PORT`, `JWT_SECRET`, `DATABASE_URL`, `REDIS_URL`, `GROQ_API_KEY`, `GEMINI_API_KEY`, `SIMULATOR_INTERVAL_MS`, `VAPID_*`).

### 3. Run in Development
```bash
npm run dev
```
- Frontend (Vite): `http://localhost:5173` (proxies `/api` and `/ws` to `:3001`)
- Backend + WS: `http://localhost:3001`

### 4. Production Build & Single-Origin Start
```bash
npm run build
npm start
```
The Express + `ws` server serves the built React PWA (`client/dist`), all `/api/*` endpoints, and `/ws` on a single port (`3001` or `PORT`).

---

## Demo Test Logins

Seeded automatically on startup (`server/src/db/seed.ts`):

| Role | Email | Password | Capabilities |
|---|---|---|---|
| **Fan** | `fan@krikbuzz.live` | `FanPass123!` | Predict overs, chat, Ask the Match, view live scorecard |
| **Admin** | `admin@krikbuzz.live` | `AdminPass123!` | All fan actions + `POST /api/matches/:id/simulate` & Admin Match Director panel |

*(You can also register fresh `fan` accounts via `POST /api/auth/signup` or the Sign Up modal.)*

---

## Verification & Tests

```bash
# Unit tests (cricket math, extras, scoring, moderation, grounding)
# + API & WebSocket contract integration tests
npm test

# 50 concurrent WebSocket clients latency (<1s SLA) + 10-client reconnect replay stress test
npm run test:load

# G1: 2-instance Redis Pub/Sub cross-instance fanout + leader-lock verification (requires REDIS_URL)
npm --workspace=server run test:g1

# Test the 50-client stress suite against any live deployed URL:
npx tsx server/tests/load/ws-50-clients.ts --url=https://krikbuzz-live-ravendra.onrender.com
```

### Verified Production Metrics (`https://krikbuzz-live-ravendra.onrender.com/`)
- **Live Stack:** Render (Node 22 single-origin HTTP + WS) + Neon PostgreSQL + Upstash Redis (`pubsub: "redis"`) + Dual LLM (`groq` + `gemini` auto-discovery).
- **Unit + Contract Suite (`npm test`):** `14/14` passing (`/api/health`, RBAC `/simulate`, `/ws` sequence replay, prediction locking & scoring, chat `422` moderation & `429` rate limit, grounded `/ask` & out-of-scope refusal).
- **G1 Multi-Instance Test (`test:g1`):** Verified cross-instance ball fan-out and distributed simulator leader lock across 2 server instances over live Redis Pub/Sub.
- **50-Client Live Load Test:** Verified 50 concurrent WebSocket clients receiving live balls under `< 1s` (`max = 42ms–962ms` across live internet runs) plus 10-client zero-gap `?since=` reconnect replay.

---

## API Contract Summary

- `GET /api/health` -> `{ "status": "ok" }`
- `POST /api/auth/signup` `{ email, password, name }` -> `201 { token, user }` (role locked to `fan`)
- `POST /api/auth/login` `{ email, password }` -> `200 { token, user }`
- `GET /api/matches` -> `{ matches }` (includes always-live `demo`)
- `GET /api/matches/:id/balls?since=<seq>` -> `{ balls }` (strictly `seq > since` ascending)
- `WebSocket /ws?matchId=<id>&since=<seq>` -> replays missed balls then streams live `{ type: "ball", seq, ball, match }`
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`0-5` | `6-10` | `11+`)
- `GET /api/matches/:id/leaderboard` -> `{ leaderboard }`
- `POST /api/matches/:id/chat` `{ text }` (Bearer auth, 5/10s rate limit -> `429`, moderation -> `422`)
- `POST /api/matches/:id/ask` `{ question }` -> `{ answer, grounded, refused, source }`
- `POST /api/matches/:id/simulate` (Admin only -> `401`/`403`/`200`)

---

## AI Usage Log

| Area | Usage | Safeguards & Verification |
|---|---|---|
| **Architecture & Implementation** | AI coding assistant used to scaffold monorepo structure, TypeScript routes, React PWA UI, and test suites | Every cricket rule (`wide`, `no_ball`, `bye`, `leg_bye`, strike rotation, prediction locking) verified with deterministic unit and contract tests |
| **Runtime Ball Commentary (M6a)** | Gemini (`gemini-2.5-flash-lite`) / Groq (`openai/gpt-oss-20b` & `allam-2-7b` isolated from `openai/gpt-oss-120b` Q&A pool) generates 1-line commentary asynchronously | Ball JSON is the sole input; live WebSocket fan-out never awaits the LLM call; skipped when 0 viewers are connected to preserve free daily quota; deterministic commentary fallback used if rate-limited or unconfigured |
| **Runtime Ask the Match (M6b)** | LLM receives only SQL-computed `MATCH_DATA` JSON | Out-of-scope regex guardrail + strict system prompt + deterministic stat fallback prevents invented statistics |
| **Runtime Chat Moderation (M5)** | Hybrid deterministic rule engine + LLM classifier | Slurs/profanity/harassment blocked immediately (`422`); cricket cheers explicitly allowed |
| **Runtime Innings Summary (G2)** | Generates 3 grounded highlights at innings completion | Top batter, top bowler, and momentum over computed from `InningsCard` facts |
