import assert from 'node:assert/strict';
import test from 'node:test';
import { Client } from 'pg';
import { createAuthPrisma } from '../../src/server/auth/prisma.ts';
import { getIntegrationDatabaseUrl } from '../helpers/db.ts';

test('auth timestamps preserve actual instants even with non-UTC database defaults and URL options', async () => {
  const databaseUrl = getIntegrationDatabaseUrl();
  const configuredUrl = new URL(databaseUrl);
  configuredUrl.searchParams.set(
    'options',
    '-c TimeZone=Europe/Belgrade -c statement_timeout=5000',
  );
  const prisma = createAuthPrisma(configuredUrl.toString());
  const sql = new Client({ connectionString: databaseUrl });
  const userId = crypto.randomUUID();
  const instant = new Date('2026-07-01T00:30:00.123Z');
  try {
    await sql.connect();
    const settings = await prisma.$queryRaw<
      Array<{ timezone: string; timeout: string }>
    >`
      SELECT current_setting('TimeZone') AS timezone, current_setting('statement_timeout') AS timeout
    `;
    assert.equal(settings[0].timezone, 'UTC');
    assert.equal(settings[0].timeout, '5s');
    await prisma.user.create({
      data: {
        id: userId,
        name: 'Timestamp regression',
        email: `${userId}@example.test`,
        createdAt: instant,
        updatedAt: instant,
      },
    });
    // A Prisma-only round trip hides the symmetric read/write offset bug.
    const stored = await sql.query<{ createdAt: Date }>(
      'SELECT "createdAt" FROM "user" WHERE id=$1',
      [userId],
    );
    assert.equal(stored.rows[0].createdAt.toISOString(), instant.toISOString());
    const winter = new Date('2026-12-01T00:30:00.456Z');
    await sql.query('UPDATE "user" SET "updatedAt"=$1 WHERE id=$2', [
      winter,
      userId,
    ]);
    const read = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    assert.equal(read.updatedAt.toISOString(), winter.toISOString());
  } finally {
    await sql.query('DELETE FROM "user" WHERE id=$1', [userId]);
    await Promise.allSettled([sql.end(), prisma.$disconnect()]);
  }
});
