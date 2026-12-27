import type { Server } from "node:http";
import WebSocket, { WebSocketServer } from "ws";
import { Ball } from "../models/Ball.js";
import type { IBall } from "../services/simulator.js";

interface BufferedPayload {
  seq: number;
  payload: string;
}

interface ClientState {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  liveBuffer: BufferedPayload[];
  lastSentSeq: number;
  isAlive: boolean;
}

const rooms = new Map<string, Set<ClientState>>();
const clients = new Set<ClientState>();

function getRoom(matchId: string): Set<ClientState> {
  let room = rooms.get(matchId);
  if (!room) {
    room = new Set<ClientState>();
    rooms.set(matchId, room);
  }
  return room;
}

function removeClient(client: ClientState): void {
  clients.delete(client);
  const room = rooms.get(client.matchId);
  if (!room) return;

  room.delete(client);
  if (room.size === 0) {
    rooms.delete(client.matchId);
  }
}

function parseConnectionOptions(url: string | undefined): {
  matchId: string;
  since: number;
} {
  const parsedUrl = new URL(url ?? "/", "http://localhost");
  const matchId = parsedUrl.searchParams.get("matchId") || "demo";
  const parsedSince = Number.parseInt(parsedUrl.searchParams.get("since") ?? "0", 10);

  return {
    matchId,
    since: Number.isSafeInteger(parsedSince) && parsedSince >= 0 ? parsedSince : 0
  };
}

function serializeBall<T extends { seq: number }>(ball: T): string {
  const { seq, ...plainBall } = ball;
  return JSON.stringify({ type: "ball", seq, ...plainBall });
}

function sendPayload(client: ClientState, payload: string): boolean {
  if (client.ws.readyState !== WebSocket.OPEN) return false;

  client.ws.send(payload, (error) => {
    if (error) removeClient(client);
  });
  return true;
}

async function replayMissedBalls(client: ClientState): Promise<void> {
  const missedBalls = await Ball.find({
    matchId: client.matchId,
    seq: { $gt: client.lastSentSeq }
  })
    .sort({ seq: 1 })
    .lean();

  for (const ball of missedBalls) {
    if (!sendPayload(client, serializeBall(ball))) {
      break;
    }
    client.lastSentSeq = ball.seq;
  }

  client.liveBuffer.sort((a, b) => a.seq - b.seq);
  for (const entry of client.liveBuffer) {
    if (entry.seq <= client.lastSentSeq) continue;
    if (!sendPayload(client, entry.payload)) break;
    client.lastSentSeq = entry.seq;
  }
  client.liveBuffer.length = 0;
  client.replaying = false;
}

export function initWebSocketServer(server: Server): WebSocketServer {
  const webSocketServer = new WebSocketServer({ server, path: "/ws" });

  webSocketServer.on("connection", (ws, request) => {
    const { matchId, since } = parseConnectionOptions(request.url);
    const client: ClientState = {
      ws,
      matchId,
      replaying: true,
      liveBuffer: [],
      lastSentSeq: since,
      isAlive: true
    };

    getRoom(matchId).add(client);
    clients.add(client);

    ws.on("pong", () => {
      client.isAlive = true;
    });
    ws.on("close", () => {
      removeClient(client);
    });
    ws.on("error", () => {
      removeClient(client);
      ws.terminate();
    });

    void replayMissedBalls(client).catch((error: unknown) => {
      console.error(`Failed to replay balls for match "${matchId}":`, error);
      removeClient(client);
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, "Unable to replay live feed");
      }
    });
  });

  const heartbeat = setInterval(() => {
    for (const client of clients) {
      if (!client.isAlive) {
        removeClient(client);
        client.ws.terminate();
        continue;
      }

      client.isAlive = false;
      if (client.ws.readyState === WebSocket.OPEN) {
        client.ws.ping();
      } else {
        removeClient(client);
      }
    }
  }, 30_000);
  heartbeat.unref();
  webSocketServer.on("close", () => {
    clearInterval(heartbeat);
  });

  return webSocketServer;
}

export function broadcastBall(matchId: string, ball: IBall): void {
  const room = rooms.get(matchId);
  if (!room) return;

  const payload = serializeBall(ball);
  for (const client of room) {
    if (client.replaying) {
      client.liveBuffer.push({ seq: ball.seq, payload });
    } else if (sendPayload(client, payload)) {
      client.lastSentSeq = ball.seq;
    }
  }
}

export function broadcastEvent(
  matchId: string,
  event: Record<string, unknown>
): void {
  const room = rooms.get(matchId);
  if (!room) return;

  const payload = JSON.stringify(event);
  for (const client of room) {
    sendPayload(client, payload);
  }
}
