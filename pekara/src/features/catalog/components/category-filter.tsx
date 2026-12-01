'use client';
import Link from 'next/link';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Select } from '@/components/ui/input';

import type { CatalogCategoryFilterOption } from '@/server/queries/catalog';

type CategoryFilterProps = {
  categories: CatalogCategoryFilterOption[];
  selectedCategorySlug: string | null;
  query?: string;
  sort?: string;
};

function filterLinkClass(isSelected: boolean): string {
  return [
    'inline-flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full border px-4 py-2 text-sm font-semibold transition-colors',
    'focus-visible:ring-primary focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none',
    isSelected
      ? 'border-primary bg-primary text-white shadow-sm'
      : 'border-border bg-surface text-foreground hover:border-primary hover:text-primary',
  ].join(' ');
}

export function CategoryFilter({
  categories,
  selectedCategorySlug,
  query = '',
  sort = 'default',
}: CategoryFilterProps) {
  const router = useRouter();
  const container = useRef<HTMLElement>(null);
  const links = useRef<HTMLUListElement>(null);
  const [compact, setCompact] = useState(categories.length > 10);
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    const element = container.current;
    if (!element || !links.current) return;
    const measure = () => {
      const width = element.clientWidth;
      setCompact(
        categories.length > 10 ||
          (width < 640 && links.current!.scrollWidth > width),
      );
    };
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    void document.fonts?.ready.then(measure);
    return () => observer.disconnect();
  }, [categories]);
  const href = (category?: string) => {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (query) params.set('q', query);
    if (sort !== 'default') params.set('sort', sort);
    return `/proizvodi${params.size ? '?' + params : ''}`;
  };
  if (categories.length === 0) {
    return null;
  }

  return (
    <nav
      ref={container}
      aria-label="Filtriranje proizvoda po kategoriji"
      className="relative max-w-full min-w-0"
      aria-busy={pending}
    >
      {compact ? (
        <label className="block space-y-1 text-sm font-semibold">
          Kategorija
          <Select
            aria-label="Kategorija proizvoda"
            value={selectedCategorySlug ?? ''}
            disabled={pending}
            onChange={(event) =>
              startTransition(() =>
                router.push(href(event.target.value || undefined), {
                  scroll: false,
                }),
              )
            }
          >
            <option value="">Sve kategorije</option>
            {categories.map((category) => (
              <option key={category.id} value={category.slug}>
                {category.name}
              </option>
            ))}
          </Select>
        </label>
      ) : null}
      <ul
        ref={links}
        aria-hidden={compact || undefined}
        className={`flex max-w-full gap-2 overflow-x-auto pb-2 ${compact ? 'pointer-events-none invisible absolute inset-x-0 top-0' : ''}`}
      >
        <li>
          <Link
            href={href()}
            tabIndex={compact ? -1 : undefined}
            aria-current={selectedCategorySlug === null ? 'page' : undefined}
            className={filterLinkClass(selectedCategorySlug === null)}
          >
            Sve kategorije
          </Link>
        </li>

        {categories.map((category) => {
          const isSelected = category.slug === selectedCategorySlug;

          return (
            <li key={category.id}>
              <Link
                href={href(category.slug)}
                tabIndex={compact ? -1 : undefined}
                aria-current={isSelected ? 'page' : undefined}
                className={filterLinkClass(isSelected)}
              >
                {category.name}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
