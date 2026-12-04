import { DateTime } from 'luxon';
import { describe, expect, it, vi } from 'vitest';

import { AuthorizationDeniedError, requireAdmin } from '../auth/authorization';
import type { CurrentUser } from '../auth/current-user';
import { getAdminCategories } from './admin-categories';
import { getAdminProducts } from './admin-products';
import { getAdminSettings } from './admin-settings';
import { getAdminDashboard } from './admin-dashboard';

const staff: CurrentUser = {
  id: 'staff',
  name: 'Staff',
  email: 'staff@example.test',
  role: 'STAFF',
};

describe('admin-only route query boundaries', () => {
  it('waits for authorization before reading the dashboard clock', async () => {
    const clock = vi.spyOn(DateTime, 'utc');
    try {
      await expect(
        getAdminDashboard({
          authorize: async () => {
            throw new Error('denied');
          },
        }),
      ).rejects.toThrow('denied');
      expect(clock).not.toHaveBeenCalled();
    } finally {
      clock.mockRestore();
    }
  });
  it.each([
    ['products', getAdminProducts],
    ['categories', getAdminCategories],
    ['settings', getAdminSettings],
  ] as const)('denies STAFF before reading %s data', async (_name, query) => {
    await expect(
      query(() => requireAdmin(async () => staff)),
    ).rejects.toBeInstanceOf(AuthorizationDeniedError);
  });
});
