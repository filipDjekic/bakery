import { z } from 'zod';
import { PUBLIC_ORDER_STATUSES } from '../types/order.ts';

const status = z.enum(PUBLIC_ORDER_STATUSES);

export const orderStatusChangeSchema = z
  .object({
    orderId: z.string().uuid(),
    currentStatus: status,
    targetStatus: status,
    cancellationReason: z.string().trim().max(300).optional(),
  })
  .refine(
    (value) =>
      value.targetStatus !== 'CANCELLED' ||
      Boolean(value.cancellationReason?.length),
    {
      path: ['cancellationReason'],
      message: 'Razlog otkazivanja je obavezan.',
    },
  );
