import type { Varchar } from '@prisma/orm-postgres/target/codec-types';
import { getIntegrationDatabaseUrl } from '../../tests/helpers/db.ts';
import { db } from '../../src/prisma/db.ts';
getIntegrationDatabaseUrl();
const prefix = process.env.NAV_FIXTURE_PREFIX;
if (!prefix || !/^NAV-[a-f0-9]{8}$/.test(prefix))
  throw new Error('Invalid fixture prefix');
try {
  if (process.env.NAV_FIXTURE_CLEANUP === 'true') {
    const categories = await db.orm.public.Category.select('id')
      .where((c) => c.name.like(`${prefix}%`))
      .all();
    if (categories.length) {
      await db.orm.public.Product.where((p) =>
        p.categoryId.in(categories.map((c) => c.id)),
      ).deleteAll();
      await db.orm.public.Category.where((c) =>
        c.id.in(categories.map((c) => c.id)),
      ).deleteAll();
    }
    await db.orm.public.Order.where((o) =>
      o.orderNumber.like(`${prefix}%`),
    ).deleteAll();
  } else {
    const categories = await db.orm.public.Category.select('id').createAll(
      Array.from({ length: 23 }, (_, i) => ({
        name: `${prefix} Kategorija sa dugim nazivom ${i}` as Varchar<80>,
        slug: `${prefix.toLowerCase()}-${i}` as Varchar<100>,
        isActive: true,
        sortOrder: i,
      })),
    );
    await db.orm.public.Product.createAll(
      Array.from({ length: 43 }, (_, i) => ({
        categoryId: categories[0]!.id,
        name: `${prefix} Proizvod ${String(i).padStart(2, '0')}` as Varchar<120>,
        slug: `${prefix.toLowerCase()}-proizvod-${i}` as Varchar<140>,
        description: 'Test' as Varchar<1000>,
        priceMinor: 29,
        isActive: false,
        isAvailable: i % 2 === 0,
        sortOrder: i,
      })),
    );
    await db.orm.public.Order.createAll(
      Array.from({ length: 31 }, (_, i) => ({
        orderNumber: `${prefix}-${i}` as Varchar<32>,
        idempotencyKey: crypto.randomUUID(),
        payloadHash: prefix,
        customerName: `${prefix} Kupac` as Varchar<100>,
        customerPhone: '+381641234567' as Varchar<20>,
        pickupAt: new Date(Date.now() + 3600000).toISOString(),
        currencyCode: 'RSD' as Varchar<3>,
        subtotalMinor: 29,
        totalMinor: 29,
        status: 'NEW' as const,
      })),
    );
  }
} finally {
  await db.close();
}
