import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import { MatchService } from '../cricket/matchService.js';
import { PubSubAdapter, RealtimeEvent } from './pubsub.js';

interface TrackedSocket {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  lastSentSeq: number;
  queue: RealtimeEvent[];
  isAlive: boolean;
}

type PublicMatch = Awaited<ReturnType<MatchService['getPublicMatch']>>;

export class WsHub {
  private readonly wss: WebSocketServer;
  private readonly rooms = new Map<string, Set<TrackedSocket>>();
  private readonly pubsubUnsubs = new Map<string, () => Promise<void>>();
  private readonly pendingSubs = new Map<string, Promise<void>>();
  private readonly lastBroadcastSeq = new Map<string, number>();
  private readonly inflightMatchLoads = new Map<string, Promise<PublicMatch>>();
  private readonly heartbeatTimer: NodeJS.Timeout;

  constructor(
    httpServer: HttpServer,
    private readonly matchService: MatchService,
    private readonly pubsub: PubSubAdapter,
  ) {
    this.wss = new WebSocketServer({ noServer: true, perMessageDeflate: false });

    httpServer.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        socket.destroy();
        return;
      }
      this.wss.handleUpgrade(req, socket, head, (ws) => {
        this.wss.emit('connection', ws, req);
      });
    });

    this.wss.on('connection', (ws: WebSocket, req: IncomingMessage) => {
      void this.handleConnection(ws, req);
    });

    this.heartbeatTimer = setInterval(() => {
      for (const clients of this.rooms.values()) {
        for (const client of clients) {
          if (!client.isAlive) {
            client.ws.terminate();
            continue;
          }
          client.isAlive = false;
          if (client.ws.readyState === WebSocket.OPEN) {
            client.ws.ping();
          }
        }
      }
    }, 25000);
    this.heartbeatTimer.unref();
  }

  public getClientCount(matchId?: string): number {
    if (matchId) {
      return this.rooms.get(matchId)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.rooms.values()) total += set.size;
    return total;
  }

  private getCoalescedMatch(matchId: string): Promise<PublicMatch> {
    let inflight = this.inflightMatchLoads.get(matchId);
    if (!inflight) {
      inflight = this.matchService.getPublicMatch(matchId).finally(() => {
        this.inflightMatchLoads.delete(matchId);
      });
      this.inflightMatchLoads.set(matchId, inflight);
    }
    return inflight;
  }

  private async ensureRoomSubscription(matchId: string): Promise<Set<TrackedSocket>> {
    let room = this.rooms.get(matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(matchId, room);
    }

    if (!this.pubsubUnsubs.has(matchId)) {
      let pending = this.pendingSubs.get(matchId);
      if (!pending) {
        pending = (async () => {
          try {
            const unsub = await this.pubsub.subscribe(`match:${matchId}`, (event) => {
              if (event.type === 'ball') {
                const prev = this.lastBroadcastSeq.get(matchId) ?? 0;
                if (event.seq > prev) {
                  this.lastBroadcastSeq.set(matchId, event.seq);
                }
              }
              this.broadcastToRoom(matchId, event);
            });
            this.pubsubUnsubs.set(matchId, unsub);
          } finally {
            this.pendingSubs.delete(matchId);
          }
        })();
        this.pendingSubs.set(matchId, pending);
      }
      await pending;
    }

    return room;
  }

  private broadcastToRoom(matchId: string, event: RealtimeEvent): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) return;

    const serialized =
      event.type === 'ball'
        ? JSON.stringify({
            type: 'ball',
            matchId: event.matchId,
            seq: event.seq,
            ball: event.ball,
            match: event.match,
          })
        : JSON.stringify(event);

    for (const client of room) {
      if (client.ws.readyState !== WebSocket.OPEN) continue;

      if (client.replaying) {
        client.queue.push(event);
        continue;
      }

      if (event.type === 'ball') {
        if (event.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = event.seq;
      }

      client.ws.send(serialized);
    }
  }

  private async handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
    const url = new URL(req.url || '/ws', `http://${req.headers.host || 'localhost'}`);
    const matchId = (url.searchParams.get('matchId') || 'demo').trim();
    const sinceParam = url.searchParams.get('since');

    // Subscribe to room first & coalesce burst match fetches across concurrent clients
    const room = await this.ensureRoomSubscription(matchId);
    const seqBeforeSnapshot = this.lastBroadcastSeq.get(matchId) ?? 0;
    const match = await this.getCoalescedMatch(matchId);
    if (!match) {
      ws.close(1008, 'Match not found');
      return;
    }

    const hasSince = sinceParam !== null && sinceParam.trim() !== '';
    const parsedSince = hasSince ? Number(sinceParam) : NaN;
    const sinceSeq = Number.isFinite(parsedSince) ? Math.floor(parsedSince) : null;

    const client: TrackedSocket = {
      ws,
      matchId,
      replaying: true,
      lastSentSeq: sinceSeq !== null ? sinceSeq : match.lastSeq,
      queue: [],
      isAlive: true,
    };

    ws.on('pong', () => {
      client.isAlive = true;
    });

    const cleanup = () => {
      const currentRoom = this.rooms.get(matchId);
      if (!currentRoom) return;
      currentRoom.delete(client);
      if (currentRoom.size === 0 && !this.pendingSubs.has(matchId)) {
        this.rooms.delete(matchId);
        const unsub = this.pubsubUnsubs.get(matchId);
        if (unsub) {
          this.pubsubUnsubs.delete(matchId);
          void unsub();
        }
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);

    // 1. Register socket BEFORE querying DB replay so live balls are buffered in client.queue
    room.add(client);

    try {
      // 2. Send initial match snapshot (non-'ball' type so 'ball' stream remains strictly seq-ordered)
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(
          JSON.stringify({
            type: 'snapshot',
            matchId,
            match,
          }),
        );
      }

      // 3. Replay missed balls from DB ONLY when needed (avoids 50x redundant DB queries on burst connect)
      const seqAfterSnapshot = this.lastBroadcastSeq.get(matchId) ?? 0;
      const needsExplicitReplay = sinceSeq !== null && sinceSeq < Math.max(match.lastSeq, seqAfterSnapshot);
      const arrivedDuringSnapshot = sinceSeq === null && seqAfterSnapshot > client.lastSentSeq;

      if (needsExplicitReplay || arrivedDuringSnapshot) {
        const missedBalls = await this.matchService.getBallsSince(matchId, client.lastSentSeq);
        for (const ball of missedBalls) {
          if (ws.readyState !== WebSocket.OPEN) break;
          if (ball.seq <= client.lastSentSeq) continue;
          client.lastSentSeq = ball.seq;
          ws.send(
            JSON.stringify({
              type: 'ball',
              matchId,
              seq: ball.seq,
              ball,
            }),
          );
        }
      }

      // 4. Drain buffered live events synchronously before turning off replaying flag (race-free!)
      for (const queued of client.queue) {
        if (ws.readyState !== WebSocket.OPEN) break;
        if (queued.type === 'ball') {
          if (queued.seq <= client.lastSentSeq) continue;
          client.lastSentSeq = queued.seq;
          ws.send(
            JSON.stringify({
              type: 'ball',
              matchId: queued.matchId,
              seq: queued.seq,
              ball: queued.ball,
              match: queued.match,
            }),
          );
        } else {
          ws.send(JSON.stringify(queued));
        }
      }

      client.queue = [];
      client.replaying = false;
    } catch {
      cleanup();
      if (ws.readyState === WebSocket.OPEN) {
        ws.close(1011, 'Replay failed');
      }
    }
  }

  public async close(): Promise<void> {
    clearInterval(this.heartbeatTimer);
    for (const unsub of this.pubsubUnsubs.values()) {
      await unsub();
    }
    this.pubsubUnsubs.clear();
    for (const client of this.wss.clients) {
      client.terminate();
    }
    await new Promise<void>((resolve) => {
      this.wss.close(() => resolve());
    });
  }
}
