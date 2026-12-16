import {
  IsBoolean,
  IsArray,
  ArrayMaxSize,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MaxLength,
  MinLength,
  ValidateIf,
  ValidateNested,
  IsUrl,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateCustomerDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  shortName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  longName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  address!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  displayName!: string;

  @IsOptional()
  @IsString()
  siteUrl?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @MaxLength(12)
  innNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(9)
  kppNumber?: string;

  @IsOptional()
  @IsString()
  commentNotes?: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  phoneNumber?: string;

  @IsOptional()
  @IsUUID()
  regionId?: string;

  @IsOptional()
  @IsUUID()
  responsibleManagerId?: string;

  @IsEmail()
  @MaxLength(256)
  adminEmail!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(246)
  adminLogin!: string;

  @IsString()
  @MinLength(3)
  @MaxLength(128)
  adminPassword!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  adminFullName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  adminJobPost!: string;

  @IsOptional()
  @IsDateString({ strict: true })
  adminDateOfBirthDay?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  adminPhoneNumber?: string;
}

export class CreateCustomerCompactModalDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  shortName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  longName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  address!: string;

  @IsString()
  @MinLength(1)
  displayName!: string;

  @IsOptional()
  @IsString()
  siteUrl?: string | null;

  @IsOptional()
  @IsString()
  contractEmail?: string | null;

  @IsOptional()
  @IsString()
  contractPhoneNumber?: string | null;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsString()
  innNumber?: string | null;

  @IsOptional()
  @IsString()
  kppNumber?: string | null;

  @IsOptional()
  @IsString()
  commentNotes?: string | null;

  @IsEmail()
  @MaxLength(256)
  adminEmailAddress!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  adminPassword!: string;
}

export class CustomerListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  maxResultCount = 10;

  @IsOptional()
  @IsString()
  searchStr?: string;

  @IsOptional()
  @IsString()
  searchAddress?: string;

  @IsOptional()
  @IsString()
  searchLongName?: string;

  @IsOptional()
  @IsString()
  searchShortName?: string;

  @IsOptional()
  @IsString()
  searchRegion?: string;

  @IsOptional()
  @IsUUID()
  searchServicePackageId?: string;

  @IsOptional()
  @IsString()
  searchByActive?: string;

  @IsOptional()
  @IsIn(['true'])
  requireContractForActive?: string;

  @IsOptional()
  @IsString()
  searchOrganizationType?: string;

  @IsOptional()
  @IsString()
  searchResponsibleManager?: string;

  @IsOptional()
  @IsUUID()
  searchResponsibleManagerId?: string;

  @IsOptional()
  @IsUUID()
  managerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  sorting?: string;
}

export class UpdateCustomerDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  shortName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  longName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  address?: string | null;

  @IsOptional()
  @IsString()
  displayName?: string | null;

  @IsOptional()
  @IsString()
  siteUrl?: string | null;

  @IsOptional()
  @IsString()
  description?: string | null;

  @IsOptional()
  @IsString()
  innNumber?: string | null;

  @IsOptional()
  @IsString()
  kppNumber?: string | null;

  @IsOptional()
  @IsString()
  commentNotes?: string | null;

  @IsOptional()
  @IsString()
  email?: string | null;

  @IsOptional()
  @IsString()
  phoneNumber?: string | null;

  @IsOptional()
  @IsUUID()
  regionId?: string | null;

  @IsOptional()
  @IsUUID()
  responsibleManagerId?: string | null;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class SetCustomerContactDto {
  @IsOptional()
  @IsUUID()
  customerUserProfileId?: string | null;
}

export class SetCustomerResponsibleManagerDto {
  @IsOptional()
  @IsUUID()
  responsibleManagerId?: string | null;
}

export class CustomerEditorCompanyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  LongName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  ShortName!: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  DisplayName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  INNNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  KPPNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  PhoneNumber?: string;

  @IsOptional()
  @IsString()
  Email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  SiteUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  Description?: string | null;

  @IsOptional()
  @IsUUID()
  RegionId?: string | null;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  Address!: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  CommentNotes?: string;
}

export class CustomerEditorMetaDto {
  @IsIn(['administration', 'institution', 'education', 'commercial'])
  organizationType!: string;

  @IsString()
  @MaxLength(5000)
  networkEdition!: string;

  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  subordinateIds!: string[];

  @ValidateIf((value: CustomerEditorMetaDto) => value.bitrixUrl !== '')
  @IsString()
  @IsUrl({ protocols: ['http', 'https'], require_protocol: true })
  @MaxLength(2048)
  bitrixUrl!: string;
}

