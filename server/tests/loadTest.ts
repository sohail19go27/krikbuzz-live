import WebSocket from "ws";

const targetUrl = process.env.TARGET_URL || "http://localhost:4000";
const adminEmail = process.env.ADMIN_EMAIL || "admin@krikbuzz.live";
const adminPassword = process.env.ADMIN_PASSWORD || "Admin123!";
const connectionTimeoutMs = 15_000;
const ballTimeoutMs = 10_000;
const fanoutThresholdMs = 1000;

interface BallEvent {
  type: "ball";
  seq: number;
}

interface Client {
  socket: WebSocket;
  receivedSeqs: number[];
  receivedAt: Map<number, number>;
  lastSeq: number;
}

function absoluteUrl(path: string): string {
  return new URL(path, targetUrl).toString();
}

function websocketUrl(path: string): string {
  const url = new URL(path, targetUrl);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

async function login(): Promise<string> {
  const response = await fetch(absoluteUrl("/api/auth/login"), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: adminEmail, password: adminPassword })
  });
  if (!response.ok) {
    throw new Error(`Admin login failed with HTTP ${response.status}`);
  }
  const body = (await response.json()) as { token?: string };
  if (!body.token) throw new Error("Admin login did not return a token");
  return body.token;
}

function createClient(since: number): Client {
  const client: Client = {
    socket: new WebSocket(
      websocketUrl(`/ws?matchId=demo&since=${encodeURIComponent(String(since))}`)
    ),
    receivedSeqs: [],
    receivedAt: new Map(),
    lastSeq: since
  };
  client.socket.on("message", (data) => {
    let event: unknown;
    try {
      event = JSON.parse(data.toString());
    } catch {
      return;
    }
    if (
      typeof event !== "object" ||
      event === null ||
      !("type" in event) ||
      event.type !== "ball" ||
      !("seq" in event) ||
      typeof event.seq !== "number"
    ) {
      return;
    }

    const ball = event as BallEvent;
    client.receivedSeqs.push(ball.seq);
    client.receivedAt.set(ball.seq, Date.now());
    client.lastSeq = Math.max(client.lastSeq, ball.seq);
  });
  return client;
}

async function waitForOpen(clients: Client[]): Promise<void> {
  await Promise.all(
    clients.map(
      (client) =>
        new Promise<void>((resolve, reject) => {
          if (client.socket.readyState === WebSocket.OPEN) {
            resolve();
            return;
          }
          const timeout = setTimeout(() => {
            reject(new Error("Timed out waiting for WebSocket connection"));
          }, connectionTimeoutMs);
          client.socket.once("open", () => {
            clearTimeout(timeout);
            resolve();
          });
          client.socket.once("error", (error) => {
            clearTimeout(timeout);
            reject(error);
          });
        })
    )
  );
}

async function waitForSequences(
  client: Client,
  sequences: number[],
  timeoutMs: number
): Promise<void> {
  const expected = new Set(sequences);
  await new Promise<void>((resolve, reject) => {
    const check = () => sequences.every((seq) => client.receivedSeqs.includes(seq));
    if (check()) {
      resolve();
      return;
    }
    const interval = setInterval(() => {
      if (check()) {
        clearInterval(interval);
        clearTimeout(timeout);
        resolve();
      }
    }, 10);
    const timeout = setTimeout(() => {
      clearInterval(interval);
      reject(
        new Error(
          `Timed out waiting for sequences ${[...expected].join(", ")}`
        )
      );
    }, timeoutMs);
  });
}

async function simulate(token: string): Promise<number> {
  const response = await fetch(absoluteUrl("/api/matches/demo/simulate"), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!response.ok) {
    throw new Error(`Ball simulation failed with HTTP ${response.status}`);
  }
  const body = (await response.json()) as { ball?: { seq?: number } };
  const seq = body.ball?.seq;
  if (typeof seq !== "number" || !Number.isInteger(seq)) {
    throw new Error("Simulation response did not contain an integer ball seq");
  }
  return seq;
}

