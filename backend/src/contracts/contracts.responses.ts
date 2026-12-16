export interface ContractListItem {
  id: string;
  name: string | null;
  contractStartDate: Date;
  contractFinishDate: Date;
  contractPayer: string | null;
  payerOrganizationId?: string | null;
  statusId: string;
  statusTitle: string | null;
  statusCode: string | null;
  tenantId: string | null;
  tenantProfileShortName: string | null;
  tenantProfileDisplayName: string | null;
  isDraft: boolean;
  isArchive: boolean;
  servicePackages: Array<{
    id: string;
    name: string | null;
    style: string | null;
    contractStartDate: Date;
    contractFinishDate: Date;
  }>;
  creationTime: Date;
  creatorId: string | null;
  lastModificationTime: Date | null;
  lastModifierId: string | null;
}

export interface ContractListResponse {
  totalCount: number;
  items: ContractListItem[];
}

export interface ContractDetailsResponse extends ContractListItem {
  settings: Array<{
    id: string;
    max: number;
    constraintTypeId: string;
    constraintTypeName: string | null;
  }>;
  tags: Array<{ id: string; name: string | null }>;
}

export interface ContractCatalogItem {
  id: string;
  name?: string | null;
  title?: string | null;
  code?: string | null;
  style?: string | null;
  tenantId?: string | null;
}
