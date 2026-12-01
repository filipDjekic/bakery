const cyrillic: Record<string, string> = {
  а: 'a',
  б: 'b',
  в: 'v',
  г: 'g',
  д: 'd',
  ђ: 'dj',
  е: 'e',
  ж: 'z',
  з: 'z',
  и: 'i',
  ј: 'j',
  к: 'k',
  л: 'l',
  љ: 'lj',
  м: 'm',
  н: 'n',
  њ: 'nj',
  о: 'o',
  п: 'p',
  р: 'r',
  с: 's',
  т: 't',
  ћ: 'c',
  у: 'u',
  ф: 'f',
  х: 'h',
  ц: 'c',
  ч: 'c',
  џ: 'dz',
  ш: 's',
};
export function normalizeSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[а-яђјљњћџ]/g, (letter) => cyrillic[letter] ?? letter)
    .replace(/[đĐ]/g, 'dj')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}
export function slugCandidate(
  name: string,
  maximum: number,
  attempt = 0,
): string {
  const suffix = attempt ? `-${attempt + 1}` : '';
  return (
    normalizeSlug(name)
      .slice(0, maximum - suffix.length)
      .replace(/-+$/g, '') + suffix
  );
}