function assertReplayIntegrity(client: Client, lastSeq: number, finalSeq: number): void {
  const replayed = client.receivedSeqs.filter(
    (seq) => seq > lastSeq && seq <= finalSeq
  );
  const expected = Array.from(
    { length: finalSeq - lastSeq },
    (_, index) => lastSeq + index + 1
  );
  if (replayed.length !== expected.length) {
    throw new Error(
      `Reconnect received ${replayed.length} deliveries; expected ${expected.length}`
    );
  }
  if (new Set(replayed).size !== replayed.length) {
    throw new Error("Reconnect replay contained duplicate sequence numbers");
  }
  if (replayed.some((seq, index) => seq !== expected[index])) {
    throw new Error(
      `Reconnect replay was not gapless: received ${replayed.join(", ")}`
    );
  }
}

async function runLoadTest(): Promise<void> {
  const token = await login();
  const clients = Array.from({ length: 50 }, () => createClient(0));
  const reconnectingClients: Client[] = [];

  try {
    await waitForOpen(clients);
    console.log("All 50 WebSocket clients connected.");

    const triggeredAt = Date.now();
    const broadcastSeq = await simulate(token);
    await Promise.all(
      clients.map((client) =>
        waitForSequences(client, [broadcastSeq], fanoutThresholdMs)
      )
    );
    const latencies = clients.map(
      (client) => (client.receivedAt.get(broadcastSeq) ?? triggeredAt) - triggeredAt
    );
    const min = Math.min(...latencies);
    const max = Math.max(...latencies);
    const average = latencies.reduce((sum, latency) => sum + latency, 0) / latencies.length;
    if (max > fanoutThresholdMs) {
      throw new Error(`Fan-out max latency ${max}ms exceeded ${fanoutThresholdMs}ms`);
    }
    console.log(
      `Ball ${broadcastSeq} fan-out latency (ms): min=${min}, avg=${average.toFixed(1)}, max=${max}`
    );

    const disconnected = clients.slice(0, 10);
    const lastSeqByClient = disconnected.map((client) => client.lastSeq);
    await Promise.all(
      disconnected.map(
        (client) =>
          new Promise<void>((resolve) => {
            if (client.socket.readyState === WebSocket.CLOSED) {
              resolve();
              return;
            }
            client.socket.once("close", () => resolve());
            client.socket.close();
          })
      )
    );

    const simulatedSequences: number[] = [];
    for (let index = 0; index < 3; index += 1) {
      simulatedSequences.push(await simulate(token));
    }
    if (
      simulatedSequences.some(
        (seq, index) =>
          index > 0 && seq <= simulatedSequences[index - 1]
      )
    ) {
      throw new Error("The three simulated balls were not strictly increasing");
    }
    const finalSeq = simulatedSequences[simulatedSequences.length - 1];

    reconnectingClients.push(
      ...lastSeqByClient.map((lastSeq) => createClient(lastSeq))
    );
    await waitForOpen(reconnectingClients);
    await Promise.all(
      reconnectingClients.map((client, index) =>
        waitForSequences(
          client,
          simulatedSequences.filter((seq) => seq > lastSeqByClient[index]),
          ballTimeoutMs
        )
      )
    );

    reconnectingClients.forEach((client, index) => {
      assertReplayIntegrity(client, lastSeqByClient[index], finalSeq);
    });
    console.log(
      `Reconnect replay passed for 10 clients; simulated seqs=${simulatedSequences.join(", ")} with no gaps or duplicates.`
    );
  } finally {
    for (const client of [...clients, ...reconnectingClients]) {
      if (client.socket.readyState !== WebSocket.CLOSED) {
        client.socket.terminate();
      }
    }
  }
}

runLoadTest().catch((error: unknown) => {
  console.error("Realtime load test failed:", error);
  process.exitCode = 1;
});
