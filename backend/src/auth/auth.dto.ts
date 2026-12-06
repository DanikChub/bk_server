import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class LoginDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  userName!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  password!: string;

  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @IsOptional()
  @Matches(/^(?:\d{6}|[23456789BCDFGHJKMNPQRTVWXY]{5}-[23456789BCDFGHJKMNPQRTVWXY]{5})$/)
  authenticatorCode?: string;
}

export class AuthenticatorCodeDto {
  @IsString()
  @Matches(/^(?:\d{6}|[23456789BCDFGHJKMNPQRTVWXY]{5}-[23456789BCDFGHJKMNPQRTVWXY]{5})$/)
  code!: string;
}

export class ContactEmailCodeDto {
  @IsString()
  @Matches(/^\d{6}$/)
  code!: string;
}

export class RegisterDto {
  @IsUUID()
  tenantId!: string | null;

  @IsString()
  @MinLength(1)
  @MaxLength(246)
  @Matches(/^[a-zA-Z0-9\-._@+]+$/)
  login!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  password!: string;

  @IsEmail()
  @MaxLength(256)
  email!: string;

  @IsString()
  @MaxLength(64)
  firstName!: string;

  @IsString()
  @MaxLength(64)
  lastName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  middleName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(16)
  phoneNumber?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  jobPost?: string;

  @IsOptional()
  @IsDateString({ strict: true })
  dateOfBirthDay?: string;
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  currentPassword!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  newPassword!: string;
}

export class RequestPasswordResetDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  userName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  tenant?: string | null;
}

export class CompletePasswordResetDto {
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  token!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(1024)
  newPassword!: string;
}

export class AssignRolesDto {
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  roleIds!: string[];
}

export class CreateRoleDto {
  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  @Matches(/\S/)
  name!: string;
}

export class UpdateRoleDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  @Matches(/\S/)
  name!: string;
}

export class ReplaceRolePermissionsDto {
  @IsArray()
  @ArrayMaxSize(128)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(128, { each: true })
  permissions!: string[];
}

export class GrantDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  name!: string;

  @IsBoolean()
  granted!: boolean;
}

export class ActiveDto {
  @IsBoolean()
  active!: boolean;
}

export class ResetPasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(1024)
  newPassword!: string;
}
