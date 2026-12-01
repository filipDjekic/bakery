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

export type AdminProductRow = {
  id: string;
  name: string;
  slug: string;
  categoryName: string;
  categoryIsActive: boolean;
  priceMinor: number;
  imageUrl: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  isActive: boolean;
  isAvailable: boolean;
  updatedAt: string;
};

export type AdminCategoryOption = {
  id: string;
  name: string;
  isActive: boolean;
};

export type AdminProductDetails = {
  updatedAt: string;
  id: string;
  name: string;
  slug: string;
  description: string;
  unitLabel: string | null;
  allergenInfo: string | null;
  categoryId: string;
  priceMinor: number;
  sortOrder: number;
  imageUrl: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  isActive: boolean;
  isAvailable: boolean;
};

export async function getAdminProducts(
  authorize: AdminAuthorizer = requireAdmin,
): Promise<AdminProductRow[]> {
  return (await getAdminProductsPage({}, authorize)).items;
}

export async function getAdminProductsPage(
  input: SearchParams,
  authorize: AdminAuthorizer = requireAdmin,
) {
  await authorize();
  const filters = listFilters(input);
  let query = db.orm.public.Product;
  if (filters.q)
    query = query.where((p) => p.name.ilike(containsPattern(filters.q)));
  if (filters.active)
    query = query.where({ isActive: filters.active === 'true' });
  if (filters.available)
    query = query.where({ isAvailable: filters.available === 'true' });
  if (filters.category) query = query.where({ categoryId: filters.category });
  const count = await query.aggregate((a) => ({ count: a.count() }));
  const pagination = paginationFor(
    count.count,
    Array.isArray(input.page) ? input.page[0] : input.page,
    Array.isArray(input.pageSize) ? input.pageSize[0] : input.pageSize,
  );
  // Prisma Next's ORM cannot order by a related category field. Use its typed
  // parameterized SQL lane for this join; pagination still runs in PostgreSQL.
  const p = db.sql.public.product.columns;
  const c = db.sql.public.category.columns;
  const rows = await db.runtime().query(
    db.raw.sql`
    SELECT p."id", p."name", p."slug", p."priceMinor", p."imageUrl",
      p."imageWidth", p."imageHeight", p."isActive", p."isAvailable", p."updatedAt",
      c."name" AS "categoryName", c."isActive" AS "categoryIsActive"
    FROM "public"."product" p JOIN "public"."category" c ON c."id" = p."categoryId"
    WHERE (${!filters.q} OR p."name" ILIKE ${containsPattern(filters.q)})
      AND (${!filters.active} OR p."isActive" = ${filters.active === 'true'})
      AND (${!filters.available} OR p."isAvailable" = ${filters.available === 'true'})
      AND (${!filters.category} OR p."categoryId" = ${filters.category ?? '00000000-0000-0000-0000-000000000000'}::uuid)
    ORDER BY c."sortOrder", p."sortOrder", p."name", p."id"
    OFFSET ${(pagination.page - 1) * pagination.pageSize} LIMIT ${pagination.pageSize}
  `
      .returnsRow({
        id: p.id,
        name: p.name,
        slug: p.slug,
        priceMinor: p.priceMinor,
        imageUrl: p.imageUrl,
        imageWidth: p.imageWidth,
        imageHeight: p.imageHeight,
        isActive: p.isActive,
        isAvailable: p.isAvailable,
        updatedAt: p.updatedAt,
        categoryName: c.name,
        categoryIsActive: c.isActive,
      })
      .build(),
  );
  const items: AdminProductRow[] = rows.map((product) => ({
    id: product.id,
    name: product.name,
    slug: product.slug,
    categoryName: product.categoryName,
    categoryIsActive: product.categoryIsActive,
    priceMinor: product.priceMinor,
    imageUrl: product.imageUrl,
    imageWidth: product.imageWidth,
    imageHeight: product.imageHeight,
    isActive: product.isActive,
    isAvailable: product.isAvailable,
    updatedAt: new Date(product.updatedAt).toISOString(),
  }));
  return { items, ...pagination, pagination, filters };
}

export async function getAdminCategoryOptions(
  authorize: AdminAuthorizer = requireAdmin,
): Promise<AdminCategoryOption[]> {
  await authorize();
  return db.orm.public.Category.select('id', 'name', 'isActive')
    .orderBy((category) => category.sortOrder.asc())
    .orderBy((category) => category.name.asc())
    .orderBy((category) => category.id.asc())
    .all();
}

export async function getAdminProduct(
  id: string,
  authorize: AdminAuthorizer = requireAdmin,
): Promise<AdminProductDetails | null> {
  await authorize();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      id,
    )
  )
    return null;
  const product = await db.orm.public.Product.select(
    'id',
    'name',
    'slug',
    'description',
    'unitLabel',
    'allergenInfo',
    'categoryId',
    'priceMinor',
    'sortOrder',
    'imageUrl',
    'imageWidth',
    'imageHeight',
    'isActive',
    'isAvailable',
    'updatedAt',
  )
    .where({ id })
    .first();
  return product
    ? { ...product, updatedAt: new Date(product.updatedAt).toISOString() }
    : null;
}
