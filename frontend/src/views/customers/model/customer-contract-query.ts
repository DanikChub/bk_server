export type CustomerContractFilters = {
  name: string;
  statusId: string;
  startDate: string;
  finishDate: string;
};

export function customerContractListQuery(
  page: number,
  pageSize: number,
  filters: CustomerContractFilters,
): string {
  const query = new URLSearchParams({
    skipCount: String(page * pageSize),
    maxResultCount: String(pageSize),
  });
  if (filters.name.trim()) query.set('searchName', filters.name.trim());
  if (filters.statusId) query.set('searchStatusId', filters.statusId);
  if (filters.startDate) query.set('searchContractStartDate', filters.startDate);
  if (filters.finishDate) query.set('searchContractFinishDate', filters.finishDate);
  return query.toString();
}
