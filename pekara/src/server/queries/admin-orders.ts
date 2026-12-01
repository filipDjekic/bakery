import {
  containsPattern,
  searchText,
  pageNumber,
  paginationFor,
  type PaginationMetadata,
  type PaginatedResult,
} from '../../lib/list-query.ts';
import { or } from '@prisma/orm-postgres/orm-client';
import { normalizeCustomerPhone } from '../../lib/phone.ts';
import 'server-only';

import { DateTime } from 'luxon';
import { z } from 'zod';

import { ACTIVE_ORDER_STATUSES } from '../../config/order-status.ts';
import { db } from '../../prisma/db.ts';
import {
  PUBLIC_ORDER_STATUSES,
  type PublicOrderStatus,
} from '../../types/order.ts';
import { requireStaff } from '../auth/authorization.ts';
import { getPickupBakerySettings } from '../repositories/bakery-settings.ts';

export const ADMIN_ORDERS_PAGE_SIZE = 25;
export const ACTIVE_ADMIN_ORDERS_LIMIT = 10;
const filterSchema = z
  .object({
    q: z.preprocess(searchText, z.string()),
    page: z.preprocess(pageNumber, z.number()),
    pageSize: z.unknown().optional(),
    status: z.enum(PUBLIC_ORDER_STATUSES).optional().catch(undefined),
    from: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .catch(undefined),
    to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .catch(undefined),
  })
  .transform((filters) => ({
    ...filters,
    from:
      filters.from && filters.to && filters.from > filters.to
        ? filters.to
        : filters.from,
    to:
      filters.from && filters.to && filters.from > filters.to
        ? filters.from
        : filters.to,
  }));

export type AdminOrderFiltersInput = {
  page?: string | number;
  pageSize?: string | number;
  q?: string;
  status?: string;
  from?: string;
  to?: string;
};

export type AdminOrdersResult = {
  orders: Array<{
    id: string;
    orderNumber: string;
    status: PublicOrderStatus;
    customerName: string;
    pickupAt: string;
    totalMinor: number;
    originalTotalMinor?: number | null;
    discountMinor?: number;
    lateDiscountAt?: string | null;
    currencyCode: string;
    createdAt: string;
  }>;
  filters: {
    q?: string;
    status?: PublicOrderStatus;
    from?: string;
    to?: string;
  };
  pagination: PaginationMetadata;
  timezone: string;
  newOrderCount?: number;
};

export type ActiveAdminOrdersResult = {
  orders: AdminOrdersResult['orders'];
  timezone: string;
  page?: number;
  totalItems?: number;
  totalPages?: number;
};

type StaffAuthorizer = () => Promise<unknown>;

function addFilters<T extends ReturnType<typeof baseOrderQuery>>(
  query: T,
  status: PublicOrderStatus | undefined,
  fromInstant: string | undefined,
  toInstant: string | undefined,
) {
  let filtered = query;

  if (status === 'LATE') {
    filtered = filtered
      .where((order) => order.status.in([...ACTIVE_ORDER_STATUSES]))
      .where((order) => order.lateDiscountAt.isNotNull()) as T;
  } else if (status) {
    filtered = filtered.where({ status }) as T;
  }

  if (fromInstant) {
    filtered = filtered.where((order) => order.createdAt.gte(fromInstant)) as T;
  }

  if (toInstant) {
    filtered = filtered.where((order) => order.createdAt.lt(toInstant)) as T;
  }

  return filtered;
}

function baseOrderQuery() {
  return db.orm.public.Order;
}

export async function getAdminOrders(
  input: AdminOrderFiltersInput,
  authorize: StaffAuthorizer = requireStaff,
): Promise<
  AdminOrdersResult & PaginatedResult<AdminOrdersResult['orders'][number]>
