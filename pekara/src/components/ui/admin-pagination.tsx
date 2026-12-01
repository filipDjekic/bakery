'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { buttonVariants } from './button';
import { Select } from './input';
import { PAGE_SIZE_OPTIONS, type PaginationMetadata } from '@/lib/list-query';

export function pageLinks(
  page: number,
  total: number,
): (number | 'ellipsis')[] {
  const numbers = [...new Set([1, total, page - 1, page, page + 1])]
    .filter((n) => n >= 1 && n <= total)
    .sort((a, b) => a - b);
  return numbers.flatMap((n, i) =>
    i && n - numbers[i - 1]! > 1 ? ['ellipsis' as const, n] : [n],
  );
}
export function AdminPagination({
  pagination,
  pathname,
  filters = {},
  resource = 'rezultata',
  pageSizeSelector = true,
}: {
  pagination: PaginationMetadata;
  pathname: string;
  filters?: Record<string, string | undefined>;
  resource?: string;
  pageSizeSelector?: boolean;
}) {
  const router = useRouter();
  const { page, pageSize, totalItems, totalPages } = pagination;
  const href = (nextPage: number, size = pageSize) => {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(filters))
      if (value) query.set(key, value);
    query.set('page', String(nextPage));
    if (pageSizeSelector) query.set('pageSize', String(size));
    return `${pathname}?${query}`;
  };
  const navigation = (label: string, target: number, disabled: boolean) =>
    disabled ? (
      <span
        aria-disabled="true"
        className={buttonVariants({
          variant: 'outline',
          size: 'sm',
          className: 'opacity-50',
        })}
      >
        {label}
      </span>
    ) : (
      <Link
        scroll={false}
        prefetch={false}
        className={buttonVariants({ variant: 'outline', size: 'sm' })}
        href={href(target)}
      >
        {label}
      </Link>
    );
  return (
    <nav aria-label="Stranice rezultata" className="mt-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted text-sm" role="status">
          Prikazano {totalItems ? (page - 1) * pageSize + 1 : 0}–
          {Math.min(page * pageSize, totalItems)} od {totalItems} {resource}.
          Strana {page} od {totalPages}.
        </p>
        {pageSizeSelector ? (
          <label className="flex items-center gap-2 text-sm">
            Po stranici
            <Select
              aria-label="Broj rezultata po stranici"
              className="w-auto"
              value={pageSize}
              onChange={(event) =>
                router.push(href(1, Number(event.target.value)), {
                  scroll: false,
                })
              }
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </Select>
          </label>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {navigation('Prethodna', page - 1, page <= 1)}
        {pageLinks(page, totalPages).map((number, i) =>
          number === 'ellipsis' ? (
            <span key={`gap-${i}`} aria-hidden="true">
              …
            </span>
          ) : (
            <Link
              scroll={false}
              prefetch={false}
              key={number}
              aria-label={`Strana ${number}`}
              aria-current={number === page ? 'page' : undefined}
              className={buttonVariants({
                variant: number === page ? 'primary' : 'outline',
                size: 'sm',
              })}
              href={href(number)}
            >
              {number}
            </Link>
          ),
        )}
        {navigation('Sledeća', page + 1, page >= totalPages)}
      </div>
    </nav>
  );
}
