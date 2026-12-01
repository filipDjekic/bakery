import { expect, it } from 'vitest';
import { databaseErrorCode, isUniqueConstraintError } from './constraint-error';

it('recognizes wrapped and direct PostgreSQL errors and matches exact structured constraints', () => {
  expect(
    isUniqueConstraintError(
      new Error('order_idempotencyKey_key', { cause: { code: '23505' } }),
      'order_idempotencyKey_key',
    ),
  ).toBe(true);
  const direct = Object.assign(new Error('SQL failed'), {
    code: '23505',
    constraint: 'product_slug_key',
  });
  expect(isUniqueConstraintError(direct, 'product_slug_key')).toBe(true);
  expect(isUniqueConstraintError(direct, 'category_slug_key')).toBe(false);
  expect(
    isUniqueConstraintError(
      new Error('product_slug_key', { cause: { code: '23503' } }),
      'product_slug_key',
    ),
  ).toBe(false);
  expect(isUniqueConstraintError('product_slug_key', 'product_slug_key')).toBe(
    false,
  );
  expect(
    databaseErrorCode(new Error('offline', { cause: { code: 'P1001' } })),
  ).toBe('P1001');
});
