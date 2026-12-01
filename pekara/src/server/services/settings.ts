import 'server-only';
import { nextVersionTimestamp } from '../../lib/version.ts';

import { varchar } from '../database/varchar.ts';
import type { ZodIssue } from 'zod';

import { db } from '../../prisma/db.ts';
import {
  bakeryProfileSchema,
  notificationSettingsSchema,
  orderSettingsSchema,
  type BakeryProfileInput,
  type NotificationSettingsInput,
  type OrderSettingsInput,
} from '../../validation/settings.ts';
import { requireAdmin } from '../auth/authorization.ts';
import { DEFAULT_BAKERY_SETTINGS_ID } from '../repositories/bakery-settings.ts';

export class SettingsDomainError extends Error {
  readonly code: 'VALIDATION_ERROR' | 'CONFLICT' | 'NOT_FOUND';
  readonly issues?: ZodIssue[];
  constructor(
    code: 'VALIDATION_ERROR' | 'CONFLICT' | 'NOT_FOUND',
    message: string,
    issues?: ZodIssue[],
  ) {
    super(message);
    this.name = 'SettingsDomainError';
    this.code = code;
    this.issues = issues;
  }
}

export async function updateBakeryProfile(
  input: BakeryProfileInput,
  authorize: () => Promise<unknown> = requireAdmin,
) {
  await authorize();
  const parsed = bakeryProfileSchema.safeParse(input);
  if (!parsed.success)
    throw new SettingsDomainError(
      'VALIDATION_ERROR',
      'Podaci profila nisu validni.',
      parsed.error.issues,
    );
  const updated = await db.orm.public.BakerySettings.where({
    id: DEFAULT_BAKERY_SETTINGS_ID,
    updatedAt: parsed.data.expectedUpdatedAt,
  })
    .select('updatedAt')
    .updateAll({
      updatedAt: nextVersionTimestamp(parsed.data.expectedUpdatedAt),
      bakeryName: varchar(parsed.data.bakeryName, 120),
      phone: varchar(parsed.data.phone, 30),
      address: varchar(parsed.data.address, 250),
    });
  if (updated.length !== 1)
    throw new SettingsDomainError(
      'CONFLICT',
      'Podešavanja su promenjena. Osvežite stranicu.',
    );
  return updated[0]!;
}

export async function updateNotificationSettings(
  input: NotificationSettingsInput,
  authorize: () => Promise<unknown> = requireAdmin,
) {
  await authorize();
  const parsed = notificationSettingsSchema.safeParse(input);
  if (!parsed.success)
    throw new SettingsDomainError(
      'VALIDATION_ERROR',
      'Podešavanja obaveštenja nisu validna.',
      parsed.error.issues,
    );
  const updated = await db.orm.public.BakerySettings.where({
    id: DEFAULT_BAKERY_SETTINGS_ID,
    updatedAt: parsed.data.expectedUpdatedAt,
  })
    .select('updatedAt')
    .updateAll({
      updatedAt: nextVersionTimestamp(parsed.data.expectedUpdatedAt),
      notificationEmail: parsed.data.notificationEmail
        ? varchar(parsed.data.notificationEmail, 254)
        : null,
    });
  if (updated.length !== 1)
    throw new SettingsDomainError(
      'CONFLICT',
      'Podešavanja su promenjena. Osvežite stranicu.',
    );
  return updated[0]!;
}

export async function updateOrderSettings(
  input: OrderSettingsInput,
  authorize: () => Promise<unknown> = requireAdmin,
) {
  await authorize();
  const parsed = orderSettingsSchema.safeParse(input);
  if (!parsed.success)
    throw new SettingsDomainError(
      'VALIDATION_ERROR',
      'Operativna podešavanja nisu validna.',
      parsed.error.issues,
    );
  const updated = await db.orm.public.BakerySettings.where({
    id: DEFAULT_BAKERY_SETTINGS_ID,
    updatedAt: parsed.data.expectedUpdatedAt,
  })
    .select('updatedAt')
    .updateAll({
      updatedAt: nextVersionTimestamp(parsed.data.expectedUpdatedAt),
      orderAcceptingEnabled: parsed.data.orderAcceptingEnabled,
      minimumPreparationMinutes: parsed.data.minimumPreparationMinutes,
      maximumAdvanceDays: parsed.data.maximumAdvanceDays,
      pickupSlotMinutes: parsed.data.pickupSlotMinutes,
    });
  if (updated.length !== 1)
    throw new SettingsDomainError(
      'CONFLICT',
      'Podešavanja su promenjena. Osvežite stranicu.',
    );
  return updated[0]!;
}