export class CustomerEditorContactDto {
  @IsString()
  @MinLength(1)
  @MaxLength(384)
  fullName!: string;

  @IsString()
  @MaxLength(1000)
  jobPost!: string;

  @IsString()
  @MaxLength(16)
  phone!: string;

  @IsEmail()
  @MaxLength(256)
  email!: string;

  @IsOptional()
  @IsDateString({ strict: true })
  birthday?: string | null;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  userName!: string;

  @IsString()
  @MaxLength(1024)
  password!: string;
}

export class CustomerEditorDto {
  @ValidateNested()
  @Type(() => CustomerEditorCompanyDto)
  company!: CustomerEditorCompanyDto;

  @ValidateNested()
  @Type(() => CustomerEditorMetaDto)
  meta!: CustomerEditorMetaDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => CustomerEditorContactDto)
  contact?: CustomerEditorContactDto | null;

  @IsOptional()
  @IsUUID()
  responsibleManagerId?: string | null;
}

export class CustomerUserCreateDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  login!: string;

  @IsString()
  @MinLength(10)
  password!: string;

  @IsEmail()
  @MaxLength(256)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  middleName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  phoneNumber?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  jobPost?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  dateOfBirthDay?: string | null;

  @IsOptional()
  @IsUUID()
  userAvatarFileId?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(16, { each: true })
  phoneNumbers?: string[];
}

export class CustomerUserUpdateDto {
  @IsOptional()
  @IsString()
  @MaxLength(256)
  firstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  lastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  middleName?: string;

  @IsOptional()
  @IsString()
  jobPost?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  dateOfBirthDay?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  phoneNumber?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(16, { each: true })
  phoneNumbers?: string[];

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  country?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  city?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  street?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  note?: string | null;
}

export class CustomerEventsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  maxResultCount = 10;

  @IsDateString({ strict: true })
  startPeriod!: string;

  @IsDateString({ strict: true })
  endPeriod!: string;
}

export class CustomerContractsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  maxResultCount = 10;

  @IsOptional()
  @IsString()
  searchName?: string;

  @IsOptional()
  @IsString()
  searchContractStartDate?: string;

  @IsOptional()
  @IsString()
  searchContractFinishDate?: string;

  @IsOptional()
  @IsString()
  searchStatusId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  sorting?: string;
}

export class CustomerUsersQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  maxResultCount = 10;

  @IsOptional()
  @IsString()
  searchStr?: string;

  @IsOptional()
  @IsString()
  searchFirstName?: string;

  @IsOptional()
  @IsString()
  searchLastName?: string;

  @IsOptional()
  @IsString()
  searchMiddleName?: string;

  @IsOptional()
  @IsString()
  searchDateOfBirthDay?: string;

  @IsOptional()
  @IsString()
  searchJobPost?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  sorting?: string;
}

export class CustomerUserRatingDto {
  @IsInt()
  @Min(1)
  @Max(5)
  rating!: number;

  @IsString()
  @MaxLength(2000)
  comment = '';
}

export class CustomerManagersQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  maxResultCount = 10;
}

export class CustomerManagerDto {
  @IsUUID()
  managerId!: string;
}

export class CustomerTicketsQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  maxResultCount = 10;

  @IsOptional()
  @IsString()
  searchStr?: string;

  @IsOptional()
  @IsUUID()
  ticketStatusId?: string;

  @IsOptional()
  @IsUUID()
  servicePackageId?: string;

  @IsOptional()
  @IsUUID()
  managerId?: string;

  @IsOptional()
  @IsUUID()
  identityUserId?: string;

  @IsOptional()
  @IsUUID()
  responsibleId?: string;

  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @IsOptional()
  @IsString()
  searchTicketId?: string;

  @IsOptional()
  @IsString()
  searchSubject?: string;

  @IsOptional()
  @IsString()
  searchTicketStatusId?: string;

  @IsOptional()
  @IsUUID()
  searchTicketTypeId?: string;

  @IsOptional()
  @IsUUID()
  searchTagId?: string;

  @IsOptional()
  @IsUUID()
  searchTicketSectionId?: string;

  @IsOptional()
  @IsString()
  searchCreatorFullName?: string;

  @IsOptional()
  @IsString()
  searchResponsibleFullName?: string;

  @IsOptional()
  @IsString()
  searchCustomerShortName?: string;

  @IsOptional()
  @IsString()
  searchCustomerLongName?: string;

  @IsOptional()
  @IsString()
  searchCreationTime?: string;

  @IsOptional()
  @IsString()
  searchDueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  sorting?: string;
}
