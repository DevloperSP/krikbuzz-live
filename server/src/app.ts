import fs from 'node:fs';
import http, { type Server as HttpServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express, { type Express } from 'express';
import { AppConfig } from './config/env.js';
import { createDatabase, Database } from './db/index.js';
import { seedDatabase } from './db/seed.js';
import { createPubSub, PubSubAdapter } from './realtime/pubsub.js';
import { PushService } from './realtime/pushService.js';
import { LlmClient } from './ai/llm.js';
import { MatchService } from './cricket/matchService.js';
import { BallSimulator } from './cricket/simulator.js';
import { WsHub } from './realtime/wsHub.js';
import { createAuthRouter } from './routes/auth.js';
import { createMatchesRouter } from './routes/matches.js';
import { createPredictionsRouter } from './routes/predictions.js';
import { createChatRouter } from './routes/chat.js';
import { createAskRouter } from './routes/ask.js';
import { createPushRouter } from './routes/push.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface RunningServer {
  app: Express;
  httpServer: HttpServer;
  db: Database;
  pubsub: PubSubAdapter;
  wsHub: WsHub;
  matchService: MatchService;
  simulator: BallSimulator;
  port: number;
  close: () => Promise<void>;
}

export async function createServerApp(
  cfg: AppConfig,
  overrides?: {
    pgliteDir?: string;
    startSimulator?: boolean;
    port?: number;
  },
): Promise<RunningServer> {
  const db = await createDatabase({
    databaseUrl: cfg.databaseUrl,
    pgliteDir: overrides?.pgliteDir,
  });

  await seedDatabase(db, cfg);

  const pubsub = await createPubSub(cfg.redisUrl);
  const llm = new LlmClient(cfg);
  const push = new PushService(db, cfg);
  const matchService = new MatchService(db, pubsub, llm, push);
  const simulator = new BallSimulator(matchService, pubsub, cfg.simulatorIntervalMs);

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: '512kb' }));

  // Required exact contract endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.get('/api/health/details', (_req, res) => {
    res.json({
      status: 'ok',
      db: db.kind,
      pubsub: pubsub.kind,
      llmProvider: llm.activeProviderName(),
      llmProviders: llm.configuredProviders(),
      wsClients: wsHub.getClientCount(),
      simulatorPaused: simulator.isPaused(),
    });
  });

  app.use('/api/auth', createAuthRouter(db, cfg.jwtSecret));
  app.use('/api/matches', createMatchesRouter(matchService, simulator, cfg.jwtSecret));
  app.use('/api/matches', createPredictionsRouter(db, matchService, cfg.jwtSecret));
  app.use('/api/matches', createChatRouter(db, matchService, pubsub, llm, cfg.jwtSecret));
  app.use('/api/matches', createAskRouter(matchService, llm));
  app.use('/api/push', createPushRouter(push));

  // Unknown API endpoints always return JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  // Serve built React PWA client from single origin
  const clientDistDir = path.resolve(__dirname, '../../client/dist');
  if (fs.existsSync(clientDistDir)) {
    app.get('/sw.js', (_req, res, next) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      next();
    });
    app.use(express.static(clientDistDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  const wsHub = new WsHub(httpServer, matchService, pubsub);
  matchService.setHasViewersCheck((id) => wsHub.getClientCount(id) > 0);

  const shouldStartSim = overrides?.startSimulator ?? cfg.simulatorEnabled;
  if (shouldStartSim) {
    simulator.start();
  }

  const listenPort = overrides?.port ?? cfg.port;
  await new Promise<void>((resolve) => {
    httpServer.listen(listenPort, () => resolve());
  });

  const addr = httpServer.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : listenPort;

  return {
    app,
    httpServer,
    db,
    pubsub,
    wsHub,
    matchService,
    simulator,
    port: actualPort,
    close: async () => {
      simulator.stop();
      await wsHub.close();
      await pubsub.close();
      await new Promise<void>((resolve, reject) => {
        httpServer.close((err) => (err ? reject(err) : resolve()));
      });
      await db.close();
    },
  };
}
