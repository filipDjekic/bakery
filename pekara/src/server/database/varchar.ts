import type { Varchar } from '@prisma/orm-postgres/target/codec-types';

/** Codec branding belongs at the persistence boundary, after domain validation. */
export function varchar<N extends number>(
  value: string,
  maxLength: N,
): Varchar<N> {
  if (value.length > maxLength)
    throw new Error(`Value exceeds varchar(${maxLength}).`);
  return value as Varchar<N>;
}
