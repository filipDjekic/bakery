// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import {
  readPendingSubmission,
  writePendingSubmission,
  type PendingSubmission,
} from './pending-submission';
const submission: PendingSubmission = {
  request: {
    idempotencyKey: '11111111-1111-4111-8111-111111111111',
    customerName: 'A',
    customerPhone: '+381641234567',
    pickupAt: '2026-09-16T12:00:00.000Z',
    items: [
      {
        productId: '22222222-2222-4222-8222-222222222222',
        quantity: 2,
        displayPriceMinor: 100,
        displayUnitLabel: 'kg',
      },
    ],
  },
  pickupDate: '2026-09-16',
  items: [
    {
      productId: '22222222-2222-4222-8222-222222222222',
      name: 'Hleb',
      quantity: 2,
      displayPriceMinor: 100,
      imageUrl: null,
      unitLabel: 'kg',
    },
  ],
};
beforeEach(() => window.sessionStorage.clear());
it('keeps expired submissions recoverable with their original request and unit snapshot', () => {
  writePendingSubmission(submission);
  expect(readPendingSubmission()).toEqual(submission);
});
it.each([
  { quantity: 21 },
  { displayPriceMinor: Number.MAX_SAFE_INTEGER },
  { unitLabel: 'gram' },
])(
  'rejects inconsistent recovery carts and removes invalid storage: %j',
  (change) => {
    writePendingSubmission({
      ...submission,
      items: submission.items.map((item) => ({ ...item, ...change })),
    });
    expect(readPendingSubmission()).toBeNull();
    expect(window.sessionStorage.getItem('bakery:checkout-pending')).toBeNull();
  },
);
it('cleans malformed JSON without preventing future valid recovery', () => {
  window.sessionStorage.setItem('bakery:checkout-pending', '{bad');
  expect(readPendingSubmission()).toBeNull();
  writePendingSubmission(submission);
  expect(readPendingSubmission()).toEqual(submission);
});
