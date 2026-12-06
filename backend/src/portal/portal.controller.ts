import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { IsBoolean, IsDateString, IsEmail, IsString, MaxLength } from 'class-validator';
import { Response } from 'express';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import { PortalAvatarUpload, PortalService } from './portal.service';

class UpdatePortalProfileDto {
  @IsString()
  @MaxLength(256)
  firstName!: string;

  @IsString()
  @MaxLength(256)
  lastName!: string;

  @IsString()
  @MaxLength(256)
  middleName!: string;

  @IsString()
  @MaxLength(1000)
  position!: string;

  @IsString()
  @MaxLength(16)
  phone!: string;

  @IsEmail()
  @MaxLength(256)
  email!: string;

  @IsString()
  @MaxLength(40)
  birthDate!: string;
}

class CompletePortalEventDto {
  @IsBoolean()
  completed!: boolean;
}

class CreatePortalEventDto {
  @IsString()
  @MaxLength(500)
  title!: string;

  @IsString()
  @MaxLength(10_000)
  description!: string;

  @IsDateString({ strict: true })
  eventDate!: string;
}

@Controller('portal')
export class PortalController {
  constructor(private readonly portal: PortalService) {}

  @Get()
  snapshot(@Req() request: AuthRequest) {
    return this.portal.snapshot(request.principal);
  }

  @Get('tickets/:id/conversation')
  ticketConversation(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.portal.ticketConversation(id, request.principal);
  }

  @Get('avatar')
  async avatar(@Req() request: AuthRequest, @Res() response: Response) {
    const avatar = await this.portal.avatar(request.principal);
    response.setHeader('Content-Type', avatar.contentType);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');
    avatar.stream.pipe(response);
  }

  @Post('avatar')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  uploadAvatar(@UploadedFile() file: PortalAvatarUpload, @Req() request: AuthRequest) {
    if (!file) throw new BadRequestException('Изображение отсутствует.');
    return this.portal.uploadAvatar(request.principal, file);
  }

  @Patch('profile')
  updateProfile(@Body() body: UpdatePortalProfileDto, @Req() request: AuthRequest) {
    return this.portal.updateProfile(request.principal, body);
  }

  @Post('events')
  createEvent(@Body() body: CreatePortalEventDto, @Req() request: AuthRequest) {
    return this.portal.createEvent(request.principal, body);
  }

  @Post('events/:id')
  completeEvent(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CompletePortalEventDto,
    @Req() request: AuthRequest,
  ) {
    return this.portal.completeEvent(request.principal, id, body.completed);
  }
}
