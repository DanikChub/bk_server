import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import {
  CreateEmployeeDto,
  EmployeeDirectoryQueryDto,
  UpdateEmployeeDto,
} from './employees.dto';
import { EmployeeAvatarUpload, EmployeesService } from './employees.service';

@Controller('employees')
export class EmployeesController {
  constructor(private readonly employees: EmployeesService) {}

  @Get()
  @RequirePermissions('EmployeeProfileManagement.Get')
  list(@Query() query: EmployeeDirectoryQueryDto, @Req() request: AuthRequest) {
    return this.employees.list(query, request.principal);
  }

  @Post()
  @RequirePermissions('EmployeeProfileManagement.Create')
  create(@Body() input: CreateEmployeeDto, @Req() request: AuthRequest) {
    return this.employees.create(input, request.principal);
  }

  @Get('all')
  @RequirePermissions('EmployeeProfileManagement.Get')
  all(@Req() request: AuthRequest) {
    return this.employees.all(request.principal);
  }

  @Get('active')
  @RequirePermissions('EmployeeProfileManagement.Get')
  active(@Req() request: AuthRequest) {
    return this.employees.all(request.principal, true);
  }

  @Get('by-username/:username')
  @RequirePermissions('EmployeeProfileManagement.Get')
  byUserName(@Param('username') username: string, @Req() request: AuthRequest) {
    return this.employees.byUserName(username, request.principal);
  }

  @Get('by-identity/:id')
  byIdentityId(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.employees.byIdentityId(id, request.principal);
  }

  @Get(':id/roles')
  @RequirePermissions('EmployeeProfileManagement.Get')
  roles(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.employees.roles(id, request.principal);
  }

  @Get(':id/password')
  @RequirePermissions('EmployeeProfileManagement.Create')
  password(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.employees.password(id, request.principal);
  }

  @Get(':id/avatar')
  async avatar(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.streamAvatar(await this.employees.avatar(id, request.principal), response);
  }

  @Get('by-identity/:id/avatar')
  async avatarByIdentityId(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.streamAvatar(
      await this.employees.avatarByIdentityId(id, request.principal),
      response,
    );
  }

  @Post(':id/avatar')
  @RequirePermissions('EmployeeProfileManagement.Edit')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  uploadAvatar(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: EmployeeAvatarUpload,
    @Req() request: AuthRequest,
  ) {
    if (!file) throw new BadRequestException('Изображение отсутствует.');
    return this.employees.uploadAvatar(id, file, request.principal);
  }

  @Post('by-identity/:id/avatar')
  @RequirePermissions('EmployeeProfileManagement.Edit')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  uploadAvatarByIdentityId(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: EmployeeAvatarUpload,
    @Req() request: AuthRequest,
  ) {
    if (!file) throw new BadRequestException('Изображение отсутствует.');
    return this.employees.uploadAvatarByIdentityId(id, file, request.principal);
  }

  @Get(':id')
  @RequirePermissions('EmployeeProfileManagement.Get')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.employees.get(id, request.principal);
  }

  @Put(':id')
  @RequirePermissions('EmployeeProfileManagement.Edit')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateEmployeeDto,
    @Req() request: AuthRequest,
  ) {
    return this.employees.update(id, input, request.principal);
  }

  private streamAvatar(
    avatar: Awaited<ReturnType<EmployeesService['avatar']>>,
    response: Response,
  ) {
    response.setHeader('Content-Type', 'application/octet-stream');
    response.setHeader('Cache-Control', 'public, max-age=180');
    if (!avatar) {
      createReadStream(resolve(process.cwd(), 'assets', 'default-avatar.png')).pipe(
        response,
      );
      return;
    }
    avatar.stream.pipe(response);
  }
}
