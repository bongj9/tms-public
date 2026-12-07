const searchAliasGroups = [
  ['samsung', '삼성'],
  ['hynix', 'sk hynix', '하이닉스', '에스케이하이닉스', 'sk하이닉스'],
] as const;

export function normalizeSearchValue(value: string) {
  return value.trim().toLowerCase();
}

export function expandSearchTerms(query: string) {
  const normalizedQuery = normalizeSearchValue(query);

  if (!normalizedQuery) {
    return [];
  }

  const terms = new Set([normalizedQuery]);

  searchAliasGroups.forEach(group => {
    if (group.some(alias => normalizedQuery.includes(alias))) {
      group.forEach(alias => terms.add(alias));
    }
  });

  return [...terms];
}

export function matchesSearchAliases(
  query: string,
  ...values: Array<string | number | null | undefined>
) {
  const searchTerms = expandSearchTerms(query);

  if (searchTerms.length === 0) {
    return true;
  }

  const haystack = values
    .filter((value): value is string | number => value !== null && value !== undefined)
    .map(value => String(value).toLowerCase())
    .join(' ');

  return searchTerms.some(term => haystack.includes(term));
}
