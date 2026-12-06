import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import {
  ActiveDto,
  AssignRolesDto,
  CreateRoleDto,
  GrantDto,
  ReplaceRolePermissionsDto,
  ResetPasswordDto,
  UpdateRoleDto,
} from '../auth/auth.dto';
import { AuthService } from '../auth/auth.service';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import { AccessService } from './access.service';

@Controller('access')
export class AccessController {
  constructor(
    private readonly access: AccessService,
    private readonly auth: AuthService,
  ) {}

  @Get('permissions')
  catalog(@Req() request: AuthRequest) {
    return this.access.catalog(request.principal);
  }

  @Get('roles')
  @RequirePermissions('AbpIdentity.Roles')
  roles(
    @Req() request: AuthRequest,
    @Query('tenantId', new ParseUUIDPipe({ optional: true })) tenantId?: string,
  ) {
    return this.access.roles(request.principal, tenantId);
  }

  @Get('roles/:id')
  @RequirePermissions('AbpIdentity.Roles')
  role(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.access.role(id, request.principal);
  }

  @Post('roles')
  @RequirePermissions('AbpIdentity.Roles.Create')
  create(@Body() input: CreateRoleDto, @Req() request: AuthRequest) {
    return this.access.createRole(input, request.principal);
  }

  @Patch('roles/:id')
  @RequirePermissions('AbpIdentity.Roles.Update')
  updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateRoleDto,
    @Req() request: AuthRequest,
  ) {
    return this.access.updateRole(id, input, request.principal);
  }

  @Delete('roles/:id')
  @RequirePermissions('AbpIdentity.Roles.Delete')
  deleteRole(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.access.deleteRole(id, request.principal);
  }

  @Get('roles/:id/permissions')
  @RequirePermissions('AbpIdentity.Roles.ManagePermissions')
  roleGrants(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.access.grants('role', id, request.principal);
  }

  @Put('roles/:id/permissions')
  @RequirePermissions('AbpIdentity.Roles.ManagePermissions')
  roleGrant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: GrantDto,
    @Req() request: AuthRequest,
  ) {
    return this.access.grant('role', id, input, request.principal);
  }

  @Put('roles/:id/permissions/replace')
  @RequirePermissions('AbpIdentity.Roles.ManagePermissions')
  replaceRolePermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ReplaceRolePermissionsDto,
    @Req() request: AuthRequest,
  ) {
    return this.access.replaceRolePermissions(id, input, request.principal);
  }

  @Get('users/:id/permissions')
  @RequirePermissions('AbpIdentity.Users.ManagePermissions')
  userGrants(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.access.grants('user', id, request.principal);
  }

  @Put('users/:id/permissions')
  @RequirePermissions('AbpIdentity.Users.ManagePermissions')
  userGrant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: GrantDto,
    @Req() request: AuthRequest,
  ) {
    return this.access.grant('user', id, input, request.principal);
  }

  @Put('users/:id/permissions/replace')
  @RequirePermissions('AbpIdentity.Users.ManagePermissions')
  replaceUserPermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ReplaceRolePermissionsDto,
    @Req() request: AuthRequest,
  ) {
    return this.access.replaceUserPermissions(id, input, request.principal);
  }

  @Put('users/:id/roles')
  @RequirePermissions('AbpIdentity.Users.Update')
  assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: AssignRolesDto,
    @Req() request: AuthRequest,
  ) {
    return this.access.assignRoles(id, input, request.principal);
  }

  @Put('users/:id/active')
  @RequirePermissions('UserManagement.Delete')
  active(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ActiveDto,
    @Req() request: AuthRequest,
  ) {
    return this.auth.setActive(id, input.active, request.principal);
  }

  @Put('users/:id/password')
  @RequirePermissions('EmployeeManagement.Edit')
  resetPassword(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ResetPasswordDto,
    @Req() request: AuthRequest,
  ) {
    return this.auth.resetPassword(id, input.newPassword, request.principal);
  }
}
