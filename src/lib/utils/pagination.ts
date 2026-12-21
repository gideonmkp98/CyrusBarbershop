export const CLIENTS_PAGE_SIZE_OPTIONS = [25, 50, 100] as const;
export const DEFAULT_CLIENTS_PAGE_SIZE = 25;

export function parseClientsPageSize(value: string | number | null | undefined): number {
  const num = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number.parseInt(value.trim(), 10) : NaN;
  if ((CLIENTS_PAGE_SIZE_OPTIONS as readonly number[]).includes(num)) {
    return num;
  }
  return DEFAULT_CLIENTS_PAGE_SIZE;
}

export function parsePositivePage(value: string | number | null | undefined): number {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value >= 1 ? value : 1;
  }
  if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
    const parsed = Number.parseInt(value.trim(), 10);
    return parsed >= 1 ? parsed : 1;
  }
  return 1;
}

export function getPageRange(
  page: number,
  pageSize: number,
  total: number
): { start: number; end: number; totalPages: number } {
  if (total <= 0) {
    return { start: 0, end: 0, totalPages: 1 };
  }
  const safeSize = pageSize > 0 ? pageSize : DEFAULT_CLIENTS_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(total / safeSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * safeSize + 1;
  const end = Math.min(safePage * safeSize, total);
  return { start, end, totalPages };
}

export function getPaginationItems(currentPage: number, totalPages: number): (number | 'ellipsis')[] {
  if (totalPages <= 1) {
    return [];
  }

  const clampedCurrent = Math.min(Math.max(1, currentPage), totalPages);
  const candidatePages = new Set<number>([1, totalPages, clampedCurrent]);
  if (clampedCurrent - 1 >= 1) candidatePages.add(clampedCurrent - 1);
  if (clampedCurrent + 1 <= totalPages) candidatePages.add(clampedCurrent + 1);

  const sorted = Array.from(candidatePages).sort((a, b) => a - b);
  const items: (number | 'ellipsis')[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const page = sorted[i];
    if (i > 0) {
      const prev = sorted[i - 1];
      if (page - prev === 2) {
        items.push(prev + 1);
      } else if (page - prev > 2) {
        items.push('ellipsis');
      }
    }
    items.push(page);
  }

  return items;
}
