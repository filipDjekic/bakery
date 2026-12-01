import { expect, it } from 'vitest';
import {
  notificationDecision,
  notificationBackoffMs,
  NOTIFICATION_LIMITS,
} from './notification-policy';
const now = Date.parse('2026-12-01T12:00:00Z');
const row = {
  status: 'PENDING',
  attempts: 0,
  createdAt: new Date(now).toISOString(),
  leaseUntil: null as string | null,
  payload: 'frozen payload',
};
it('shares terminal, lease, retry-window and exhaustion rules across retry paths', () => {
  expect(notificationDecision(row, now)).toEqual({ kind: 'send' });
  for (const status of ['SENT', 'SKIPPED'])
    expect(notificationDecision({ ...row, status }, now)).toEqual({
      kind: 'skip',
    });
  const expired = {
    ...row,
    status: 'SENDING',
    attempts: 5,
    createdAt: new Date(
      now - NOTIFICATION_LIMITS.providerRetryWindowMs - 1,
    ).toISOString(),
    leaseUntil: new Date(now + 1).toISOString(),
  };
  expect(notificationDecision(expired, now)).toEqual({ kind: 'skip' });
  expect(notificationDecision(expired, now + 1)).toEqual({
    kind: 'fail',
    code: 'EMAIL_REVIEW_REQUIRED',
  });
  expect(notificationDecision({ ...row, attempts: 5 }, now)).toEqual({
    kind: 'fail',
    code: 'EMAIL_ATTEMPTS_EXHAUSTED',
  });
  expect(notificationDecision({ ...row, payload: null }, now)).toEqual({
    kind: 'fail',
    code: 'EMAIL_ORIGINAL_PAYLOAD_UNAVAILABLE',
  });
  expect(
    notificationDecision({ ...expired, attempts: 0, leaseUntil: null }, now),
  ).toEqual({ kind: 'send' });
  expect(notificationBackoffMs(0)).toBe(60_000);
  expect(notificationBackoffMs(5)).toBe(1_920_000);
  expect(notificationBackoffMs(20)).toBe(3_600_000);
});
