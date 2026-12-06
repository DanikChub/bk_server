import { Type } from 'class-transformer';
import { IsInt, IsOptional, IsUUID } from 'class-validator';

export class SetSpentTimeDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  @Type(() => Number)
  @IsInt()
  spent!: number;

  @IsUUID()
  constraintTypeId!: string;

  @IsUUID()
  ticketHistoryId!: string;
}
