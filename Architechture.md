1. System Overview & Data Flow
Krikbuzz Live is a monorepo full-stack, real-time cricket match center. It consists of a mobile-first Next.js client (/client) and a Node.js/Express backend with a native WebSocket server (/server). The system uses MongoDB Atlas for data storage and Gemini AI for AI-powered features.
System Data Flow
[Next.js Client (Vercel)]
   ├── REST (HTTPS + JWT) ──▶ [Express API (Render)] ──▶ [MongoDB Atlas (krikbuzz_live)]
   │                                │                         ▲
   │                                ├──▶ [Gemini AI]          │
   │                                ▼                         │
   └── WebSocket (WSS) ◀──── [Native ws Hub (wsHub.ts)] ◀─────┘
                                    ▲
                             [3s Demo Simulator / Admin Simulate]
Frontend
The frontend is located in /client and uses:
- Next.js (App Router): Application framework.
- TypeScript: Type safety.
- Tailwind CSS: Styling.
- AuthContext.tsx: Manages JWT authentication state.
- api.ts: Provides typed REST API calls.
- useMatchSocket.ts: Manages real-time WebSocket state.
Backend
The backend is located in /server and uses:
- Express (app.ts): Defines the API application and routes.
- index.ts: Starts the HTTP and WebSocket servers.
The Express application is kept separate from server startup so that API contracts can be tested independently using Supertest.
Database
The application uses MongoDB Atlas with a database named krikbuzz_live.

Mongoose manages the following collections:
- User
- Match
- Ball
- Prediction
- ChatMessage
2. Real-Time Fan-Out & Gapless Reconnect Replay
Real-time delivery is handled by a native ws hub in server/src/ws/wsHub.ts, without heavy abstraction layers.

Every delivery receives a strictly increasing, match-scoped sequence number (seq).
Avoiding Gaps and Duplicates During Reconnection
When a client connects or reconnects using:
/ws?matchId=demo&since=<lastSeq>
a race condition can occur if new live balls arrive while the server is querying MongoDB for missed balls.

The wsHub.ts module prevents this using a three-stage handshake.
Stage 1: Buffer Live Events
When a client connects:
- The socket is marked as replaying = true.
- An empty liveBuffer = [] is created.
- Any live event broadcast during replay is added to liveBuffer instead of being sent immediately.
Stage 2: Replay Missed Balls
The WebSocket hub queries MongoDB for all balls matching:
{
  matchId,
  seq: { $gt: since }
}
The results are sorted by seq in ascending order and streamed to the client.
Stage 3: Flush the Buffer and Switch to Live Delivery
After replaying the missed balls:
- The hub drains liveBuffer.
- It skips any sequence number that was already sent during replay.
- It sets replaying = false.
- The socket then receives new live events normally.
Frontend Reconnection Handling
In client/src/hooks/useMatchSocket.ts:
- lastSeqRef tracks the highest processed sequence number.
- Incoming events are deduplicated using seq.
- Chat messages are deduplicated using id.
- Reconnection uses exponential backoff:
1 second → 2 seconds → 4 seconds → maximum 10 seconds
Load-Test Results
The implementation was verified using tests/loadTest.ts:
- 50 concurrent clients: 115 ms maximum fan-out latency.
- 10 reconnecting clients: Missed balls replayed with zero gaps or duplicates.
3. Score Engine & Over Predictions
3.1 Deterministic Score Calculation
File: server/src/services/scoreEngine.ts

The computeScorecard function derives the following values directly from persisted Ball documents:
- Runs
- Wickets
- Overs
- Run rate
Legal Deliveries Only
Only balls where isLegalDelivery === true advance the over count.

For example:
- 6 legal deliveries plus 2 wides count as 1.0 overs.
- They do not count as 1.2 overs.
- Wides and no-balls still contribute to total runs and run rate.
3.2 Over Predictions & Scoring
Relevant files:
- server/src/routes/predictions.ts
- server/src/services/predictionScorer.ts
Prediction Rules
Signed-in fans can predict the run bucket for a future over.

