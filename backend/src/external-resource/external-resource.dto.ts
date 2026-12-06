import { IsString, MaxLength, MinLength } from 'class-validator';

export class ExternalResourceQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  resId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2048)
  source!: string;
}
