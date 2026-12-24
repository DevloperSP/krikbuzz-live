import webpush from 'web-push';
import crypto from 'node:crypto';
import { Database } from '../db/index.js';
import { AppConfig } from '../config/env.js';

export class PushService {
  private readonly publicKey: string;
  private readonly enabled: boolean;

  constructor(
    private readonly db: Database,
    cfg: AppConfig,
  ) {
    let pub = cfg.vapidPublicKey;
    let priv = cfg.vapidPrivateKey;

    if (!pub || !priv) {
      const generated = webpush.generateVAPIDKeys();
      pub = generated.publicKey;
      priv = generated.privateKey;
    }

    this.publicKey = pub;
    try {
      webpush.setVapidDetails(cfg.vapidSubject, pub, priv);
      this.enabled = true;
    } catch {
      this.enabled = false;
    }
  }

  public getPublicKey(): string {
    return this.publicKey;
  }

  public async saveSubscription(matchId: string, subscription: webpush.PushSubscription): Promise<void> {
    if (!subscription?.endpoint) {
      throw new Error('Invalid push subscription');
    }
    await this.db.query(
      `INSERT INTO push_subscriptions (id, match_id, endpoint, subscription_json)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (endpoint) DO UPDATE SET match_id = EXCLUDED.match_id, subscription_json = EXCLUDED.subscription_json`,
      [crypto.randomUUID(), matchId, subscription.endpoint, JSON.stringify(subscription)],
    );
  }

  public async notifyWicket(
    matchId: string,
    payload: {
      title: string;
      body: string;
      seq: number;
    },
  ): Promise<void> {
    if (!this.enabled) return;

    try {
      const res = await this.db.query<{ endpoint: string; subscription_json: string }>(
        `SELECT endpoint, subscription_json FROM push_subscriptions WHERE match_id = $1`,
        [matchId],
      );
      if (res.rows.length === 0) return;

      const body = JSON.stringify({
        type: 'wicket',
        matchId,
        ...payload,
      });

      await Promise.all(
        res.rows.map(async (row) => {
          try {
            const sub = JSON.parse(row.subscription_json) as webpush.PushSubscription;
            await webpush.sendNotification(sub, body);
          } catch (err: unknown) {
            const statusCode = (err as { statusCode?: number })?.statusCode;
            if (statusCode === 404 || statusCode === 410) {
              await this.db.query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [row.endpoint]);
            }
          }
        }),
      );
    } catch {
      // Never block live feed on push errors
    }
  }
}
