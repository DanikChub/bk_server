import { IsDateString } from 'class-validator';

export class CalendarDateRangeQueryDto {
  @IsDateString({ strict: true })
  startDate!: string;

  @IsDateString({ strict: true })
  endDate!: string;
}
