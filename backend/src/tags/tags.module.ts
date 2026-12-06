import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { TicketsModule } from '../tickets/tickets.module';
import { TagsController } from './tags.controller';
import { TagsService } from './tags.service';

@Module({
  imports: [DatabaseModule, TicketsModule],
  controllers: [TagsController],
  providers: [TagsService],
})
export class TagsModule {}
