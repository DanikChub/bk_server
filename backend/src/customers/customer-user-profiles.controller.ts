import {
  BadRequestException,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthRequest } from '../auth/auth.guard';
import { CustomerAvatarUpload, CustomersService } from './customers.service';

@Controller('app/customer-user-profiles')
export class CustomerUserProfilesCompatibilityController {
  constructor(private readonly customers: CustomersService) {}

  @Post('upload-avatar/:customerUserId')
  @HttpCode(204)
  @UseInterceptors(FileInterceptor('request'))
  uploadAvatar(
    @Param('customerUserId', ParseUUIDPipe) customerUserId: string,
    @UploadedFile() file: CustomerAvatarUpload,
    @Req() request: AuthRequest,
  ) {
    if (!file) throw new BadRequestException('Изображение отсутствует.');
    return this.customers.uploadLegacyCustomerUserAvatar(
      customerUserId,
      file,
      request.principal,
    );
  }
}
