export function databaseErrorCode(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const direct = error as Error & { code?: unknown };
  const cause = error.cause as { code?: unknown } | undefined;
  const code = cause?.code ?? direct.code;
  return typeof code === 'string' ? code : undefined;
}

/** Match only the intended PostgreSQL constraint, never a different unique key. */
export function isUniqueConstraintError(
  error: unknown,
  constraint: string,
): boolean {
  if (!(error instanceof Error) || databaseErrorCode(error) !== '23505')
    return false;
  const direct = error as Error & { constraint?: unknown };
  const cause = error.cause as { constraint?: unknown } | undefined;
  const name = cause?.constraint ?? direct.constraint;
  return typeof name === 'string'
    ? name === constraint
    : error.message.includes(constraint);
}
