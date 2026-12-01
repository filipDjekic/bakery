import { z } from 'zod';
import { ORDER_ERROR_CODES, PUBLIC_ORDER_STATUSES } from '../types/order.ts';

export const orderConfirmationSchema = z.object({
  orderId: z.string().uuid(),
  orderNumber: z.string().min(1),
  status: z.enum(PUBLIC_ORDER_STATUSES),
  pickupAt: z.iso.datetime({ offset: true }),
  totalMinor: z.number().int().nonnegative(),
  currencyCode: z.string().length(3),
});

export const orderErrorResponseSchema = z.object({
  requestId: z.string(),
  error: z.object({
    code: z.enum(ORDER_ERROR_CODES),
    message: z.string(),
    details: z
      .object({
        items: z.array(
          z.object({
            productId: z.string(),
            productName: z.string().nullable(),
            previousPriceMinor: z.number().int().nonnegative().optional(),
            currentPriceMinor: z.number().int().nonnegative().optional(),
          }),
        ),
      })
      .optional(),
  }),
});

const pickupSlotSchema = z.object({
  value: z.iso.datetime({ offset: true }),
  label: z.string(),
});
export const pickupSlotsResponseSchema = z.object({
  slots: z.array(pickupSlotSchema),
  bakeryTimezone: z.string().min(1),
});
export const pickupAvailabilitySchema = z.object({
  orderAcceptingEnabled: z.boolean(),
  bakeryTimezone: z.string().min(1),
  dates: z.array(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      label: z.string(),
      shortDateLabel: z.string(),
    }),
  ),
  earliestSlot: pickupSlotSchema
    .extend({ date: z.string(), dateLabel: z.string() })
    .nullable(),
});
