import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsDateString,
  IsInt,
  IsOptional,
  IsNumber,
  IsString,
  Matches,
  IsUUID,
  IsArray,
  MinLength,
  ValidateIf,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class TicketListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  take = 10;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  maxResultCount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  searchStr?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  ticketStatusId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  status?: string;

  @IsOptional()
  @IsUUID()
  statusId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  searchTicketStatusId?: string;

  @IsOptional()
  @IsUUID()
  servicePackageId?: string;

  @IsOptional()
  @IsUUID()
  searchServicePackageId?: string;

  @IsOptional()
  @IsUUID()
  managerId?: string;

  @IsOptional()
  @IsUUID()
  identityUserId?: string;

  @IsOptional()
  @IsUUID()
  typeId?: string;

  @IsOptional()
  @IsUUID()
  searchTicketTypeId?: string;

  @IsOptional()
  @IsUUID()
  sectionId?: string;

  @IsOptional()
  @IsUUID()
  searchTicketSectionId?: string;

  @IsOptional()
  @IsUUID()
  tenantId?: string;

  @IsOptional()
  @IsUUID()
  responsibleId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  ticketId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  searchTicketId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  searchSubject?: string;

  @IsOptional()
  @IsUUID()
  searchTagId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  searchCreatorFullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  searchResponsibleFullName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  searchCustomerShortName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  searchCustomerLongName?: string;

  @IsOptional()
  @IsDateString()
  searchCreationTime?: string;

  @IsOptional()
  @IsDateString()
  searchDueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  sorting?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  favoritesOnly?: 'true' | 'false';

  @IsOptional()
  @IsIn(['active', 'closed'])
  statusGroup?: 'active' | 'closed';
}

export class TicketSectionListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  maxResultCount = 10;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  sorting?: string;
}

export class SpecialistWorkloadQueryDto {
  @IsDateString()
  start!: string;

  @IsDateString()
  end!: string;
}

export class TicketSectionDto {
  @IsOptional()
  @IsString()
  name?: string | null;
}

export class CreateTagDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  Name?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  tagName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  TagName?: string;

  @IsOptional()
  @IsUUID()
  tagId?: string;

  @IsOptional()
  @IsUUID()
  TagId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  ticketId?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  TicketId?: number;
}

export class ReplyTicketDto {
  @IsString()
  @MaxLength(1_000_000)
  description!: string;

  @IsOptional()
  @IsUUID()
  statusId?: string;

  @IsOptional()
  @IsBoolean()
  internal?: boolean;

  @IsOptional()
  @IsUUID()
  templateId?: string;

  @IsOptional()
  @IsUUID()
  constraintTypeId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  spent?: number;
}

export class CreateStandaloneTicketHistoryDto {
  @IsString()
  @Matches(/\S/)
  description!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  ticketId!: number;

  @IsUUID()
  ticketStatusId!: string;

  @IsOptional()
  @IsUUID()
  ticketHistoryId?: string;

  @IsOptional()
  @IsUUID()
  creatorId?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  type?: number;

  @IsOptional()
  @IsArray()
  attachments?: unknown[];
}

export class CreateAdminTicketHistoryDto {
  @IsOptional()
  @IsString()
  description?: string | null;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  ticketId!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  ticketHoursSpentHistoryCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  type?: number;

  @IsOptional()
  @IsUUID()
  constraintTypeId?: string;

  @IsOptional()
  @IsUUID()
  ticketStatusId?: string;

  @IsOptional()
  @IsUUID()
  answerTemplateId?: string;

  @IsOptional()
  @IsUUID()
  creatorId?: string | null;

  @IsOptional()
  @IsBoolean()
  isInternal?: boolean;
}

export class CreateTicketRenewalDto {
  @IsUUID()
  contractId!: string;

  @IsString()
  @MaxLength(1_000_000)
  description!: string;
}

export class SaveTicketDto {
  @IsString()
  @MaxLength(10000)
  subject!: string;

  @IsString()
  @MaxLength(1_000_000)
  description!: string;

  @IsUUID()
  ticketTypeId!: string;

  @IsOptional()
  @IsUUID()
  ticketSectionId?: string | null;

  @IsOptional()
  @IsUUID()
  contractId?: string | null;

  @IsOptional()
  @IsBoolean()
  draft?: boolean;
}

