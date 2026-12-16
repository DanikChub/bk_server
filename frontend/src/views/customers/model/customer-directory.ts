export type CustomerDirectoryFilters = {
  longName: string;
  shortName: string;
  address: string;
  region: string;
  servicePackageId: string;
  responsibleManager: string;
  organizationType?: string;
  status?: string;
};

const activeFilters: Array<[Exclude<keyof CustomerDirectoryFilters, 'organizationType' | 'status'>, string]> = [
  ['longName', 'Search.LongName'],
  ['shortName', 'Search.ShortName'],
  ['address', 'Search.Address'],
  ['region', 'Search.Region'],
  ['responsibleManager', 'Search.ResponsibleManager'],
];

function legacySearchParams(
  search: string,
  filters: CustomerDirectoryFilters,
  responsibleManagerId?: string,
) {
  const params = new URLSearchParams();
  if (search.trim()) params.set('Search.SearchStr', search.trim());
  for (const [field, key] of activeFilters) {
    const value = field === 'responsibleManager' ? filters[field] : filters[field].trim();
    if (value) params.set(key, value);
  }
  if (filters.servicePackageId) params.set('Search.ServicePackage', filters.servicePackageId);
  if (filters.organizationType) params.set('Search.OrganizationType', filters.organizationType);
  if (filters.status) params.set('Search.SearchByActive', filters.status);
  if (filters.status) params.set('requireContractForActive', 'true');
  if (responsibleManagerId) {
    params.set('Search.ResponsibleManagerId', responsibleManagerId);
  }
  return params;
}

export function customerDirectoryQuery(
  search: string,
  filters: CustomerDirectoryFilters,
  responsibleManagerId: string | undefined,
  page: number,
  pageSize: number,
) {
  const params = new URLSearchParams();
  if (search.trim()) params.set('searchStr', search.trim());
  if (filters.longName.trim()) params.set('searchLongName', filters.longName.trim());
  if (filters.shortName.trim()) params.set('searchShortName', filters.shortName.trim());
  if (filters.address.trim()) params.set('searchAddress', filters.address.trim());
  if (filters.region.trim()) params.set('searchRegion', filters.region.trim());
  if (filters.servicePackageId) {
    params.set('searchServicePackageId', filters.servicePackageId);
  }
  if (filters.responsibleManager !== '') {
    params.set('searchResponsibleManager', filters.responsibleManager);
  }
  if (filters.organizationType) params.set('searchOrganizationType', filters.organizationType);
  if (filters.status) params.set('searchByActive', filters.status);
  params.set('requireContractForActive', 'true');
  if (responsibleManagerId) params.set('searchResponsibleManagerId', responsibleManagerId);
  params.set('skipCount', String(page * pageSize));
  params.set('maxResultCount', String(pageSize));
  params.set('sorting', 'shortName asc');
  return params.toString();
}

export function customerDirectoryExportHref(
  search: string,
  filters: CustomerDirectoryFilters,
  responsibleManagerId?: string,
) {
  const query = legacySearchParams(search, filters, responsibleManagerId).toString();
  return `/api/v1/reports/customers${query ? `?${query}` : ''}`;
}
