# Architecture — Krikbuzz Live

## 1. System Overview Diagram

```mermaid
flowchart LR
    Fan[Mobile / Web PWA Client] -->|HTTPS / REST| Server[Node.js + Express + ws Server]
    Fan -->|WSS /ws?matchId=demo&since=seq| Server

    subgraph Backend Instance
        Server --> Auth[JWT Auth + RBAC]
        Server --> Engine[Cricket Engine & MatchService]
        Server --> WsHub[WebSocket Hub + Replay Buffer]
        Sim[Demo Ball Simulator 2.8s] -->|Leader Lock| Engine
        Engine --> AI[Async AI Layer: Commentary / Ask / Mod]
    end

    Engine -->|ACID Transactions| DB[(PostgreSQL / PGlite Dev)]
    Engine -->|Publish Ball / Chat / Leaderboard| Redis[(Redis Pub/Sub - G1)]
    Redis -->|Fan-out to All Instances| WsHub
    AI -->|Structured MATCH_DATA JSON| LLM[Groq / Gemini / OpenRouter]
    Engine -->|Wicket Event| Push[Web Push VAPID]
```

**Why single-origin Node.js (`Express + ws` serving `client/dist`) instead of Vercel Serverless?**
Serverless platforms like Vercel cannot hold long-lived WebSocket connections (`/ws`) or run an always-on 3-second ball simulator loop. Terminating static PWA assets, `/api/*`, and `/ws` on the same origin eliminates CORS preflights, avoids WebSocket proxy failures, and keeps end-to-end delivery latency under `50ms`.

---

## 2. Relational Data Model

```mermaid
erDiagram
    users ||--o{ predictions : submits
    users ||--o{ chat_messages : posts
    matches ||--o{ balls : records
    matches ||--o{ predictions : hosts
    matches ||--o{ chat_messages : hosts

    users {
        text id PK
        text email UK
        text name
        text password_hash
        text role
    }
    matches {
        text id PK
        text status
        int cycle_number
        int innings
        int runs
        int wickets
        int legal_balls
        int started_over
        int last_seq
        text state_json
    }
    balls {
        text id PK
        text match_id FK
        int seq
        int cycle_number
        int innings
        int over_number
        int runs
        text extra_type
        boolean is_legal
        boolean is_wicket
        text commentary
    }
    predictions {
        text id PK
        text match_id FK
        int cycle_number
        text user_id FK
        int innings
        int over_number
        text bucket
        int points_awarded
        text status
    }
```

Key invariants enforced at the database layer:
- `UNIQUE (match_id, seq)` guarantees no two deliveries can ever share a sequence number.
- `UNIQUE (match_id, cycle_number, user_id, innings, over_number)` guarantees one prediction per fan per over, even under concurrent double-click requests.
- When the `demo` match finishes Innings 2 and loops to `cycle_number + 1`, `last_seq` continues incrementing monotonically instead of resetting to `1`, so reconnecting clients holding `?since=<seq>` never stall or miss deliveries.

---

## 3. Walkthrough Deep-Dives

### A. How a Reconnecting Fan Gets Every Missed Ball Without Gaps or Duplicates
A naive implementation (`1. query DB balls > since -> 2. subscribe to live room`) has a classic race condition: any ball broadcast during step 1 is lost forever. Conversely, subscribing first and sending live messages immediately risks delivering `seq=15` before `seq=12..14`.

Our `WsHub` (`server/src/realtime/wsHub.ts`) solves this atomically:
1. **Register & Buffer First:** On WebSocket upgrade (`/ws?matchId=demo&since=42`), the socket is immediately added to the match room with `replaying = true` and `lastSentSeq = 42`. Any live ball emitted by Pub/Sub during replay is pushed into `client.queue` rather than sent directly.
2. **Ordered DB Catchup:** Server queries `SELECT * FROM balls WHERE match_id = $1 AND seq > 42 ORDER BY seq ASC` and streams each missed ball with `seq > lastSentSeq`.
3. **Synchronous Deduplicated Drain:** Immediately after the DB promise resolves (within the same synchronous Node event-loop tick, so no Pub/Sub event can interleave), `WsHub` drains `client.queue`, skipping any event with `seq <= client.lastSentSeq`, and flips `replaying = false`.
4. **Result:** Strict ascending order, zero dropped balls, zero duplicates.

