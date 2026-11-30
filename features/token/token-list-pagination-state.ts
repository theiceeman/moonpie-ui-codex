export const TOKEN_LIST_PAGE_SIZES = [20, 50, 100] as const;

export const TOKEN_LIST_DEFAULT_PAGE_SIZE = 20;

export type TokenListPageSize = (typeof TOKEN_LIST_PAGE_SIZES)[number];

export function tokenListPagination(
  total: number,
  selectedPage: number,
  pageSize: TokenListPageSize,
) {
  const safeTotal = Number.isFinite(total)
    ? Math.min(Number.MAX_SAFE_INTEGER, Math.max(0, Math.floor(total)))
    : 0;
  const size = TOKEN_LIST_PAGE_SIZES.includes(pageSize)
    ? pageSize
    : TOKEN_LIST_DEFAULT_PAGE_SIZE;
  const pageCount = Math.max(1, Math.ceil(safeTotal / size));
  const page = Number.isFinite(selectedPage)
    ? Math.min(pageCount - 1, Math.max(0, Math.floor(selectedPage)))
    : 0;
  const start = page * size;

  return {
    page,
    pageCount,
    start,
    end: Math.min(safeTotal, start + size),
    total: safeTotal,
  };
}

export function parseTokenListPage(
  value: string,
  pageCount: number,
): number | undefined {
  if (
    !/^\d+$/.test(value) ||
    !Number.isSafeInteger(pageCount) ||
    pageCount < 1
  ) {
    return undefined;
  }
  const page = Number(value);
  return Number.isSafeInteger(page) && page >= 1 && page <= pageCount
    ? page - 1
    : undefined;
}
