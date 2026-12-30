import {
  Body,
  BadRequestException,
  Controller,
  Delete,
  Get,
  HttpCode,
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
import { FileInterceptor } from '@nestjs/platform-express';
import { Response } from 'express';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import { CreateEventDto } from '../events/events.dto';
import { requestCulture } from '../localization/request-culture';
import {
  CreateCustomerDto,
  CreateCustomerCompactModalDto,
  CustomerEditorDto,
  CustomerUserCreateDto,
  CustomerUserRatingDto,
  CustomerUserUpdateDto,
  CustomerContractsQueryDto,
  CustomerEventsQueryDto,
  CustomerListQueryDto,
  CustomerManagerDto,
  CustomerManagersQueryDto,
  CustomerTicketsQueryDto,
  CustomerUsersQueryDto,
  SetCustomerContactDto,
  SetCustomerResponsibleManagerDto,
  UpdateCustomerDto,
} from './customers.dto';
import {
  CustomerCreatedResponse,
  CustomerContractStatisticsResponse,
  CustomerContractsResponse,
  CustomerEventsResponse,
  CustomerListResponse,
  CustomerMonthlyStatisticsResponse,
  CustomerResponse,
  CustomerServicePackageResponse,
  CustomerTicketsResponse,
  CustomerUsersResponse,
} from './customers.responses';
import { CustomerAvatarUpload, CustomersService } from './customers.service';

@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get('users/by-identity/:identityUserId/avatar')
  @RequirePermissions('UserManagement.Get')
  async customerUserAvatarByIdentityId(
    @Param('identityUserId', ParseUUIDPipe) identityUserId: string,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.streamCustomerUserAvatar(
      await this.customers.customerUserAvatarByIdentityId(
        identityUserId,
        request.principal,
      ),
      response,
    );
  }

  @Post('users/by-identity/:identityUserId/avatar')
  @RequirePermissions('UserManagement.Edit')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  uploadCustomerUserAvatarByIdentityId(
    @Param('identityUserId', ParseUUIDPipe) identityUserId: string,
    @UploadedFile() file: CustomerAvatarUpload,
    @Req() request: AuthRequest,
  ) {
    if (!file) throw new BadRequestException('Изображение отсутствует.');
    return this.customers.uploadCustomerUserAvatarByIdentityId(
      identityUserId,
      file,
      request.principal,
    );
  }

  @Get(':id/users/:userId/avatar')
  @RequirePermissions('EmployeeManagement.Get')
  async customerUserAvatar(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.streamCustomerUserAvatar(
      await this.customers.customerUserAvatar(id, userId, request.principal),
      response,
    );
  }

  @Post(':id/users/:userId/avatar')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024, files: 1 },
    }),
  )
  uploadCustomerUserAvatar(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @UploadedFile() file: CustomerAvatarUpload,
    @Req() request: AuthRequest,
  ) {
    if (!file) throw new BadRequestException('Изображение отсутствует.');
    return this.customers.uploadCustomerUserAvatar(id, userId, file, request.principal);
  }

  private streamCustomerUserAvatar(
    avatar: Awaited<ReturnType<CustomersService['customerUserAvatar']>>,
    response: Response,
  ) {
    if (!avatar) {
      response.status(204).end();
      return;
    }
    response.setHeader('Content-Type', avatar.contentType);
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Cache-Control', 'private, no-store');
    avatar.stream.pipe(response);
  }

  @Get(':id/contracts/:contractId/statistics/constraints')
  contractConstraintStatistics(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contractId', ParseUUIDPipe) contractId: string,
  ): Promise<CustomerContractStatisticsResponse[]> {
    void id;
    return this.customers.contractConstraintStatistics(contractId);
  }

  @Get(':id/statistics')
  @RequirePermissions('CustomerManagement.Get')
  statistics(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('includeCatalogs') includeCatalogs?: string,
  ): Promise<CustomerMonthlyStatisticsResponse[]> {
    return this.customers.statistics(id, includeCatalogs === 'true');
  }

  @Get(':id/contracts')
  @RequirePermissions('CustomerManagement.Get')
  contracts(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CustomerContractsQueryDto,
    @Req() request: AuthRequest,
  ): Promise<CustomerContractsResponse> {
    return this.customers.contracts(id, query, request.principal);
  }

  @Get(':id/contracts/statuses')
  @RequirePermissions('CustomerManagement.Get')
  contractStatuses(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.customers.contractStatuses(id, request.principal);
  }

  @Get(':id/service-packages')
  @RequirePermissions('CustomerManagement.Get')
  activeServicePackages(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ): Promise<CustomerServicePackageResponse[]> {
    return this.customers.activeServicePackages(id, request.principal);
  }

  @Get(':id/contracts/:contractId/service-packages')
  @RequirePermissions('CustomerManagement.Get')
  activeContractServicePackages(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('contractId', ParseUUIDPipe) contractId: string,
    @Req() request: AuthRequest,
  ): Promise<CustomerServicePackageResponse[]> {
    return this.customers.activeContractServicePackages(
      id,
      contractId,
      request.principal,
    );
  }

  @Get(':id/events')
  @RequirePermissions('CustomerManagement.Get')
  events(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CustomerEventsQueryDto,
    @Req() request: AuthRequest,
  ): Promise<CustomerEventsResponse> {
    return this.customers.events(id, query);
  }

  @Get(':id/users')
  // The service also permits the staff member who created this customer.
  users(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CustomerUsersQueryDto,
    @Req() request: AuthRequest,
  ): Promise<CustomerUsersResponse> {
    return this.customers.users(id, query, request.principal);
  }

  @Get(':id/managers')
  @RequirePermissions('ManagerManagement.Get')
  managers(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CustomerManagersQueryDto,
    @Req() request: AuthRequest,
  ) {
    return this.customers.managers(id, query, request.principal);
  }

  @Post(':id/managers')
  @RequirePermissions('ManagerManagement.Create')
  addManager(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CustomerManagerDto,
    @Req() request: AuthRequest,
  ) {
    return this.customers.addManager(id, input.managerId, request.principal);
  }

  @Delete(':id/managers/:managerId')
  @RequirePermissions('ManagerManagement.Delete')
  deleteManager(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('managerId', ParseUUIDPipe) managerId: string,
    @Req() request: AuthRequest,
  ) {
    return this.customers.deleteManager(id, managerId, request.principal);
  }

  @Get(':id/users/:userId')
  getUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() request: AuthRequest,
  ) {
    return this.customers.getUser(id, userId, request.principal);
  }

  @Get(':id/users/:userId/ratings')
  @RequirePermissions('EmployeeManagement.Get')
  getUserRatings(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() request: AuthRequest,
  ) {
    return this.customers.getUserRatings(id, userId, request.principal);
  }

  @Post(':id/users/:userId/ratings')
  @RequirePermissions('EmployeeManagement.Edit')
  rateUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() input: CustomerUserRatingDto,
    @Req() request: AuthRequest,
  ) {
    return this.customers.rateUser(id, userId, input, request.principal);
  }

  @Post(':id/users/:userId/events')
  createUserEvent(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() input: CreateEventDto,
    @Req() request: AuthRequest,
  ) {
    const event = plainToInstance(CreateEventDto, input);
    if (validateSync(event, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные события.');
    }
    return this.customers.createUserEvent(id, userId, event, request.principal);
  }

  @Post(':id/users')
  @RequirePermissions('EmployeeManagement.Create')
  createUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CustomerUserCreateDto,
    @Req() request: AuthRequest,
  ) {
    return this.customers.createUser(id, input, request.principal);
  }

  @Put(':id/users/:userId')
  updateUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() input: CustomerUserUpdateDto,
    @Req() request: AuthRequest,
  ) {
    return this.customers.updateUser(id, userId, input, request.principal);
  }

  @Delete(':id/users/:userId')
  @RequirePermissions('EmployeeManagement.Delete')
  deleteUser(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @Req() request: AuthRequest,
  ) {
    return this.customers.deleteUser(id, userId, request.principal);
  }

  @Get(':id/tickets')
  @RequirePermissions('Ticket.Get')
  tickets(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CustomerTicketsQueryDto,
    @Req() request: AuthRequest,
  ): Promise<CustomerTicketsResponse> {
    return this.customers.tickets(id, query, request.principal);
  }

  @Get()
  @RequirePermissions('CustomerManagement.Get')
  list(
    @Query() query: CustomerListQueryDto,
    @Req() request: AuthRequest,
  ): Promise<CustomerListResponse> {
    return this.customers.list(query, request.principal);
  }

  @Get(':id')
  @RequirePermissions('CustomerManagement.Get')
  get(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ): Promise<CustomerResponse> {
    return this.customers.get(id, request.principal);
  }

  @Get(':id/edit-form')
  @RequirePermissions('CustomerManagement.Get')
  editor(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.customers.editor(id, request.principal);
  }

  @Put(':id/edit-form')
  @RequirePermissions('CustomerManagement.Edit')
  saveEditor(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CustomerEditorDto,
    @Req() request: AuthRequest,
  ) {
    return this.customers.saveEditor(
      id,
      input,
      request.principal,
      requestCulture(request),
    );
  }

  @Post('editor')
  @RequirePermissions('CustomerManagement.Create')
  createFromEditor(@Body() input: CustomerEditorDto, @Req() request: AuthRequest) {
    return this.customers.saveEditor(
      undefined,
      input,
      request.principal,
      requestCulture(request),
    );
  }

  @Put(':id')
  @RequirePermissions('CustomerManagement.Edit')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateCustomerDto,
    @Req() request: AuthRequest,
  ): Promise<CustomerResponse> {
    return this.customers.update(id, input, request.principal);
  }

  @Put(':id/contact')
  @RequirePermissions('CustomerManagement.Edit')
  setContact(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SetCustomerContactDto,
    @Req() request: AuthRequest,
  ): Promise<void> {
    return this.customers.setContact(id, input, request.principal);
  }

  @Put(':id/responsible-manager')
  @RequirePermissions('CustomerManagement.Edit')
  setResponsibleManager(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SetCustomerResponsibleManagerDto,
    @Req() request: AuthRequest,
  ): Promise<void> {
    return this.customers.setResponsibleManager(id, input, request.principal);
  }

  @Post()
  @RequirePermissions('CustomerManagement.Create', 'EmployeeManagement.Create')
  create(
    @Body() input: CreateCustomerDto,
    @Req() request: AuthRequest,
  ): Promise<CustomerCreatedResponse> {
    return this.customers.create(input, request.principal, requestCulture(request));
  }

  @Post('compact-modal')
  @HttpCode(204)
  @RequirePermissions('CustomerManagement.Create', 'EmployeeManagement.Create')
  createCompactModal(
    @Body() input: CreateCustomerCompactModalDto,
    @Req() request: AuthRequest,
  ): Promise<void> {
    return this.customers.createCompactModal(
      input,
      request.principal,
      requestCulture(request),
    );
  }

  @Delete(':id')
  @RequirePermissions('CustomerManagement.Delete')
  delete(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthRequest,
  ): Promise<{ success: boolean }> {
    return this.customers.delete(id, request.principal);
  }
}
