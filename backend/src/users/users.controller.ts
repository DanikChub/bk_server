import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import { ActiveDto, ResetPasswordDto } from '../auth/auth.dto';
import {
  BirthdayRangeQueryDto,
  CreateCustomerUserProfileDto,
  CreateTenantUserDto,
  IdentityDirectoryQueryDto,
  UpdateCustomerUserProfileDto,
  UserDirectoryQueryDto,
} from './users.dto';
import { UsersService } from './users.service';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('colleagues/:identityUserId')
  colleaguesByIdentityUserId(
    @Param('identityUserId', ParseUUIDPipe) identityUserId: string,
  ) {
    return this.users.colleaguesByIdentityUserId(identityUserId);
  }

  @Get('identities')
  @RequirePermissions('EmployeeManagement.Get')
  identities(@Query('tenantId', ParseUUIDPipe) tenantId: string) {
    return this.users.identityUsersByTenantId(tenantId);
  }

  @Get('identity-directory')
  @RequirePermissions('UserManagement.Get')
  identityDirectory(
    @Query() query: IdentityDirectoryQueryDto,
    @Req() request: AuthRequest,
  ) {
    return this.users.identityDirectory(query, request.principal);
  }

  @Get('customer-profiles/:profileId/identity')
  @RequirePermissions('EmployeeManagement.Get')
  customerUserIdentity(@Param('profileId', ParseUUIDPipe) profileId: string) {
    return this.users.customerUserIdentity(profileId);
  }

  @Get('customer-profiles/:profileId/roles')
  @RequirePermissions('EmployeeManagement.Get')
  customerUserRoles(@Param('profileId', ParseUUIDPipe) profileId: string) {
    return this.users.customerUserRoles(profileId);
  }

  @Get('customer-profiles/:profileId/password')
  @RequirePermissions('EmployeeProfileManagement.Create')
  customerUserPassword(@Param('profileId', ParseUUIDPipe) profileId: string) {
    return this.users.customerUserPassword(profileId);
  }

  @Put('customer-profiles/:profileId/password')
  @RequirePermissions('EmployeeManagement.Edit')
  resetCustomerUserPassword(
    @Param('profileId', ParseUUIDPipe) profileId: string,
    @Body() input: ResetPasswordDto,
    @Req() request: AuthRequest,
  ) {
    return this.users.resetCustomerUserPassword(
      profileId,
      input.newPassword,
      request.principal,
    );
  }

  @Put('customer-profiles/:profileId/active')
  @RequirePermissions('UserManagement.Delete')
  setCustomerUserProfileActive(
    @Param('profileId', ParseUUIDPipe) profileId: string,
    @Body() input: ActiveDto,
    @Req() request: AuthRequest,
  ) {
    return this.users.setCustomerUserProfileActive(
      profileId,
      input.active,
      request.principal,
    );
  }

  @Get('specialists')
  @RequirePermissions('EmployeeManagement.Get')
  specialists() {
    return this.users.specialists();
  }

  @Get('customer-profiles')
  @RequirePermissions('EmployeeManagement.Get')
  customerUserProfiles() {
    return this.users.customerUserProfiles();
  }

  @Post('customer-profiles')
  @RequirePermissions('EmployeeManagement.Create')
  createCustomerUserProfile(
    @Body() input: CreateCustomerUserProfileDto,
    @Req() request: AuthRequest,
  ) {
    return this.users.createCustomerUserProfile(input, request.principal);
  }

  @Get('by-identity/:id/profile')
  @RequirePermissions('EmployeeManagement.Get')
  customerUserProfileByIdentityId(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ) {
    return this.users.customerUserProfileByIdentityId(id, request.principal);
  }

  @Get('customer-profile')
  customerUserProfileByUserName(@Query('userName') userName: string) {
    return this.users.customerUserProfileByUserName(userName);
  }

  @Post('by-identity/:id/profile')
  @RequirePermissions('EmployeeManagement.Create')
  createCustomerUserProfileByIdentityId(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ) {
    return this.users.createCustomerUserProfileByIdentityId(id, request.principal);
  }

  @Patch('by-identity/:id/profile')
  @RequirePermissions('EmployeeManagement.Edit')
  updateCustomerUserProfileByIdentityId(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateCustomerUserProfileDto,
    @Req() request: AuthRequest,
  ) {
    return this.users.updateCustomerUserProfileByIdentityId(id, input, request.principal);
  }

  @Get()
  @RequirePermissions('UserManagement.Get')
  list(@Query() query: UserDirectoryQueryDto, @Req() request: AuthRequest) {
    return this.users.list(query);
  }

  @Post()
  @RequirePermissions('AbpIdentity.Users.Create')
  create(@Body() input: CreateTenantUserDto, @Req() request: AuthRequest) {
    return this.users.create(input, request.principal);
  }

  @Get('birthdays')
  @RequirePermissions('CustomerManagement.Get')
  birthdays(@Query() query: BirthdayRangeQueryDto, @Req() request: AuthRequest) {
    return this.users.birthdays(query, request.principal);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.get(id);
  }

  @Delete(':id')
  delete(@Param('id', ParseUUIDPipe) id: string) {
    return this.users.delete(id);
  }
}
