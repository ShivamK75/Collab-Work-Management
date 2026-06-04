import { Prisma, PrismaClient } from '@prisma/client';
import config from './env';

export type PrismaTx = Prisma.TransactionClient;

function formatDatabaseTarget(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    const database = url.pathname.replace(/^\//, '') || 'postgres';
    const port = url.port || '5432';
    return `${url.hostname}:${port}/${database}`;
  } catch {
    return 'configured database';
  }
}

const prisma = new PrismaClient({
  log: config.nodeEnv === 'development' ? ['error', 'warn'] : ['error'],
});

async function verifyDatabaseConnection(): Promise<void> {
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log(`PostgreSQL connected to ${formatDatabaseTarget(config.databaseUrl)}`);
  } catch (err) {
    const message =
      err instanceof Error && err.message
        ? err.message
        : err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : String(err);
    console.error('PostgreSQL connection failed:', message || 'unknown error');
    throw err;
  }
}

async function withTransaction<T>(fn: (tx: PrismaTx) => Promise<T>): Promise<T> {
  return prisma.$transaction(fn);
}

async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}

export { prisma, withTransaction, verifyDatabaseConnection, disconnectDatabase };
