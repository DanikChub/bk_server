import { Controller, Get, Param, Query } from '@nestjs/common';
import { ContentService } from './content.service';

@Controller('content')
export class ContentController {
  constructor(private readonly content: ContentService) {}

  @Get(':kind')
  list(@Param('kind') kind: string, @Query() query: Record<string, string | undefined>) {
    return this.content.list(kind, query);
  }
}
