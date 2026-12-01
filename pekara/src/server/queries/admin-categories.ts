import {
  containsPattern,
  listFilters,
  paginationFor,
  type SearchParams,
} from '../../lib/list-query.ts';
import 'server-only';

import { db } from '../../prisma/db.ts';
import { requireAdmin } from '../auth/authorization.ts';

type AdminAuthorizer = () => Promise<unknown>;

export type AdminCategoryRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  productCount: number;
  activeProductCount: number;
  updatedAt: string;
};

export type AdminCategoryDetails = AdminCategoryRow;

function toRow(category: {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  updatedAt: string;
  products: number;
  activeProductCount: number;
}): AdminCategoryRow {
  return {
    id: category.id,
    name: category.name,
    slug: category.slug,
    description: category.description,
    sortOrder: category.sortOrder,
    isActive: category.isActive,
    productCount: category.products,
    activeProductCount: category.activeProductCount,
    updatedAt: new Date(category.updatedAt).toISOString(),
  };
}

export async function getAdminCategories(
  authorize: AdminAuthorizer = requireAdmin,
): Promise<AdminCategoryRow[]> {
  return (await getAdminCategoriesPage({}, authorize)).items;
}

export async function getAdminCategoriesPage(
  input: SearchParams,
  authorize: AdminAuthorizer = requireAdmin,
) {
  await authorize();
  const filters = listFilters(input);
  let query = db.orm.public.Category;
  if (filters.q)
    query = query.where((c) => c.name.ilike(containsPattern(filters.q)));
  if (filters.active)
    query = query.where({ isActive: filters.active === 'true' });
  const count = await query.aggregate((a) => ({ count: a.count() }));
  const pagination = paginationFor(
    count.count,
    Array.isArray(input.page) ? input.page[0] : input.page,
    Array.isArray(input.pageSize) ? input.pageSize[0] : input.pageSize,
  );
  const rows = await query
    .include('products', (products) => products.count())
    .orderBy((category) => category.sortOrder.asc())
    .orderBy((category) => category.name.asc())
    .orderBy((category) => category.id.asc())
    .offset((pagination.page - 1) * pagination.pageSize)
    .limit(pagination.pageSize)
    .all();
  const activeCounts = rows.length
    ? await db.orm.public.Product.where((product) =>
        product.categoryId.in(rows.map((row) => row.id)),
      )
        .where({ isActive: true })
        .groupBy('categoryId')
        .aggregate((a) => ({ count: a.count() }))
    : [];
  const counts = new Map(
    activeCounts.map((row) => [row.categoryId, row.count]),
  );
  return {
    items: rows.map((row) =>
      toRow({ ...row, activeProductCount: counts.get(row.id) ?? 0 }),
    ),
    ...pagination,
    pagination,
    filters,
  };
}

export async function getAdminCategory(
  id: string,
  authorize: AdminAuthorizer = requireAdmin,
): Promise<AdminCategoryDetails | null> {
  await authorize();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      id,
    )
  )
    return null;
  const category = await db.orm.public.Category.include(
    'products',
    (products) => products.count(),
  )
    .where({ id })
    .first();
  if (!category) return null;
  const active = await db.orm.public.Product.where({
    categoryId: id,
    isActive: true,
  }).aggregate((a) => ({ count: a.count() }));
  return toRow({ ...category, activeProductCount: active.count });
}
