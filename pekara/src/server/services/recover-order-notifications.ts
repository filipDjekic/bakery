import 'server-only';
import {
  notificationDecision,
  notificationBackoffMs,
} from '../email/notification-policy.ts';
import { db } from '../../prisma/db.ts';
import type { Varchar } from '@prisma/orm-postgres/target/codec-types';
import {
  deliverOrderNotifications,
  type OrderSenders,
} from '../email/delivery-tracking.ts';

/** Bounded recovery with backoff. Rows outside the provider retention window
 * require staff review: an old ambiguous send cannot be deduplicated safely. */
export async function recoverOrderNotifications(
  now = new Date(),
  senders?: OrderSenders,
  deadline = Date.now() + 20_000,
) {
  if (Date.now() >= deadline) return { recovered: 0, scanned: 0 };
  const query = db.orm.public.OrderNotificationDelivery.where((row) =>
    row.status.in(['PENDING', 'SENDING', 'FAILED']),
  ).where((row) =>
    row.updatedAt.lt(new Date(now.getTime() - 60_000).toISOString()),
  );
  const groups = await Promise.all([
    query
      .where({ lastErrorCode: null })
      .orderBy((row) => row.updatedAt.asc())
      .limit(50)
      .all(),
    query
      .where({ lastErrorCode: 'EMAIL_DELIVERY_FAILED' as Varchar<80> })
      .orderBy((row) => row.updatedAt.asc())
      .limit(50)
      .all(),
  ]);
  const rows = groups.flat();
  let recovered = 0;
  for (const row of rows) {
    if (Date.now() >= deadline) break;
    const decision = notificationDecision(row, now.getTime());
    if (decision.kind === 'skip') continue;
    if (
      decision.kind === 'send' &&
      now.getTime() - Date.parse(row.updatedAt) <
        notificationBackoffMs(row.attempts)
    )
      continue;
    // Only this eligible delivery may be retried. A sibling can still be in backoff.
    await deliverOrderNotifications({ orderId: row.orderId }, senders, {
      deadline,
      deliveryIds: [row.id],
    });
    if (decision.kind === 'fail') continue;
    recovered++;
  }
  return { recovered, scanned: rows.length };
}
