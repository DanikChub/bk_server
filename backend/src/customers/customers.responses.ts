import { RegisterResponse } from '../auth/auth.responses';

export interface CustomerCreatedResponse {
  id: string;
  tenantId: string;
  shortName: string;
  longName: string;
  address: string;
  displayName: string;
  isActive: boolean;
  adminUser: RegisterResponse;
}

export interface CustomerContactResponse {
  id: string;
  firstName: string | null;
  lastName: string | null;
  middleName: string | null;
  street: string | null;
  city: string | null;
  country: string | null;
  userAvatarFileId: string | null;
  dateOfBirthDay: Date | null;
  note: string | null;
  jobPost: string | null;
  tenantProfileDisplayName: string | null;
  email: string | null;
  phoneNumber: string | null;
  userName: string;
  isActive: boolean;
  creationTime: Date;
  creatorId: string | null;
  lastModificationTime: Date | null;
  lastModifierId: string | null;
  inn: string | null;
  kpp: string | null;
  site: string | null;
  identityUserId: string;
  tenantId: string | null;
}

export interface CustomerResponse {
  id: string;
  shortName: string;
  longName: string;
  address: string | null;
  siteUrl: string | null;
  description: string | null;
  innNumber: string | null;
  kppNumber: string | null;
  responsibleFullName: string | null;
  commentNotes: string | null;
  displayName: string | null;
  isActive: boolean;
  organizationType: string;
  hasContracts?: boolean;
  contractOwner: CustomerContactResponse | null;
  responsibleManagerId: string | null;
  responsibleManager: string;
  organizationName: string;
  servicePackagesData: string | null;
  regionId: string | null;
  regionName: string | null;
  email: string | null;
  phoneNumber: string | null;
  creationTime: Date;
  creatorId: string | null;
  lastModificationTime: Date | null;
  lastModifierId: string | null;
  deletionTime: Date | null;
  deleterId: string | null;
  isDeleted: boolean;
}

export interface CustomerListResponse {
  totalCount: number;
  items: CustomerResponse[];
}

export interface CustomerUserListItemResponse {
  id: string;
  identityUserId: string;
  firstName: string | null;
  lastName: string | null;
  middleName: string | null;
  jobPost: string | null;
  email: string | null;
  tenantProfileDisplayName: string | null;
  phoneNumber: string | null;
  userName: string;
  inn: string | null;
  kpp: string | null;
  site: string | null;
  note: string | null;
  country: string | null;
  city: string | null;
  street: string | null;
  creationTime: Date;
  creatorId: string | null;
  lastModificationTime: Date | null;
  lastModifierId: string | null;
  isActive: boolean;
  dateOfBirthDay: Date | null;
  userAvatarFileId: string | null;
  tenantId: string | null;
  averageRating: number | null;
  ratingCount: number;
}

export interface CustomerUsersResponse {
  totalCount: number;
  items: CustomerUserListItemResponse[];
}

export interface CustomerTicketListItemResponse {
  id: string;
  code: string;
  subject: string;
  statusName: string;
  statusDisplayName: string | null;
  statusStyle: string | null;
  ticketStatusName: string;
  ticketStatusDisplayName: string | null;
  ticketStatusStyle: string | null;
  ticketTypeName: string;
  ticketSectionName: string | null;
  creatorFirstName: string;
  creatorLastName: string;
  creatorFullName: string;
  responsibleLastName: string;
  responsibleFullName: string;
  customerShortName: string | null;
  dueDate: Date;
  tenantId: string | null;
  readByClientDate: Date | null;
  readBySpecialistDate: Date | null;
  lastTagName: string;
  servicePackageName: string;
  servicePackageStyle: string;
  creationTime: Date;
  lastModificationTime: Date | null;
}

export interface CustomerTicketsResponse {
  totalCount: number;
  items: CustomerTicketListItemResponse[];
}

export interface CustomerEventResponse {
  creatorFirstName: string;
  creatorLastName: string;
  action: string;
  subject: string;
  creationTime: Date;
  url: string;
  description: string | null;
}

export interface CustomerEventsResponse {
  totalCount: number;
  items: CustomerEventResponse[];
}

export interface CustomerContractResponse {
  id: string;
  name: string | null;
  tenantProfileShortName: string | null;
  contractStartDate: Date;
  contractFinishDate: Date;
  statusId: string;
  statusTitle: string | null;
  statusCode: string | null;
  servicePackageName: string;
  servicePackagesData: string | null;
  contractPayer: string | null;
  payerOrganizationId?: string | null;
  servicePackages: Array<{ id: string; name: string | null; style: string | null }>;
  constraintTypeContracts: null;
  tenantId: string | null;
  contractStatistics: null;
  creationTime: Date;
  creatorId: string | null;
  lastModificationTime: Date | null;
  lastModifierId: string | null;
  deletionTime: Date | null;
  deleterId: string | null;
  isDeleted: boolean;
}

export interface CustomerContractsResponse {
  totalCount: number;
  items: CustomerContractResponse[];
}

export interface CustomerServicePackageResponse {
  id: string;
  name: string | null;
  style: string | null;
  contractName: string | null;
  finishDate: Date;
}

export interface CustomerMonthlyStatisticsResponse {
  year: number;
  month: number;
  constraintsByMonths: Array<{ sum: number; maxCount: number; name: string | null }>;
  ticketSectionsByMonths: Array<{ count: number; name: string | null }>;
  ticketTypesByMonths: Array<{ count: number; name: string }>;
}

export interface CustomerContractStatisticsResponse {
  year: number;
  month: number;
  constraintsByMonths: Array<{ maxCount: number; sum: number; name: string | null }>;
}
