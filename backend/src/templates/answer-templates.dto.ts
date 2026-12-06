import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class AnswerTemplateInputDto {
  @IsOptional()
  @IsString()
  Title?: string | null;

  @IsOptional()
  @IsString()
  Description?: string | null;

  @IsOptional()
  @IsBoolean()
  IsActive?: boolean;
}

export class AnswerTemplateListQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skipCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  skip?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  maxResultCount?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  take?: number;

  @IsOptional()
  @IsString()
  sorting?: string;

  @IsOptional()
  @IsString()
  @IsIn(['all', 'active', 'inactive'])
  filter?: string;

  @IsOptional()
  @IsString()
  search?: string;
}
