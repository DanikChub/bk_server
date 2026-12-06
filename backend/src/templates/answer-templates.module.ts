import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AnswerTemplatesController } from './answer-templates.controller';
import { AnswerTemplatesService } from './answer-templates.service';

@Module({
  imports: [DatabaseModule],
  controllers: [AnswerTemplatesController],
  providers: [AnswerTemplatesService],
  exports: [AnswerTemplatesService],
})
export class AnswerTemplatesModule {}
