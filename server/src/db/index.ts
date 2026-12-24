import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { PGlite } from '@electric-sql/pglite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount?: number | null;
}

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<QueryResult<T>>;
}

export interface Database extends DbExecutor {
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
  kind: 'postgres' | 'pglite';
}

export async function createDatabase(options?: {
  databaseUrl?: string;
  pgliteDir?: string;
}): Promise<Database> {
  const databaseUrl = options?.databaseUrl?.trim();

  if (databaseUrl) {
    const needsSsl =
      !databaseUrl.includes('localhost') &&
      !databaseUrl.includes('127.0.0.1') &&
      !databaseUrl.includes('sslmode=disable');

    const pool = new Pool({
      connectionString: databaseUrl,
      max: 20,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });

    const db: Database = {
      kind: 'postgres',
      async query<T = Record<string, unknown>>(sql: string, params?: unknown[]) {
        const res = await pool.query(sql, params);
        return { rows: res.rows as T[], rowCount: res.rowCount };
      },
      async exec(sql: string) {
        await pool.query(sql);
      },
      async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          const tx: DbExecutor = {
            async query<R = Record<string, unknown>>(sql: string, params?: unknown[]) {
              const res = await client.query(sql, params);
              return { rows: res.rows as R[], rowCount: res.rowCount };
            },
          };
          const result = await fn(tx);
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      },
      async close() {
        await pool.end();
      },
    };

    await runMigrations(db);
    return db;
  }

  // Local dev / test fallback using embedded PGlite (100% PostgreSQL SQL compatible)
  const targetDir = options?.pgliteDir ?? path.resolve(__dirname, '../../../.pglite-data');
  if (targetDir !== 'memory://') {
    fs.mkdirSync(targetDir, { recursive: true });
  }
  const pgLite = new PGlite(targetDir);
  await pgLite.waitReady;

  const db: Database = {
    kind: 'pglite',
    async query<T = Record<string, unknown>>(sql: string, params?: unknown[]) {
      const res = await pgLite.query<T>(sql, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string) {
      await pgLite.exec(sql);
    },
    async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
      return pgLite.transaction(async (txClient) => {
        const tx: DbExecutor = {
          async query<R = Record<string, unknown>>(sql: string, params?: unknown[]) {
            const res = await txClient.query<R>(sql, params);
            return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
          },
        };
        return fn(tx);
      });
    },
    async close() {
      await pgLite.close();
    },
  };

  await runMigrations(db);
  return db;
}

async function runMigrations(db: Database): Promise<void> {
  const distSchema = path.join(__dirname, 'schema.sql');
  const srcSchema = path.resolve(__dirname, '../../src/db/schema.sql');
  const schemaPath = fs.existsSync(distSchema) ? distSchema : srcSchema;
  const schemaSql = fs.readFileSync(schemaPath, 'utf-8');
  await db.exec(schemaSql);
}
