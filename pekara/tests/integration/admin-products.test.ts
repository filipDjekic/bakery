import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import type { Varchar } from '@prisma/orm-postgres/target/codec-types';

import { db } from '../../src/prisma/db.ts';
import { getAdminProducts } from '../../src/server/queries/admin-products.ts';
import { getPublicCatalog } from '../../src/server/queries/catalog.ts';
import type {
  BlobStorage,
  StoredProductImage,
} from '../../src/server/images/blob-storage.ts';
import { createProduct } from '../../src/server/services/create-product.ts';
import { ProductDomainError } from '../../src/server/services/product-mutation.ts';
import {
  deleteUnreferencedProductImage,
  replaceProductImage,
} from '../../src/server/services/replace-product-image.ts';
import {
  assertProductImageUpdateVersion,
  updateProduct,
} from '../../src/server/services/update-product.ts';
import { storeProductImage } from '../../src/server/images/upload-product-image.ts';
import sharp from 'sharp';
import { toggleProduct } from '../../src/server/services/toggle-product.ts';
import { updateCategory } from '../../src/server/services/categories.ts';
import { createIntegrationPool } from '../helpers/db.ts';

function varchar<N extends number>(value: string, maxLength: N): Varchar<N> {
  assert.ok(value.length <= maxLength);
  return value as Varchar<N>;
}
const run = crypto.randomUUID();
let activeCategoryId = '';
let inactiveCategoryId = '';
const productIds: string[] = [];
const authorize = async () => ({ role: 'ADMIN' });
const image: StoredProductImage = {
  url: `https://blob.example/${run}.png`,
  pathname: `products/${run}.png`,
  width: 1,
  height: 1,
};
const noopStorage: BlobStorage = {
  async upload() {
    throw new Error('unused');
  },
  async delete() {},
};

before(async () => {
  const active = await db.orm.public.Category.create({
    name: varchar(`Active ${run}`, 80),
    slug: varchar(`active-${run}`, 100),
    description: null,
    sortOrder: 0,
    isActive: true,
  });
  const inactive = await db.orm.public.Category.create({
    name: varchar(`Inactive ${run}`, 80),
    slug: varchar(`inactive-${run}`, 100),
    description: null,
    sortOrder: 0,
    isActive: false,
  });
  activeCategoryId = active.id;
  inactiveCategoryId = inactive.id;
});

after(async () => {
  if (productIds.length)
    await db.orm.public.Product.where((product) =>
      product.id.in(productIds),
    ).deleteAll();
  await db.orm.public.Category.where((category) =>
    category.id.in([activeCategoryId, inactiveCategoryId]),
  ).deleteAll();
  await db.close();
});

function input(overrides: Record<string, unknown> = {}) {
  return {
    name: `Product ${run}`,
    slug: `product-${run}`,
    description: 'Plain description',
    priceMinor: 25000,
    categoryId: activeCategoryId,
    sortOrder: 1,
    isActive: true,
    isAvailable: true,
    image,
    ...overrides,
  };
}

test('creates a product and admin list includes active and inactive records', async () => {
  const created = await createProduct(input(), { authorize });
  productIds.push(created.id);
  const inactive = await db.orm.public.Product.create({
    categoryId: inactiveCategoryId,
    name: varchar(`Old ${run}`, 120),
    slug: varchar(`old-${run}`, 140),
    description: varchar('Old product', 1000),
    priceMinor: 10000,
    imageUrl: null,
    imagePathname: null,
    imageWidth: null,
    imageHeight: null,
    isActive: false,
    isAvailable: false,
    sortOrder: 2,
  });
  productIds.push(inactive.id);
  const rows = await getAdminProducts(authorize);
  assert.ok(rows.some((row) => row.id === created.id && row.isActive));
  assert.ok(
    rows.some(
      (row) => row.id === inactive.id && !row.isActive && !row.categoryIsActive,
    ),
  );
});

test('persists every supported field, transliterates Cyrillic and exposes active creations publicly', async () => {
  const created = await createProduct(
    {
      ...input(),
      name: `Ђеврек Љути ${run}`,
      unitLabel: 'kilogram',
      allergenInfo: 'Sadrži susam.',
      sortOrder: -1,
      priceMinor: 29,
    },
    { authorize },
  );
  productIds.push(created.id);
  const stored = await db.orm.public.Product.where({ id: created.id }).first();
  assert.ok(stored);
  assert.match(stored.slug, /^djevrek-ljuti-/);
  assert.equal(stored.priceMinor, 29);
  assert.equal(stored.unitLabel, 'kilogram');
  assert.equal(stored.allergenInfo, 'Sadrži susam.');
  assert.equal(stored.imagePathname, image.pathname);
  assert.equal(
    (await getPublicCatalog()).categories
      .flatMap((c) => c.products)
      .some((p) => p.id === created.id),
    true,
  );
  await updateProduct(
    { ...input(), id: created.id, name: 'Drugo ime', isActive: false },
    authorize,
  );
  assert.equal(
    (await db.orm.public.Product.where({ id: created.id }).first())?.slug,
    created.slug,
  );
  assert.equal(
    (await getPublicCatalog()).categories
      .flatMap((c) => c.products)
      .some((p) => p.id === created.id),
    false,
  );
});

