import 'server-only';

import { PrismaPg } from '@prisma/adapter-pg';

import { PrismaClient } from '../../generated/prisma/client.ts';

const globalForAuthPrisma = globalThis as unknown as {
  authPrisma?: PrismaClient;
};

export function createAuthPrisma(
  databaseUrl = process.env.DATABASE_URL,
): PrismaClient {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is not configured.');
  }

  // adapter-pg 7 serializes DateTime without an offset and normalizes reads to
  // UTC. A non-UTC PostgreSQL session therefore shifts the actual stored instant
  // and can make an expired session appear valid. Pin every connection at startup,
  // including URLs with existing provider options, without a per-query SET.
  const connectionUrl = new URL(databaseUrl);
  const existingOptions = connectionUrl.searchParams.get('options');
  connectionUrl.searchParams.set(
    'options',
    [existingOptions, '-c TimeZone=UTC'].filter(Boolean).join(' '),
  );

  return new PrismaClient({
    adapter: new PrismaPg({
      connectionString: connectionUrl.toString(),
      max: 5,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 10000,
    }),
  });
}

export const authPrisma = globalForAuthPrisma.authPrisma ?? createAuthPrisma();

if (process.env.NODE_ENV !== 'production') {
  globalForAuthPrisma.authPrisma = authPrisma;
}