> {
  await authorize();

  const parsed = filterSchema.parse(input);
  const settings = await getPickupBakerySettings();
  const fromDate = parsed.from
    ? DateTime.fromISO(parsed.from, { zone: settings.timezone })
    : null;
  const toDate = parsed.to
    ? DateTime.fromISO(parsed.to, { zone: settings.timezone }).plus({ days: 1 })
    : null;
  const validFrom = fromDate?.isValid ? fromDate.toUTC().toISO() : undefined;
  const validTo = toDate?.isValid ? toDate.toUTC().toISO() : undefined;
  const normalizedFrom = validFrom ? parsed.from : undefined;
  const normalizedTo = validTo ? parsed.to : undefined;
  let filteredOrders = addFilters(
    baseOrderQuery(),
    parsed.status,
    validFrom ?? undefined,
    validTo ?? undefined,
  );
  if (parsed.q)
    filteredOrders = filteredOrders.where((order) =>
      or(
        order.orderNumber.ilike(containsPattern(parsed.q)),
        order.customerName.ilike(containsPattern(parsed.q)),
        order.customerPhone.ilike(
          containsPattern(normalizeCustomerPhone(parsed.q) ?? parsed.q),
        ),
      ),
    );
  const count = await filteredOrders.aggregate((aggregate) => ({
    count: aggregate.count(),
  }));
  const pagination = paginationFor(
    count.count,
    parsed.page,
    parsed.pageSize,
    ADMIN_ORDERS_PAGE_SIZE,
  );
  const rows = await filteredOrders
    .select(
      'id',
      'orderNumber',
      'status',
      'customerName',
      'pickupAt',
      'totalMinor',
      'originalTotalMinor',
      'discountMinor',
      'lateDiscountAt',
      'currencyCode',
      'createdAt',
    )
    .orderBy([(order) => order.createdAt.desc(), (order) => order.id.desc()])
    .offset((pagination.page - 1) * pagination.pageSize)
    .limit(pagination.pageSize)
    .all();

  const newOrders = await db.orm.public.Order.where({
    status: 'NEW',
  }).aggregate((a) => ({ count: a.count() }));
  const items = rows.map((order) => ({
    ...order,
    pickupAt: new Date(order.pickupAt).toISOString(),
    createdAt: new Date(order.createdAt).toISOString(),
  }));
  return {
    ...pagination,
    items,
    newOrderCount: newOrders.count,
    orders: items,
    filters: {
      q: parsed.q,
      status: parsed.status,
      from: normalizedFrom,
      to: normalizedTo,
    },
    pagination,
    timezone: settings.timezone,
  };
}

export async function getActiveAdminOrders(
  authorize: StaffAuthorizer = requireStaff,
  requestedPage = 1,
): Promise<ActiveAdminOrdersResult> {
  await authorize();
  const settings = await getPickupBakerySettings();
  const count = await db.orm.public.Order.where((order) =>
    order.status.in([...ACTIVE_ORDER_STATUSES]),
  ).aggregate((a) => ({ count: a.count() }));
  const totalPages = Math.max(
    1,
    Math.ceil(count.count / ACTIVE_ADMIN_ORDERS_LIMIT),
  );
  const page = Math.min(
    totalPages,
    Math.max(1, Number.isSafeInteger(requestedPage) ? requestedPage : 1),
  );
  const rows = await db.orm.public.Order.select(
    'id',
    'orderNumber',
    'status',
    'customerName',
    'pickupAt',
    'totalMinor',
    'originalTotalMinor',
    'discountMinor',
    'lateDiscountAt',
    'currencyCode',
    'createdAt',
  )
    .where((order) => order.status.in([...ACTIVE_ORDER_STATUSES]))
    .orderBy([
      (order) => order.pickupAt.asc(),
      (order) => order.createdAt.asc(),
      (order) => order.id.asc(),
    ])
    .offset((page - 1) * ACTIVE_ADMIN_ORDERS_LIMIT)
    .limit(ACTIVE_ADMIN_ORDERS_LIMIT)
    .all();

  return {
    orders: rows.map((order) => ({
      ...order,
      pickupAt: new Date(order.pickupAt).toISOString(),
      createdAt: new Date(order.createdAt).toISOString(),
    })),
    timezone: settings.timezone,
    page,
    totalItems: count.count,
    totalPages,
  };
}