/** Compatibility DTO for TicketsAppService.CreateTicketAsync. */
export class LegacyCreateTicketDto {
  @IsString()
  subject!: string;

  @IsString()
  description!: string;

  @IsUUID()
  ticketTypeId!: string;

  @IsUUID()
  ticketStatusId!: string;

  @IsOptional()
  @IsUUID()
  tenantId?: string | null;

  @IsOptional()
  @IsUUID()
  ticketSectionId?: string | null;

  @IsUUID()
  creatorId!: string;

  @IsUUID()
  contractId!: string;

  @IsOptional()
  @IsArray()
  attachments?: unknown[];

  @IsOptional()
  @IsDateString()
  readByClientDate?: string | null;

  @IsOptional()
  @IsDateString()
  readBySpecialistDate?: string | null;
}

/** Full DTO used by the legacy TicketsAppService.UpdateTicketAsync operation. */
export class UpdateTicketDto {
  @IsString()
  @MaxLength(10000)
  subject!: string;

  @IsString()
  @MaxLength(1_000_000)
  description!: string;

  @IsUUID()
  ticketTypeId!: string;

  @IsOptional()
  @IsUUID()
  tenantId?: string | null;

  @IsUUID()
  ticketStatusId!: string;

  @IsOptional()
  @IsUUID()
  ticketSectionId?: string | null;

  @IsUUID()
  creatorId!: string;

  @IsUUID()
  contractId!: string;

  @IsOptional()
  @IsDateString()
  readByClientDate?: string | null;

  @IsOptional()
  @IsDateString()
  readBySpecialistDate?: string | null;
}

/** Partial edit payload accepted by the former Next.js /api/v1 adapter. */
export class UpdateTicketPatchDto {
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MinLength(1)
  @MaxLength(10000)
  subject?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @MaxLength(1_000_000)
  description?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsUUID()
  ticketTypeId?: string;

  @IsOptional()
  @IsUUID()
  ticketSectionId?: string | null;

  @IsOptional()
  @IsUUID()
  contractId?: string | null;

  @ValidateIf((_object, value) => value !== undefined)
  @IsUUID()
  statusId?: string;
}

export class SetTicketFavoriteDto {
  @IsBoolean()
  favorite!: boolean;
}

export class SetTicketRatingDto {
  @Type(() => Number)
  @IsNumber()
  rating!: number;

  @IsOptional()
  @IsString()
  @MaxLength(10_000)
  comment?: string | null;
}

export class UpdateTicketHistoryDescriptionDto {
  @IsString()
  @MaxLength(1_000_000)
  description!: string;
}

export class UpdateTicketDescriptionDto {
  @IsString()
  @MaxLength(1_000_000)
  description!: string;
}

export class AssignTicketDto {
  @IsOptional()
  @IsUUID()
  specialistId?: string | null;
}

export class UpdateTicketSectionDto {
  @IsOptional()
  @IsUUID()
  sectionId?: string | null;
}

export class UpdateTicketTypeDto {
  @IsUUID()
  typeId!: string;
}

export class UpdateTicketStatusDto {
  @IsUUID()
  statusId!: string;
}

export class SetTicketConstraintDto {
  @IsUUID()
  constraintTypeId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(2_147_483_647)
  value!: number;
}

export class UpdateTicketReadDto {
  @IsOptional()
  @IsDateString()
  ReadByClientDate?: string | null;

  @IsOptional()
  @IsDateString()
  ReadBySpecialistDate?: string | null;
}

export class TicketFavoriteListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  maxResultCount = 10;
}

export class TicketFilesQueryDto {
  @IsOptional()
  @IsIn(['all', 'ticket', 'history'])
  scope?: 'all' | 'ticket' | 'history';

  @IsOptional()
  @IsUUID()
  historyId?: string;
}

export class TicketMessageQueryDto {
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
  take = 10;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(200)
  maxResultCount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  sorting?: string;
}

export class CreateTicketMessageDto {
  @IsString()
  @MaxLength(1_000_000)
  comment!: string;
}

export class TicketHistoryQueryDto {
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
  take = 10;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(200)
  maxResultCount?: number;

  @IsOptional()
  @IsIn(['asc', 'desc', 'ASC', 'DESC'])
  direction?: 'asc' | 'desc' | 'ASC' | 'DESC';

  @IsOptional()
  @IsString()
  @MaxLength(100)
  sorting?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(6)
  type?: number;
}