test('rejects inactive categories, duplicate slugs and active products without images', async () => {
  const deleted: string[] = [];
  const cleanupStorage: BlobStorage = {
    async upload() {
      throw new Error('unused');
    },
    async delete(pathname) {
      deleted.push(pathname);
    },
  };
  await assert.rejects(
    () =>
      createProduct(
        input({
          slug: `inactive-target-${run}`,
          categoryId: inactiveCategoryId,
          image: { ...image, pathname: `products/${crypto.randomUUID()}.webp` },
        }),
        { authorize, storage: cleanupStorage },
      ),
    (error: unknown) =>
      error instanceof ProductDomainError && error.code === 'INACTIVE_CATEGORY',
  );
  await assert.rejects(
    () =>
      createProduct(input({ image: null, slug: `no-image-${run}` }), {
        authorize,
        storage: noopStorage,
      }),
    (error: unknown) =>
      error instanceof ProductDomainError && error.code === 'IMAGE_REQUIRED',
  );
  const duplicate = await createProduct(
    { ...input(), slug: 'client-ignored' },
    { authorize, storage: cleanupStorage },
  );
  productIds.push(duplicate.id);
  assert.equal(duplicate.slug, `product-${run}-2`);
  assert.equal(deleted.length, 1);
  assert.notEqual(deleted[0], image.pathname);
});

test('updates price without changing slug or historical order item snapshots', async () => {
  const productId = productIds[0]!;
  const order = await db.orm.public.Order.create({
    orderNumber: varchar(`T81-${run.slice(0, 8)}`, 32),
    idempotencyKey: crypto.randomUUID(),
    payloadHash: run,
    status: 'NEW',
    customerName: varchar('Test customer', 100),
    customerPhone: varchar('+381641234567', 20),
    customerEmail: null,
    note: null,
    pickupAt: new Date(Date.now() + 86_400_000).toISOString(),
    currencyCode: varchar('RSD', 3),
    subtotalMinor: 25000,
    totalMinor: 25000,
    cancellationReason: null,
  });
  await db.orm.public.OrderItem.create({
    orderId: order.id,
    productId,
    productName: varchar(`Product ${run}`, 120),
    unitPriceMinor: 25000,
    quantity: 1,
    subtotalMinor: 25000,
  });
  await updateProduct(
    {
      ...input({ id: undefined, image: undefined }),
      id: productId,
      slug: 'ignored-new-slug',
      changeSlug: true,
      priceMinor: 30000,
    },
    authorize,
  );
  const updated = await db.orm.public.Product.select('slug', 'priceMinor')
    .where({ id: productId })
    .first();
  const snapshot = await db.orm.public.OrderItem.select(
    'unitPriceMinor',
    'productName',
  )
    .where({ orderId: order.id })
    .first();
  assert.equal(updated?.slug, `product-${run}`);
  assert.equal(updated?.priceMinor, 30000);
  assert.equal(snapshot?.unitPriceMinor, 25000);
  await db.orm.public.Order.where({ id: order.id }).delete();
});

test('image replacement preserves old reference on DB failure and cleans in the safe order', async () => {
  const deleted: string[] = [];
  const storage: BlobStorage = {
    async upload() {
      throw new Error('unused');
    },
    async delete(pathname) {
      deleted.push(pathname);
    },
  };
  await assert.rejects(
    () =>
      replaceProductImage({
        storage,
        upload: async () => ({ ...image, pathname: 'products/new.png' }),
        updateDatabase: async () => {
          throw new Error('db failed');
        },
      }),
    /db failed/,
  );
  assert.deepEqual(deleted, ['products/new.png']);
  deleted.length = 0;
  const value = await replaceProductImage({
    storage,
    upload: async () => ({ ...image, pathname: 'products/new.png' }),
    updateDatabase: async () => ({
      value: 'ok',
      oldPathname: 'products/old.png',
    }),
  });
  assert.equal(value, 'ok');
  assert.deepEqual(deleted, ['products/old.png']);
});

