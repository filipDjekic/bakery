export const NOTIFICATION_LIMITS = {
  maximumAttempts: 5,
  leaseMs: 30_000,
  providerRetryWindowMs: 23 * 60 * 60 * 1000,
} as const;

type Delivery = {
  status: string;
  attempts: number;
  createdAt: string;
  leaseUntil: string | null;
  payload: string | null;
};
type Decision =
  | { kind: 'skip' }
  | { kind: 'send' }
  | {
      kind: 'fail';
      code:
        | 'EMAIL_REVIEW_REQUIRED'
        | 'EMAIL_ATTEMPTS_EXHAUSTED'
        | 'EMAIL_ORIGINAL_PAYLOAD_UNAVAILABLE';
    };

/** Shared by staff retries and cron. Active leases always fence other workers. */
export function notificationDecision(
  row: Delivery,
  now = Date.now(),
): Decision {
  if (
    row.status === 'SENT' ||
    row.status === 'SKIPPED' ||
    (row.status === 'SENDING' &&
      row.leaseUntil &&
      Date.parse(row.leaseUntil) > now)
  )
    return { kind: 'skip' };
  if (
    row.attempts > 0 &&
    now - Date.parse(row.createdAt) > NOTIFICATION_LIMITS.providerRetryWindowMs
  )
    return { kind: 'fail', code: 'EMAIL_REVIEW_REQUIRED' };
  if (!row.payload)
    return { kind: 'fail', code: 'EMAIL_ORIGINAL_PAYLOAD_UNAVAILABLE' };
  if (row.attempts >= NOTIFICATION_LIMITS.maximumAttempts)
    return { kind: 'fail', code: 'EMAIL_ATTEMPTS_EXHAUSTED' };
  return { kind: 'send' };
}

export function notificationBackoffMs(attempts: number) {
  return Math.min(3600, 60 * 2 ** attempts) * 1000;
}