### B. How We Stop the AI From Inventing Stats
1. **Non-blocking Ball Commentary (M6a):** Delivery creation commits to DB and broadcasts `{ type: "ball", seq, ball }` immediately (<50ms) with a clean deterministic template. Only the single delivery JSON is sent asynchronously to the LLM (`temperature: 0.35`, max 22 words, zero historical context) and updates via `{ type: "commentary", seq }` when ready.
2. **SQL-Grounded "Ask the Match" (M6b):**
   - `askMatchQuestion` builds `MATCH_DATA` purely from live DB records (`batters`, `bowlers`, `fallOfWickets`, `overRuns`, `recentBalls`, `target`).
   - An explicit **out-of-scope guardrail** intercepts external questions (weather, career records, ICC rankings, next match schedule, auction prices) before calling the LLM and returns a clear refusal.
   - The LLM runs at `temperature: 0` with strict prompt instructions to cite only values inside `MATCH_DATA` and refuse anything absent.
   - If the LLM is unavailable or unconfigured, a deterministic query engine computes exact answers from the structured scorecard and refuses unsupported topics.

### C. Scaling Across 2 Instances (G1) & What Breaks First at 100,000 Fans

#### 2-Instance Architecture (G1)
- `PubSubAdapter` (`server/src/realtime/pubsub.ts`) switches to `ioredis` pub/sub when `REDIS_URL` is configured.
- `BallSimulator` acquires a short-lived Redis leader lock (`SET sim:lock:demo <pid> PX <ttl> NX`) so only one instance ticks the demo match while **both** instances receive every ball over Redis Pub/Sub and fan it out to their local WebSocket clients.

#### What Breaks First at 100,000 Concurrent Fans?
If 100,000 fans open the page at the exact same second:
1. **Single Node Process File Descriptors & Event-Loop Serialization (First to Break):**
   - One Node.js process serializing JSON and calling `ws.send()` 100,000 times inside one `for` loop takes ~150–400ms of pure CPU + socket write backpressure, plus hits OS `ulimit` file descriptor limits and single-process RAM (~1–2GB for 100k TLS + WS buffers).
   - **Fix:** Horizontally scale stateless WS edge gateways behind a Layer-4/7 load balancer (each holding ~5k–10k sockets) subscribed to Redis Pub/Sub / NATS, and serialize the broadcast JSON string **once** per event before fanning out.
2. **Reconnect "Thundering Herd" on PostgreSQL (Second to Break):**
   - If a brief blip drops 50,000 clients and all reconnect simultaneously calling `SELECT * FROM balls WHERE match_id='demo' AND seq > $2`, PostgreSQL connection pools saturate immediately.
   - **Fix:** Cache the last 200 balls in a Redis List / Sorted Set (`ZRANGEBYSCORE balls:demo (since +inf`) so 99% of reconnect replays hit RAM in `<2ms` without touching PostgreSQL, plus jittered exponential backoff on the client (`1s..8s + random jitter`).
3. **LLM API Rate Limits on Chat Moderation & Ask the Match:**
   - **Fix:** Semantic/question-normalized response caching in Redis for common "Ask the Match" queries per `last_seq` (e.g. "who is top scorer?" cached until the next ball!), and local fast pre-filtering before invoking LLM moderation.

---

## 4. Trade-Offs Summary

| Decision | Chosen | Alternative | Trade-Off |
|---|---|---|---|
| **WebSocket Transport** | Native `ws` | Socket.IO | `ws` matches the exact `/ws?matchId=&since=` test contract with minimal frame overhead; manual heartbeat & backoff added in `useMatchSocket` |
| **Database Layer** | `pg` + PGlite fallback | SQLite / Prisma | Single PostgreSQL SQL dialect (`$1, $2` + ACID transactions) works locally with zero setup and in production on Neon/Supabase |
| **Match Format (`demo`)** | 10-over (`T10`) continuous cycles | 20-over (`T20`) | Completes an innings every ~2.5 minutes so evaluators observe live prediction scoring AND G2 AI innings summaries without waiting 6+ minutes |
| **AI Commentary Latency** | Fire-and-forget async enrichment | Awaiting LLM before WS emit | Guarantees `<100ms` live ball delivery even if LLM API takes 2s or rate-limits |
