import { z } from 'zod';
export type SearchParams = Record<string, string | string[] | undefined>;
export const firstParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;
export const PAGE_SIZE_OPTIONS = [10, 20, 25, 50, 100] as const;
export type PaginationMetadata = {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasPreviousPage: boolean;
  hasNextPage: boolean;
};
export type PaginatedResult<T> = PaginationMetadata & { items: T[] };
export function pageNumber(value: unknown): number {
  if (typeof value === 'string' && !/^[1-9]\d*$/.test(value)) return 1;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 1
    ? Math.min(number, 100_000)
    : 1;
}
export function pageSizeNumber(value: unknown, fallback = 20): number {
  if (typeof value === 'string' && !/^[1-9]\d*$/.test(value)) return fallback;
  const size = Number(value);
  return PAGE_SIZE_OPTIONS.some((option) => option === size) ? size : fallback;
}
export const searchText = (value: unknown) =>
  z.string().trim().max(120).catch('').parse(value);
export const containsPattern = (value: string) =>
  `%${value.replace(/[\\%_]/g, '\\$&')}%`;
export function paginationFor(
  totalItems: number,
  requestedPage: unknown,
  requestedPageSize: unknown = undefined,
  defaultPageSize = 20,
): PaginationMetadata {
  const pageSize = pageSizeNumber(requestedPageSize, defaultPageSize);
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const page = Math.min(pageNumber(requestedPage), totalPages);
  return {
    page,
    pageSize,
    totalItems,
    totalPages,
    hasPreviousPage: page > 1,
    hasNextPage: page < totalPages,
  };
}
export function listFilters(params: SearchParams) {
  return {
    q: searchText(firstParam(params.search) ?? firstParam(params.q)),
    active: ['true', 'false'].includes(firstParam(params.active) ?? '')
      ? firstParam(params.active)
      : undefined,
    available: ['true', 'false'].includes(firstParam(params.available) ?? '')
      ? firstParam(params.available)
      : undefined,
    category: z
      .string()
      .uuid()
      .optional()
      .catch(undefined)
      .parse(firstParam(params.category)),
  };
}
