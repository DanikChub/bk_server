import { Module } from '@nestjs/common';
import { ExternalResourceController } from './external-resource.controller';
import { ExternalResourceService } from './external-resource.service';

@Module({
  controllers: [ExternalResourceController],
  providers: [ExternalResourceService],
})
export class ExternalResourceModule {}
