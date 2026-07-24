export interface PageQuery {
  page?: number;
  limit?: number;
}

export interface Page<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
}

export function paginate(query: PageQuery): {
  page: number;
  limit: number;
  skip: number;
  take: number;
} {
  const page =
    Number.isFinite(query.page) && (query.page as number) >= 1
      ? Math.trunc(query.page as number)
      : 1;
  const rawLimit =
    Number.isFinite(query.limit) && (query.limit as number) >= 1
      ? Math.trunc(query.limit as number)
      : 20;
  const limit = Math.min(rawLimit, 100);
  return { page, limit, skip: (page - 1) * limit, take: limit };
}
