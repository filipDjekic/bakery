import { afterEach, expect, it, vi } from 'vitest';
const transaction = vi.hoisted(() => vi.fn());
vi.mock('../../prisma/db.ts', () => ({
  db: {
    transaction,
    orm: {
      public: {
        Product: {
          select: () => ({ where: () => ({ first: async () => null }) }),
        },
      },
    },
  },
}));
import { createProduct } from './create-product';
import { ProductDomainError } from './product-mutation';
const image = {
  url: 'https://example.test/products/new.webp',
  pathname: 'products/new.webp',
  width: 600,
  height: 600,
};
const input = {
  name: 'Kifla',
  description: 'Opis',
  priceMinor: 29,
  categoryId: '11111111-1111-4111-8111-111111111111',
  sortOrder: 0,
  isActive: true,
  isAvailable: true,
  image,
};
afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});
it('cleans a newly uploaded image when a database transaction fails', async () => {
  const failure = new Error('PostgreSQL unavailable');
  transaction.mockRejectedValue(failure);
  const remove = vi.fn();
  await expect(
    createProduct(input, {
      authorize: async () => undefined,
      storage: { upload: vi.fn(), delete: remove },
    }),
  ).rejects.toBe(failure);
  expect(remove).toHaveBeenCalledExactlyOnceWith(image.pathname);
});
it('logs cleanup failure without masking the original database error', async () => {
  const failure = new Error('Database failure');
  transaction.mockRejectedValue(failure);
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  await expect(
    createProduct(input, {
      authorize: async () => undefined,
      storage: {
        upload: vi.fn(),
        delete: vi.fn().mockRejectedValue(new Error('Blob down')),
      },
    }),
  ).rejects.toBe(failure);
  expect(log).toHaveBeenCalledWith(
    expect.stringContaining('orphan'),
    expect.objectContaining({ pathname: image.pathname }),
  );
});
it('bounds slug collision retries and returns an understandable conflict', async () => {
  transaction.mockRejectedValue(
    new Error('product_slug_key', { cause: { code: '23505' } }),
  );
  const remove = vi.fn();
  await expect(
    createProduct(input, {
      authorize: async () => undefined,
      storage: { upload: vi.fn(), delete: remove },
    }),
  ).rejects.toMatchObject({
    code: 'DUPLICATE_SLUG',
  } satisfies Partial<ProductDomainError>);
  expect(transaction).toHaveBeenCalledTimes(32);
  expect(remove).toHaveBeenCalledExactlyOnceWith(image.pathname);
});
