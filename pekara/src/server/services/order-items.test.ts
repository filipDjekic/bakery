import { expect, it } from 'vitest';
import { prepareOrderItems } from './order-items';
import type { OrderProduct } from '../repositories/products';
const product: OrderProduct = {
  id: 'p',
  name: 'Hleb',
  unitLabel: null,
  priceMinor: 100,
  isActive: true,
  isAvailable: true,
  categoryIsActive: true,
};
it('builds immutable integer snapshots with legacy unit compatibility', () => {
  const result = prepareOrderItems(
    [
      {
        productId: 'p',
        quantity: 3,
        displayPriceMinor: 100,
        displayUnitLabel: 'komad',
      },
    ],
    [product],
  );
  expect(result).toEqual({
    snapshots: [
      {
        productId: 'p',
        productName: 'Hleb',
        unitLabel: null,
        unitPriceMinor: 100,
        quantity: 3,
        subtotalMinor: 300,
      },
    ],
    totalMinor: 300,
  });
  product.name = 'Changed';
  expect(result.snapshots[0]?.productName).toBe('Hleb');
  product.name = 'Hleb';
});
it('retains unavailable-first conflict ordering and includes simultaneous price changes', () => {
  expect(() =>
    prepareOrderItems(
      [
        { productId: 'p', quantity: 1, displayPriceMinor: 90 },
        { productId: 'missing', quantity: 1 },
      ],
      [product],
    ),
  ).toThrow(
    expect.objectContaining({
      code: 'PRODUCT_UNAVAILABLE',
      details: {
        items: [
          { productId: 'missing', productName: null },
          {
            productId: 'p',
            productName: 'Hleb',
            previousPriceMinor: 90,
            currentPriceMinor: 100,
          },
        ],
      },
    }),
  );
});
it.each([
  { ...product, isActive: false },
  { ...product, isAvailable: false },
  { ...product, categoryIsActive: false },
  { ...product, unitLabel: 'kg' },
])('rejects unavailable or changed-unit products: %j', (current) => {
  expect(() =>
    prepareOrderItems(
      [{ productId: 'p', quantity: 1, displayUnitLabel: null }],
      [current],
    ),
  ).toThrow(expect.objectContaining({ code: 'PRODUCT_UNAVAILABLE' }));
});
it('rejects order totals outside the database integer range', () => {
  expect(() =>
    prepareOrderItems(
      [{ productId: 'p', quantity: 2 }],
      [{ ...product, priceMinor: 2_147_483_647 }],
    ),
  ).toThrow(expect.objectContaining({ code: 'CONFLICT' }));
});
