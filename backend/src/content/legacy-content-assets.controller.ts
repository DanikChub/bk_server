import {
  Controller,
  Get,
  InternalServerErrorException,
  Param,
  ParseUUIDPipe,
  Req,
  Res,
} from '@nestjs/common';
import { Response } from 'express';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import { PrismaService } from '../database/prisma.service';
import { getObject } from '../storage/s3';

@Controller('assets')
export class LegacyContentAssetsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('public/:fileId')
  async avatarByFileId(
    @Param('fileId', ParseUUIDPipe) fileId: string,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    const stream = await getObject('public', request.principal.tenantId, fileId);
    response.setHeader('Content-Type', 'image/jpeg');
    response.setHeader('Cache-Control', 'private, no-store');
    stream.on('error', (error) => response.destroy(error));
    stream.pipe(response);
  }

  @Get('public-avatar/:employeeId')
  @RequirePermissions('EmployeeProfileManagement.Get')
  async publicAvatarByEmployeeId(
    @Param('employeeId', ParseUUIDPipe) employeeId: string,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    const employee = await this.prisma.employeeProfile.findFirst({
      where: { id: employeeId },
      select: { userAvatarFileId: true },
    });
    if (!employee) throw new InternalServerErrorException();
    const stream = await getObject(
      'public',
      request.principal.tenantId,
      employee.userAvatarFileId ?? '',
    );
    response.setHeader('Content-Type', 'image/jpeg');
    response.setHeader('Cache-Control', 'private, no-store');
    stream.on('error', (error) => response.destroy(error));
    stream.pipe(response);
  }
}
