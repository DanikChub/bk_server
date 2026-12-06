import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { StoriesController, StoriesClientController } from './stories.controller';
import { StoriesService } from './stories.service';

@Module({
  imports: [DatabaseModule],
  controllers: [StoriesController, StoriesClientController],
  providers: [StoriesService],
})
export class StoriesModule {}