test('inactive parent rejects activation through editing and quick toggles', async () => {
  const product = await createProduct(
    input({ isActive: false, name: `Concurrent ${crypto.randomUUID()}` }),
    { authorize },
  );
  productIds.push(product.id);
  await db.orm.public.Product.where({ id: product.id }).updateAll({
    categoryId: inactiveCategoryId,
  });
  const current = (await db.orm.public.Product.where({
    id: product.id,
  }).first())!;
  await assert.rejects(
    updateProduct(
      {
        ...input(),
        id: product.id,
        categoryId: inactiveCategoryId,
        expectedUpdatedAt: current.updatedAt,
      },
      authorize,
    ),
    (e) => e instanceof ProductDomainError && e.code === 'INACTIVE_CATEGORY',
  );
  for (const field of ['isActive', 'isAvailable'] as const)
    await assert.rejects(
      toggleProduct(
        {
          id: product.id,
          field,
          value: true,
          expectedUpdatedAt: current.updatedAt,
        },
        authorize,
      ),
      (e) => e instanceof ProductDomainError && e.code === 'INACTIVE_CATEGORY',
    );
  assert.equal(
    (await db.orm.public.Product.where({ id: product.id }).first())?.isActive,
    false,
  );
});
test('simultaneous product edits and quick toggles reject stale versions', async () => {
  const product = await createProduct(
    input({ name: `Concurrent ${crypto.randomUUID()}` }),
    { authorize },
  );
  productIds.push(product.id);
  const current = (await db.orm.public.Product.where({
    id: product.id,
  }).first())!;
  const results = await Promise.allSettled([
    updateProduct(
      {
        ...input(),
        id: product.id,
        priceMinor: 111,
        expectedUpdatedAt: current.updatedAt,
      },
      authorize,
    ),
    updateProduct(
      {
        ...input(),
        id: product.id,
        priceMinor: 222,
        expectedUpdatedAt: current.updatedAt,
      },
      authorize,
    ),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(
    results.filter(
      (r) =>
        r.status === 'rejected' &&
        r.reason instanceof ProductDomainError &&
        r.reason.code === 'CONFLICT',
    ).length,
    1,
  );
  await assert.rejects(
    toggleProduct(
      {
        id: product.id,
        field: 'isActive',
        value: false,
        expectedUpdatedAt: current.updatedAt,
      },
      authorize,
    ),
    (e) => e instanceof ProductDomainError && e.code === 'CONFLICT',
  );
  assert.equal(
    (await db.orm.public.Product.where({ id: product.id }).first())?.slug,
    product.slug,
  );
});
test('concurrent image replacements keep the winning reference and clean the losing upload', async () => {
  const product = await createProduct(
    input({
      name: `Concurrent ${crypto.randomUUID()}`,
      image: { ...image, pathname: `products/${crypto.randomUUID()}.webp` },
    }),
    { authorize },
  );
  productIds.push(product.id);
  const current = (await db.orm.public.Product.where({
    id: product.id,
  }).first())!;
  const removed: string[] = [];
  const storage: BlobStorage = {
    ...noopStorage,
    delete: async (path) => {
      removed.push(path);
    },
  };
  const images = [
    { ...image, pathname: `products/${crypto.randomUUID()}.png` },
    { ...image, pathname: `products/${crypto.randomUUID()}.png` },
  ];
  const results = await Promise.allSettled(
    images.map((upload) =>
      replaceProductImage({
        upload: async () => upload,
        storage,
        updateDatabase: async (next) => {
          const value = await updateProduct(
            {
              ...input(),
              id: product.id,
              image: next,
              expectedUpdatedAt: current.updatedAt,
            },
            authorize,
          );
          return { value, oldPathname: value.oldImagePathname };
        },
      }),
    ),
  );
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const saved = (await db.orm.public.Product.where({
    id: product.id,
  }).first())!;
  assert.ok(images.some((image) => image.pathname === saved.imagePathname));
  assert.equal(removed.includes(saved.imagePathname!), false);
  assert.ok(removed.includes(current.imagePathname!));
  assert.ok(
    removed.includes(
      images.find((image) => image.pathname !== saved.imagePathname)!.pathname,
    ),
  );
});

test('server-side image pipeline persists optimized references, preserves unchanged images and removes only unreferenced objects', async () => {
  const objects = new Set<string>();
  const deleted: string[] = [];
  const storage: BlobStorage = {
    async upload(pathname, bytes, contentType) {
      assert.equal(contentType, 'image/webp');
      assert.equal((await sharp(bytes).metadata()).format, 'webp');
      objects.add(pathname);
      return {
        pathname,
        url: `https://test.public.blob.vercel-storage.com/${pathname}`,
      };
    },
    async delete(pathname) {
      objects.delete(pathname);
      deleted.push(pathname);
    },
  };
  const bytes = await sharp({
    create: {
      width: 80,
      height: 40,
      channels: 4,
      background: { r: 20, g: 30, b: 40, alpha: 0.5 },
    },
  })
    .png()
    .toBuffer();
  const upload = () =>
    storeProductImage(
      new File([bytes], 'original.png', { type: 'image/png' }),
      { authorize, storage },
    );
  const first = await upload();
  const created = await createProduct(
    input({ name: `Pipeline ${crypto.randomUUID()}`, image: first }),
    { authorize, storage },
  );
  productIds.push(created.id);
  const row = () => db.orm.public.Product.where({ id: created.id }).first();
  let current = (await row())!;
  assert.equal(current.imageUrl, first.url);
  assert.equal(current.imagePathname, first.pathname);
  assert.equal(current.imageWidth, 80);
  await deleteUnreferencedProductImage(first.pathname, storage);
  assert.equal(deleted.length, 0);
  await updateProduct(
    {
      ...input(),
      id: created.id,
      image: undefined,
      priceMinor: 99,
      expectedUpdatedAt: current.updatedAt,
    },
    authorize,
  );
  current = (await row())!;
  assert.equal(current.imageUrl, first.url);
  assert.equal(current.imagePathname, first.pathname);
  await assert.rejects(
    assertProductImageUpdateVersion(created.id, new Date(0).toISOString()),
    (e) => e instanceof ProductDomainError && e.code === 'CONFLICT',
  );
  await assertProductImageUpdateVersion(created.id, current.updatedAt);
  await replaceProductImage({
    upload,
    storage,
    updateDatabase: async (image) => {
      const value = await updateProduct(
        {
          ...input(),
          id: created.id,
          expectedUpdatedAt: current.updatedAt,
          image,
        },
        authorize,
      );
      return { value, oldPathname: value.oldImagePathname };
    },
  });
  assert.equal(objects.has(first.pathname), false);
  current = (await row())!;
  assert.ok(objects.has(current.imagePathname!));
  const removed = await updateProduct(
    {
      ...input(),
      id: created.id,
      expectedUpdatedAt: current.updatedAt,
      image: null,
      isActive: false,
    },
    authorize,
  );
  await deleteUnreferencedProductImage(removed.oldImagePathname!, storage);
  assert.equal((await row())!.imageUrl, null);
  assert.equal(objects.size, 0);
  const failed = await upload();
  await assert.rejects(
    createProduct(input({ categoryId: crypto.randomUUID(), image: failed }), {
      authorize,
      storage,
    }),
    ProductDomainError,
  );
  assert.equal(objects.has(failed.pathname), false);
});
test('category version conflicts and deactivation serialize against product activation', async () => {
  const product = await createProduct(
    input({ isActive: false, name: `Concurrent ${crypto.randomUUID()}` }),
    { authorize },
  );
  productIds.push(product.id);
  const category = (await db.orm.public.Category.where({
    id: activeCategoryId,
  }).first())!;
  const values = {
    id: category.id,
    name: category.name,
    description: 'Test',
    sortOrder: 0,
    isActive: true,
    confirmDeactivation: false,
    expectedUpdatedAt: category.updatedAt,
  };
  const results = await Promise.allSettled([
    updateCategory({ ...values, sortOrder: 1 }, authorize),
    updateCategory({ ...values, sortOrder: 2 }, authorize),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const pool = createIntegrationPool();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM "category" WHERE id=$1 FOR UPDATE', [
      activeCategoryId,
    ]);
    const current = (await db.orm.public.Product.where({
      id: product.id,
    }).first())!;
    const activating = toggleProduct(
      {
        id: product.id,
        field: 'isActive',
        value: true,
        expectedUpdatedAt: current.updatedAt,
      },
      authorize,
    );
    const outcome = activating.then(
      () => null,
      (error) => error,
    );
    await client.query('UPDATE "category" SET "isActive"=false WHERE id=$1', [
      activeCategoryId,
    ]);
    await client.query('COMMIT');
    const error = await outcome;
    assert.ok(
      error instanceof ProductDomainError && error.code === 'INACTIVE_CATEGORY',
    );
    assert.equal(
      (await db.orm.public.Product.where({ id: product.id }).first())?.isActive,
      false,
    );
  } finally {
    await client.query('ROLLBACK');
    await client.query('UPDATE "category" SET "isActive"=true WHERE id=$1', [
      activeCategoryId,
    ]);
    client.release();
    await pool.end();
  }
});
