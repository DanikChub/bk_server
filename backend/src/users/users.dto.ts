import { Type } from 'class-transformer';
import {
  IsEmail,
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

export class UserDirectoryQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(200)
  maxResultCount = 10;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  searchStr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  searchFullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  searchJobPost?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  searchDirection?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  searchTenantShortName?: string;

  @IsOptional()
  @IsUUID()
  searchResponsibleManagerId?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  searchActualizationTime?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  searchByActive?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  sorting?: string;
}

export class BirthdayRangeQueryDto {
  @IsDateString({ strict: true })
  start!: string;

  @IsDateString({ strict: true })
  end!: string;
}

export class IdentityDirectoryQueryDto {
  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  take = 30;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  search?: string;
}

export class CreateTenantUserDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  userName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  password!: string;

  @IsEmail()
  @MaxLength(256)
  email!: string;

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
  @MaxLength(1000)
  jobPost?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  phoneNumber?: string;

  @IsDateString({ strict: true })
  dateOfBirth!: string;

  @IsOptional()
  @IsUUID()
  tenantId?: string | null;
}

export class UpdateCustomerUserProfileDto {
  @IsOptional()
  @IsEmail()
  @MaxLength(256)
  email?: string;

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
  @MaxLength(16)
  phone?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  middleName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  jobPost?: string;

  @IsOptional()
  @IsDateString()
  birthday?: string | null;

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

export class CreateCustomerUserProfileDto {
  @IsUUID()
  id!: string;

  @IsUUID()
  identityUserId!: string;

  @IsOptional()
  @IsUUID()
  userAvatarFileId?: string | null;

  @IsOptional()
  @IsUUID()
  tenantId?: string | null;

  @IsOptional()
  @IsString()
  firstName?: string | null;

  @IsOptional()
  @IsString()
  lastName?: string | null;

  @IsOptional()
  @IsString()
  middleName?: string | null;

  @IsOptional()
  @IsString()
  jobPost?: string | null;

  @IsOptional()
  @IsDateString()
  dateOfBirthDay?: string | null;

  @IsOptional()
  @IsString()
  note?: string | null;

  @IsOptional()
  @IsString()
  country?: string | null;

  @IsOptional()
  @IsString()
  city?: string | null;

  @IsOptional()
  @IsString()
  street?: string | null;
}
