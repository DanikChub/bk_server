import { Type } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsEmail,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  MinLength,
  Min,
} from 'class-validator';

export class TenantProfileCreateUpdateDto {
  @IsUUID()
  id!: string;

  @IsString()
  @MaxLength(1000)
  shortName!: string;

  @IsString()
  @MaxLength(1000)
  longName!: string;

  @IsString()
  @MaxLength(2000)
  address!: string;
}

export class TenantProfileProvisionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  shortName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  longName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  address!: string;

  @IsEmail()
  @MaxLength(256)
  adminEmailAddress!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  adminPassword!: string;
}

export class TenantProfileListQueryDto {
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
