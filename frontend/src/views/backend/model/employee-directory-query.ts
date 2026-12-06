export const EMPLOYEE_DIRECTORY_PAGE_SIZES = [10, 25, 50, 75, 100] as const;

export function employeeDirectoryPageNumbers(page: number, pageCount: number) {
  const count = Math.max(0, Math.ceil(pageCount));
  const visibleCount = Math.min(5, count);
  const start = Math.max(0, Math.min(Math.floor(page) - 2, count - visibleCount));
  return Array.from({ length: visibleCount }, (_, index) => start + index);
}

export function employeeDirectoryQuery(
  page: number,
  pageSize: number,
  search: string,
  status: string,
) {
  const params = new URLSearchParams({
    skipCount: String(Math.max(0, page) * pageSize),
    maxResultCount: String(pageSize),
    sorting: 'jobPost asc',
  });
  if (search.trim()) params.set('search', search.trim());
  if (status) params.set('searchByActive', status);
  return params;
}
