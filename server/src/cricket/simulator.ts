import { BallInput, ExtraType, WicketType } from './engine.js';
import { MatchService } from './matchService.js';
import { PubSubAdapter } from '../realtime/pubsub.js';

export function pickRandomDelivery(legalBalls: number, maxOvers: number): BallInput {
  const progress = legalBalls / (maxOvers * 6);
  const isDeathOvers = progress >= 0.7;
  const r = Math.random();

  if (r < 0.04) {
    const extraType: ExtraType = Math.random() < 0.65 ? 'wide' : 'no_ball';
    return { extraType, extraRuns: 1, batRuns: extraType === 'no_ball' && Math.random() < 0.4 ? 4 : 0 };
  }
  if (r < 0.065) {
    const extraType: ExtraType = Math.random() < 0.5 ? 'bye' : 'leg_bye';
    return { extraType, extraRuns: 1 };
  }
  const wicketThreshold = isDeathOvers ? 0.125 : 0.105;
  if (r < wicketThreshold) {
    const wicketTypes: WicketType[] = ['caught', 'bowled', 'lbw', 'caught', 'run_out', 'stumped'];
    const wicketType = wicketTypes[Math.floor(Math.random() * wicketTypes.length)];
    return { batRuns: 0, isWicket: true, wicketType };
  }
  if (r < 0.34) return { batRuns: 0 };
  if (r < 0.66) return { batRuns: 1 };
  if (r < 0.76) return { batRuns: 2 };
  if (r < 0.79) return { batRuns: 3 };
  if (r < (isDeathOvers ? 0.9 : 0.92)) return { batRuns: 4 };
  return { batRuns: 6 };
}

export class BallSimulator {
  private timer: NodeJS.Timeout | null = null;
  private paused = false;
  private completedHoldTicks = 0;

  constructor(
    private readonly matchService: MatchService,
    private readonly pubsub: PubSubAdapter,
    private readonly intervalMs: number,
  ) {}

  public isPaused(): boolean {
    return this.paused;
  }

  public setPaused(value: boolean): void {
    this.paused = value;
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.intervalMs);
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  public async tick(): Promise<void> {
    if (this.paused) return;

    try {
      // Multi-instance Redis leader lock so 2 instances don't duplicate demo balls
      const lockTtl = Math.max(800, this.intervalMs - 300);
      const acquired = await this.pubsub.tryAcquireLock('sim:lock:demo', lockTtl);
      if (!acquired) return;

      const match = await this.matchService.getPublicMatch('demo');
      if (!match) return;

      if (match.status === 'completed') {
        this.completedHoldTicks += 1;
        if (this.completedHoldTicks >= 2) {
          this.completedHoldTicks = 0;
          await this.matchService.startNextDemoCycle('demo');
        }
        return;
      }

      this.completedHoldTicks = 0;
      const delivery = pickRandomDelivery(match.legalBalls, match.maxOvers);
      await this.matchService.deliverBall('demo', delivery);
    } catch (err) {
      console.error('[simulator] tick error:', (err as Error).message);
    }
  }
}
