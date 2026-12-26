import { EventEmitter } from 'node:events';
import { Redis } from 'ioredis';

export type RealtimeEvent =
  | {
      type: 'ball';
      matchId: string;
      seq: number;
      ball: Record<string, unknown>;
      match: Record<string, unknown>;
    }
  | {
      type: 'commentary';
      matchId: string;
      seq: number;
      commentary: string;
      commentarySource: string;
    }
  | {
      type: 'chat';
      matchId: string;
      message: Record<string, unknown>;
    }
  | {
      type: 'leaderboard';
      matchId: string;
      innings: number;
      over: number;
      actualRuns: number;
      actualBucket: string;
      leaderboard: Array<Record<string, unknown>>;
    }
  | {
      type: 'innings_summary';
      matchId: string;
      summary: Record<string, unknown>;
    }
  | {
      type: 'match_reset';
      matchId: string;
      match: Record<string, unknown>;
    };

export interface PubSubAdapter {
  kind: 'redis' | 'memory';
  publish(channel: string, event: RealtimeEvent): Promise<void>;
  subscribe(channel: string, handler: (event: RealtimeEvent) => void): Promise<() => Promise<void>>;
  tryAcquireLock(lockKey: string, ttlMs: number): Promise<boolean>;
  close(): Promise<void>;
}

export async function createPubSub(redisUrl?: string): Promise<PubSubAdapter> {
  const cleanUrl = redisUrl?.trim();
  if (cleanUrl) {
    try {
      const pub = new Redis(cleanUrl, { maxRetriesPerRequest: 2, lazyConnect: true });
      const sub = new Redis(cleanUrl, { maxRetriesPerRequest: 2, lazyConnect: true });
      await Promise.all([pub.connect(), sub.connect()]);

      const handlers = new Map<string, Set<(event: RealtimeEvent) => void>>();
      sub.on('message', (channel: string, raw: string) => {
        const set = handlers.get(channel);
        if (!set) return;
        try {
          const parsed = JSON.parse(raw) as RealtimeEvent;
          for (const fn of set) {
            fn(parsed);
          }
        } catch {
          // Ignore malformed pubsub payload
        }
      });

      return {
        kind: 'redis',
        async publish(channel: string, event: RealtimeEvent) {
          await pub.publish(channel, JSON.stringify(event));
        },
        async subscribe(channel: string, handler: (event: RealtimeEvent) => void) {
          let set = handlers.get(channel);
          if (!set) {
            set = new Set();
            handlers.set(channel, set);
            await sub.subscribe(channel);
          }
          set.add(handler);
          return async () => {
            const current = handlers.get(channel);
            if (!current) return;
            current.delete(handler);
            if (current.size === 0) {
              handlers.delete(channel);
              await sub.unsubscribe(channel);
            }
          };
        },
        async tryAcquireLock(lockKey: string, ttlMs: number) {
          const result = await pub.set(lockKey, String(process.pid), 'PX', ttlMs, 'NX');
          return result === 'OK';
        },
        async close() {
          await Promise.race([
            Promise.all([pub.quit(), sub.quit()]).catch(() => undefined),
            new Promise<void>((resolve) =>
              setTimeout(() => {
                pub.disconnect();
                sub.disconnect();
                resolve();
              }, 1000),
            ),
          ]);
        },
      };
    } catch (err) {
      console.warn('[pubsub] Redis connection failed, falling back to in-memory pub/sub:', (err as Error).message);
    }
  }

  const emitter = new EventEmitter();
  emitter.setMaxListeners(1000);
  const locks = new Map<string, number>();

  return {
    kind: 'memory',
    async publish(channel: string, event: RealtimeEvent) {
      emitter.emit(channel, event);
    },
    async subscribe(channel: string, handler: (event: RealtimeEvent) => void) {
      emitter.on(channel, handler);
      return async () => {
        emitter.off(channel, handler);
      };
    },
    async tryAcquireLock(lockKey: string, ttlMs: number) {
      const now = Date.now();
      const expiresAt = locks.get(lockKey) ?? 0;
      if (expiresAt > now) {
        return false;
      }
      locks.set(lockKey, now + ttlMs);
      return true;
    },
    async close() {
      emitter.removeAllListeners();
    },
  };
}