Available buckets:
- 0–5
- 6–10
- 11+
The system enforces these rules:
- Predictions must target a future over (targetOver > currentOver).
- Submissions for started or completed overs are rejected with 400 Bad Request.
- Duplicate predictions for the same (matchId, userId, innings, over) are rejected with 409 Conflict.
Automatic Prediction Scoring
When the sixth legal ball of an over is recorded:
1. predictionScorer.ts calculates the actual run bucket using getBucketForRuns.
2. The system awards points:
   - 10 points: Exact prediction.
   - 3 points: Adjacent prediction.
   - 0 points: Non-adjacent prediction.
3. MongoDB is updated.
4. The updated leaderboard event is broadcast over WebSocket.
4. Chat Safety & Rate Limiting
Fan chat is handled by server/src/routes/chat.ts.

Before a message is persisted or broadcast, the server applies two safeguards.
4.1 Sliding-Window Rate Limiter
File: rateLimiter.ts

The rate limiter tracks each user's message timestamps in a rolling 10-second window.
- Maximum allowed: 5 messages in 10 seconds.
- If a user exceeds this limit, the API immediately returns:
429 Too Many Requests
4.2 Content Moderation
File: moderation.ts

The moderation pipeline checks message content for abusive or toxic language.

If a message is flagged:
- It is rejected.
- It is not saved to the database.
- It is not broadcast to other fans.
- The API returns:
422 Unprocessable Entity
5. Non-Blocking AI & Hallucination Guardrails
AI features are implemented in:
- server/src/services/aiService.ts
- server/src/routes/ask.ts
The design ensures that LLM latency or quota limits do not degrade the live match experience.
5.1 Fire-and-Forget Commentary
When a ball is recorded:
1. The ball event is persisted.
2. The event is immediately broadcast over WebSocket with commentary: null.
3. Commentary generation runs asynchronously.
4. The AI uses only the fields from that delivery.
5. The generated commentary is persisted.
6. A commentary patch event is broadcast for the corresponding seq.
If GEMINI_API_KEY is unavailable or the Gemini API is rate-limited, the system uses a deterministic template fallback.
5.2 Grounded "Ask the Match" Feature
Endpoint:
POST /api/matches/:id/ask
The feature avoids relying on open-ended LLM knowledge.

Instead, the server:
1. Computes a live JSON scorecard snapshot using computeScorecard.
2. Retrieves recent ball history.
3. Injects the match data into a strict system prompt.
4. Instructs the model to answer only from the provided match state.
5. Refuses questions outside the available match context, such as weather or off-field trivia.
6. Scaling Bottlenecks at 100,000 Concurrent Users
In the current single-instance architecture, two bottlenecks are expected to appear first when supporting 100,000 concurrent fans.
6.1 Single-Process WebSocket Fan-Out & Memory
Holding 100,000 open TCP/WebSocket connections in one Node.js process can:
- Exhaust available memory.
- Block the single-threaded event loop during JSON serialization.
- Cause delays during broadcast loops.
6.2 Thundering-Herd Replay Queries
If a network interruption disconnects 20,000 fans simultaneously, their reconnection requests may trigger 20,000 concurrent MongoDB queries using:
{
  matchId,
  seq: { $gt: since }
}
These queries can saturate MongoDB connection pools and I/O operations per second (IOPS).
6.3 Recommended Scaling Strategy
Horizontal WebSocket Nodes with Redis Pub/Sub
- Run multiple stateless WebSocket server instances behind a load balancer.
- Publish match events (ball, commentary, chat, leaderboard) to Redis Pub/Sub channels.
- Each WebSocket node broadcasts events only to its own connected clients.
This distributes connection handling and fan-out across multiple instances.
Redis Sorted Sets or Streams for Replay and Leaderboards
Use Redis to reduce repeated database queries and speed up real-time operations.

Replay storage:
- Cache recent ball payloads in a Redis Sorted Set, scored by seq, or in a Redis Stream.
- Serve reconnect replay requests from Redis instead of querying MongoDB.
- For a Sorted Set, use ZRANGEBYSCORE to retrieve events after the client's last sequence number.
Leaderboard storage:
- Maintain live leaderboards in Redis Sorted Sets.
- Use ZINCRBY to update scores.
- Use ZRANGE to retrieve leaderboard rankings.
- Persist leaderboard data asynchronously to MongoDB.
This reduces database load and helps the system support a much larger number of concurrent users.