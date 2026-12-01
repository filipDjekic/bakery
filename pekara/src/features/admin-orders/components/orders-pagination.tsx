import { AdminPagination } from '@/components/ui/admin-pagination';
import type { AdminOrdersResult } from '@/server/queries/admin-orders';
export function OrdersPagination({
  pagination,
  filters,
}: Pick<AdminOrdersResult, 'pagination' | 'filters'>) {
  return (
    <AdminPagination
      resource="porudžbina"
      pathname="/admin/orders"
      pagination={pagination}
      filters={{ ...filters, view: 'all' }}
    />
  );
}
