import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env if present (in workspaces, cwd may be root or server/)
dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
dotenv.config();

export interface AppConfig {
  port: number;
  nodeEnv: string;
  jwtSecret: string;
  databaseUrl: string;
  redisUrl: string;
  llmProvider: string;
  groqApiKey: string;
  geminiApiKey: string;
  openrouterApiKey: string;
  simulatorEnabled: boolean;
  simulatorIntervalMs: number;
  matchOvers: number;
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
  demoAdminEmail: string;
  demoAdminPassword: string;
  demoFanEmail: string;
  demoFanPassword: string;
}

export function loadConfig(): AppConfig {
  return {
    port: Number(process.env.PORT || 3001),
    nodeEnv: process.env.NODE_ENV || 'development',
    jwtSecret: process.env.JWT_SECRET || 'dev-only-krikbuzz-secret-change-in-prod-32chars',
    databaseUrl: (process.env.DATABASE_URL || '').trim(),
    redisUrl: (process.env.REDIS_URL || '').trim(),
    llmProvider: (process.env.LLM_PROVIDER || 'auto').trim().toLowerCase(),
    groqApiKey: (process.env.GROQ_API_KEY || '').trim(),
    geminiApiKey: (process.env.GEMINI_API_KEY || '').trim(),
    openrouterApiKey: (process.env.OPENROUTER_API_KEY || '').trim(),
    simulatorEnabled: process.env.SIMULATOR_ENABLED !== 'false',
    simulatorIntervalMs: Math.max(1000, Number(process.env.SIMULATOR_INTERVAL_MS || 2800)),
    matchOvers: Math.max(2, Math.min(20, Number(process.env.MATCH_OVERS || 10))),
    vapidPublicKey: (process.env.VAPID_PUBLIC_KEY || '').trim(),
    vapidPrivateKey: (process.env.VAPID_PRIVATE_KEY || '').trim(),
    vapidSubject: (process.env.VAPID_SUBJECT || 'mailto:admin@krikbuzz-live.example.com').trim(),
    demoAdminEmail: (process.env.DEMO_ADMIN_EMAIL || 'admin@krikbuzz.live').trim().toLowerCase(),
    demoAdminPassword: process.env.DEMO_ADMIN_PASSWORD || 'AdminPass123!',
    demoFanEmail: (process.env.DEMO_FAN_EMAIL || 'fan@krikbuzz.live').trim().toLowerCase(),
    demoFanPassword: process.env.DEMO_FAN_PASSWORD || 'FanPass123!',
  };
}

export const config = loadConfig();
