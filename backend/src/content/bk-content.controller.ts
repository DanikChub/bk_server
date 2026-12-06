import { Controller, Get, Param, Query } from '@nestjs/common';
import { BkContentService } from './bk-content.service';

@Controller('bk-content')
export class BkContentController {
  constructor(private readonly content: BkContentService) {}

  @Get(':kind')
  list(@Param('kind') kind: string, @Query() query: Record<string, string | undefined>) {
    return this.content.list(kind, query);
  }
}
