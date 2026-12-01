import { DateTime } from 'luxon';
import type { DatabaseTransaction } from '../../prisma/db.ts';
import type { PickupBakerySettings } from '../repositories/bakery-settings.ts';
import { getBusinessHoursForWeekday } from '../repositories/business-hours.ts';
import { OrderDomainError } from '../errors/order-domain-error.ts';
import { generatePickupSlots } from './pickup-slots.ts';

/** Hours stay in the caller's locked checkout transaction. */
export async function validateOrderPickup(
  pickup: string,
  settings: PickupBakerySettings,
  tx: DatabaseTransaction,
  currentTime: DateTime,
) {
  if (!settings.orderAcceptingEnabled) {
    throw new OrderDomainError(
      'ORDERS_DISABLED',
      'Primanje porudžbina je trenutno isključeno.',
    );
  }

  const pickupAt = DateTime.fromISO(pickup, { setZone: true });

  if (!pickupAt.isValid) {
    throw new OrderDomainError(
      'INVALID_PICKUP_SLOT',
      'Izabrani termin preuzimanja nije validan.',
    );
  }

  const localPickup = pickupAt.setZone(settings.timezone);
  const pickupDate = localPickup.toISODate();

  if (!pickupDate) {
    throw new OrderDomainError(
      'INVALID_PICKUP_SLOT',
      'Izabrani termin preuzimanja nije validan.',
    );
  }

  const businessHours = await getBusinessHoursForWeekday(
    settings.id,
    localPickup.weekday,
    tx,
  );
  const validSlots = generatePickupSlots({
    date: pickupDate,
    settings,
    businessHours,
    now: currentTime,
  });
  const pickupInstant = pickupAt.toUTC().toISO({ suppressMilliseconds: false });

  if (
    !pickupInstant ||
    !validSlots.some((slot) => slot.value === pickupInstant)
  ) {
    throw new OrderDomainError(
      'INVALID_PICKUP_SLOT',
      'Izabrani termin više nije dostupan.',
    );
  }

  return pickupInstant;
}
