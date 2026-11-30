import { paginationQuerySchema } from '@medicore/shared';

export interface PaginatedResult<T> {
  items: T[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

/**
 * Parses pagination parameters safely and slices a filtered collection.
 */
export function paginateItems<T>(items: T[], rawQuery: unknown): PaginatedResult<T> {
  const { page, pageSize } = paginationQuerySchema.parse(rawQuery ?? {});
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const offset = (page - 1) * pageSize;

  return {
    items: items.slice(offset, offset + pageSize),
    meta: {
      page,
      pageSize,
      total,
      totalPages,
    },
  };
}
