'use server';

import { invalidatePickupSettings } from '../../../server/cache/invalidate-catalog.ts';
import { requireAdmin } from '../../../server/auth/authorization.ts';
import { updateWorkingHours } from '../../../server/services/update-working-hours.ts';
import { settingsActionError } from './settings-action-error.ts';
import type { SettingsActionState } from './settings-action-state.ts';

export async function updateWorkingHoursAction(
  _previous: SettingsActionState,
  formData: FormData,
): Promise<SettingsActionState> {
  try {
    await requireAdmin();
    const raw = JSON.parse(
      String(formData.get('intervals') ?? '[]'),
    ) as unknown;
    const updated = await updateWorkingHours(
      raw,
      String(formData.get('expectedUpdatedAt') ?? ''),
      async () => undefined,
    );
    invalidatePickupSettings();
    return {
      status: 'success',
      message: 'Radno vreme je sačuvano.',
      updatedAt: new Date(updated.updatedAt).toISOString(),
    };
  } catch (error) {
    return settingsActionError(error);
  }
}
