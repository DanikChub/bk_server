import { Type } from 'class-transformer';
import {
  IsArray,
  ValidateNested,
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ContractListQueryDto {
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
  @IsUUID()
  tenantId?: string;

  @IsOptional()
  @IsUUID()
  managerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  searchName?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  searchContractStartDate?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  searchContractFinishDate?: string;

  @IsOptional()
  @IsUUID()
  searchStatusId?: string;

  @IsOptional()
  @IsUUID()
  searchServicePackageId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  searchTenantProfileShortName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  searchByActive?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  sorting?: string;
}

export class CreateContractDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  name!: string;

  @IsDateString({ strict: true })
  contractStartDate!: string;

  @IsDateString({ strict: true })
  contractFinishDate!: string;

  @IsUUID()
  tenantId!: string;

  @IsOptional()
  @IsUUID()
  statusId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  statusCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  contractPayer?: string | null;

  @IsOptional()
  @IsUUID()
  payerOrganizationId?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  creationTime?: string;
}

export class UpdateContractDto extends CreateContractDto {}

export class UpdateContractLimitDto {
  @IsUUID()
  constraintTypeId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2147483647)
  max!: number;
}

export class ContractWithDetailsDto extends CreateContractDto {
  @IsOptional()
  @IsUUID()
  servicePackageId?: string;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  tags?: string[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => UpdateContractLimitDto)
  limits?: UpdateContractLimitDto[];
}

export class SetContractPackageDto {
  @IsOptional()
  @IsUUID()
  servicePackageId?: string | null;
}

export class ContractStatusDto {
  @IsOptional()
  @IsUUID()
  tenantId?: string | null;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  title!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  code!: string;
}

export class ServicePackageDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  style?: string | null;
}

export class ContractCatalogListQueryDto {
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
  @MaxLength(100)
  sorting?: string;
}

export class ContractTagDto {
  @IsOptional()
  @IsUUID()
  tagId?: string;

  @IsOptional()
  @IsString()
  name?: string;
}

export class CreateContractServicePackageDto {
  @IsUUID()
  servicePackageId!: string;

  // Retained as optional compatibility fields for clients predating the
  // server-derived contract dates. The service intentionally ignores them.
  @IsOptional()
  @IsDateString({ strict: true })
  contractStartDate?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  contractFinishDate?: string;
}
