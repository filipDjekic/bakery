import 'server-only';

import { DateTime } from 'luxon';

import {
  recordOrderNotifications,
  deliverOrderNotifications,
} from '../email/delivery-tracking.ts';
import { safeError } from '../logging/logger.ts';

import { db } from '../../prisma/db.ts';
import { lockOrderInputs } from '../repositories/order-locks.ts';

import { ORDER_LIMITS } from '../../config/limits.ts';
import { generateOrderNumber } from '../../lib/order-number.ts';
import { createCheckoutPayloadHash } from '../../lib/payload-hash.ts';
import type { OrderConfirmationDto } from '../../types/order.ts';
import {
  checkoutRequestSchema,
  type CheckoutRequest,
} from '../../validation/checkout.ts';
import { sendBakeryNewOrder } from '../email/send-bakery-new-order.ts';
import { sendCustomerOrderConfirmation } from '../email/send-customer-order-confirmation.ts';
import { getPickupBakerySettings } from '../repositories/bakery-settings.ts';
import { isOrderNumberConflict, persistOrder } from '../repositories/orders.ts';
import { getProductsForOrder } from '../repositories/products.ts';
import { validateOrderPickup } from './order-pickup.ts';
import { prepareOrderItems } from './order-items.ts';

import { OrderDomainError } from '../errors/order-domain-error.ts';
export { OrderDomainError } from '../errors/order-domain-error.ts';

type CreateOrderOptions = {
  now?: DateTime | (() => DateTime);
  payloadHash?: string;
  scheduleNotifications?: (callback: () => Promise<void>) => void;
  notifications?: {
    sendCustomer: typeof sendCustomerOrderConfirmation;
    sendBakery: typeof sendBakeryNewOrder;
  };
};

export async function createOrder(
  input: unknown,
  {
    now = () => DateTime.utc(),
    payloadHash,
    scheduleNotifications,
    notifications = {
      sendCustomer: sendCustomerOrderConfirmation,
      sendBakery: sendBakeryNewOrder,
    },
  }: CreateOrderOptions = {},
): Promise<OrderConfirmationDto> {
  const parsed = checkoutRequestSchema.safeParse(input);

  if (!parsed.success) {
    throw new OrderDomainError(
      'VALIDATION_ERROR',
      'Podaci porudžbine nisu validni.',
      parsed.error.issues,
    );
  }

  const request: CheckoutRequest = parsed.data;
  const canonicalHash = payloadHash ?? createCheckoutPayloadHash(request);

  for (
    let attempt = 0;
    attempt < ORDER_LIMITS.orderNumberAttempts;
    attempt += 1
  ) {
    try {
      const { confirmation, emailData } = await db.transaction(async (tx) => {
        await lockOrderInputs(
          tx,
          request.items.map((item) => item.productId),
        );
        // Validate against the time after lock waits, not request arrival time.
        const currentTime = typeof now === 'function' ? now() : now;
        const settings = await getPickupBakerySettings(tx);

        const pickupInstant = await validateOrderPickup(
          request.pickupAt,
          settings,
          tx,
          currentTime,
        );

        const products = await getProductsForOrder(
          request.items.map((item) => item.productId),
          tx,
        );
        const { snapshots, totalMinor } = prepareOrderItems(
          request.items,
          products,
        );

        const confirmation = await persistOrder(
          {
            orderNumber: generateOrderNumber(currentTime, settings.timezone),
            idempotencyKey: request.idempotencyKey,
            payloadHash: canonicalHash,
            customerName: request.customerName,
            customerPhone: request.customerPhone,
            customerEmail: request.customerEmail,
            note: request.note,
            pickupAt: pickupInstant,
            currencyCode: settings.currencyCode,
            totalMinor,
            items: snapshots,
          },
          tx,
        );
        const emailData = {
          orderId: confirmation.orderId,
          orderNumber: confirmation.orderNumber,
          customerName: request.customerName,
          customerEmail: request.customerEmail,
          pickupAt: confirmation.pickupAt,
          totalMinor: confirmation.totalMinor,
          currencyCode: confirmation.currencyCode,
          timezone: settings.timezone,
          items: snapshots,
          bakery: {
            name: settings.bakeryName,
            address: settings.address,
            phone: settings.phone,
            notificationEmail: settings.notificationEmail,
          },
        };
        await recordOrderNotifications(tx, emailData);
        return { confirmation, emailData };
      });
      const deliver = () => deliverOrderNotifications(emailData, notifications);
      if (scheduleNotifications) {
        try {
          scheduleNotifications(deliver);
        } catch {
          safeError({
            event: 'email.scheduling.failed',
            orderId: confirmation.orderId,
          });
        }
      } else {
        await deliver();
      }
      return confirmation;
    } catch (error) {
      if (
        !isOrderNumberConflict(error) ||
        attempt === ORDER_LIMITS.orderNumberAttempts - 1
      ) {
        throw error;
      }
    }
  }

  throw new Error('Order number retry loop completed unexpectedly.');
}
