export interface PaginationNormalized {
  page: number;
  pageSize: number;
  skip: number;
  take: number;
}

export const HRMS_DEFAULT_PAGE_SIZE = 20;
export const HRMS_MAX_PAGE_SIZE = 50;

export function normalizePagination(params?: {
  page?: number;
  pageSize?: number;
  maxPageSize?: number;
}): PaginationNormalized {
  const maxSize = Math.max(1, Math.min(100, params?.maxPageSize ?? HRMS_MAX_PAGE_SIZE));
  const rawPage = Number(params?.page ?? 1);
  const rawPageSize = Number(params?.pageSize ?? HRMS_DEFAULT_PAGE_SIZE);

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : 1;
  const pageSize =
    Number.isFinite(rawPageSize) && rawPageSize >= 1
      ? Math.min(maxSize, Math.floor(rawPageSize))
      : HRMS_DEFAULT_PAGE_SIZE;

  return {
    page,
    pageSize,
    skip: (page - 1) * pageSize,
    take: pageSize,
  };
}

export function buildPaginatedResponse<T>(params: {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}) {
  const totalPages = Math.max(1, Math.ceil(params.total / Math.max(1, params.pageSize)));
  return {
    items: params.items,
    total: params.total,
    page: Math.min(params.page, totalPages),
    pageSize: params.pageSize,
    totalPages,
  };
}
