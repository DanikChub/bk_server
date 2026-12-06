import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { DatabaseModule } from '../database/database.module';
import { ContentController } from './content.controller';
import { ContentService } from './content.service';
import { BkContentController } from './bk-content.controller';
import { BkContentService } from './bk-content.service';
import { LegacyContentAssetsController } from './legacy-content-assets.controller';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [ContentController, BkContentController, LegacyContentAssetsController],
  providers: [ContentService, BkContentService],
})
export class ContentModule {}
