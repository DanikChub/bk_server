import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsInt,
  IsOptional,
  IsString,
  IsIn,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class EmployeeDirectoryQueryDto {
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
  @MaxLength(256)
  searchFirstName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  searchLastName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  searchMiddleName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  searchDateOfBirthDay?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  searchJobPost?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  search?: string;

  @IsOptional()
  @IsIn(['active', 'inactive'])
  searchByActive?: 'active' | 'inactive';

  @IsOptional()
  @IsString()
  @MaxLength(128)
  sorting?: string;
}

export class CreateEmployeeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  login!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  password!: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(256)
  email?: string;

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
  @MaxLength(2000)
  jobPost?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  department?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  personalPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  workPhone?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  employmentStartDate?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  employmentEndDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  phone?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  birthday?: string;

  @IsOptional()
  @IsUUID()
  userAvatarFileId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(256, { each: true })
  roleNames: string[] = [];
}

export class UpdateEmployeeDto {
  @IsOptional()
  @IsString()
  @MaxLength(1024)
  password?: string;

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
  @MaxLength(2000)
  jobPost?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  department?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  personalPhone?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  workPhone?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  employmentStartDate?: string | null;

  @IsOptional()
  @IsDateString({ strict: true })
  employmentEndDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(256)
  email?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  birthday?: string;

  @IsOptional()
  @IsUUID()
  userAvatarFileId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @MaxLength(256, { each: true })
  roleNames?: string[];
}
