import {
  Body,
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
} from '@nestjs/common';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import {
  ContractListQueryDto,
  ContractWithDetailsDto,
  SetContractPackageDto,
  ContractCatalogListQueryDto,
  ContractStatusDto,
  ContractTagDto,
  CreateContractServicePackageDto,
  ServicePackageDto,
  UpdateContractDto,
  UpdateContractLimitDto,
} from './contracts.dto';
import { ContractsService } from './contracts.service';

@Controller()
export class ContractsController {
  constructor(private readonly contracts: ContractsService) {}

  @Get('contracts')
  @RequirePermissions('Contract', 'Contract.Get')
  list(@Query() query: ContractListQueryDto, @Req() request: AuthRequest) {
    return this.contracts.list(query, request.principal);
  }

  @Get('contracts/active')
  @RequirePermissions('Contract.Get')
  active(@Query('tenantId') tenantId: string | undefined, @Req() request: AuthRequest) {
    return this.contracts.active(tenantId, request.principal);
  }

  @Get('contracts/active/first')
  @RequirePermissions('Contract.Get')
  firstActive(
    @Query('tenantId') tenantId: string | undefined,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.firstActive(tenantId, request.principal);
  }

  @Get('contracts/tenants/:tenantId/service-packages')
  @RequirePermissions('Contract.Get')
  tenantServicePackages(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.tenantServicePackages(tenantId, request.principal);
  }

  @Get('contracts/tenants/:tenantId/inactive-service-packages')
  @RequirePermissions('Contract.Get')
  tenantInactiveServicePackages(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.tenantInactiveServicePackages(tenantId, request.principal);
  }

  @Get('contracts/tenants/:tenantId/all')
  allByTenant(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.allByTenant(tenantId, request.principal);
  }

  @Get('contracts/by-ticket/:ticketId')
  @RequirePermissions('Contract.Get')
  byTicket(@Param('ticketId') ticketId: string, @Req() request: AuthRequest) {
    return this.contracts.byTicket(ticketId, request.principal);
  }

  @Get('contracts/:id')
  @RequirePermissions('Contract', 'Contract.Get')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.contracts.get(id, request.principal);
  }

  @Get('contracts/:id/tags')
  @RequirePermissions('Contract')
  tags(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.contracts.tags(id, request.principal);
  }

  @Get('contracts/:id/settings')
  @RequirePermissions('Contract', 'Contract.Get')
  settings(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.contracts.constraintSettings(id, request.principal);
  }

  @Post('contracts/:id/tags')
  @RequirePermissions('Contract', 'Contract.Edit')
  createTag(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ContractTagDto,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.createTag(id, input, request.principal);
  }

  @Delete('contracts/:id/tags/:tagId')
  @RequirePermissions('Contract')
  deleteTag(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('tagId', ParseUUIDPipe) tagId: string,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.deleteTag(id, tagId, request.principal);
  }

  @Post('contracts')
  @RequirePermissions('Contract', 'Contract.Create')
  create(@Body() input: ContractWithDetailsDto, @Req() request: AuthRequest) {
    return this.contracts.create(input, request.principal);
  }

  @Put('contracts/:id')
  @RequirePermissions('Contract', 'Contract.Edit')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateContractDto,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.update(id, input, request.principal);
  }

  @Delete('contracts/:id')
  @RequirePermissions('Contract', 'Contract.Delete')
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.contracts.remove(id, request.principal);
  }

  @Post('contracts/:id/limits')
  @RequirePermissions('Contract', 'Contract.Edit')
  updateLimit(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateContractLimitDto,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.updateLimit(id, input, request.principal);
  }

  @Put('contracts/:id/service-package')
  @RequirePermissions('Contract', 'Contract.Edit')
  setPackage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SetContractPackageDto,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.setPackage(id, input, request.principal);
  }

  @Post('contracts/:id/service-packages')
  @RequirePermissions('Contract.Create')
  addPackage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: CreateContractServicePackageDto,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.addPackage(id, input, request.principal);
  }

  @Delete('contracts/:id/service-packages/:packageId')
  @RequirePermissions('Contract.Delete')
  deletePackageLink(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('packageId', ParseUUIDPipe) packageId: string,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.deletePackageLink(id, packageId, request.principal);
  }

  @Get('catalogs/contract-statuses')
  @RequirePermissions('Contract.Get')
  statuses(@Query('tenantId') tenantId: string | undefined, @Req() request: AuthRequest) {
    return this.contracts.statuses(tenantId, request.principal);
  }

  @Get('catalogs/constraint-types')
  @RequirePermissions('Contract')
  constraintTypes() {
    return this.contracts.constraintTypes();
  }

  @Get('catalogs/service-packages')
  @RequirePermissions('Contract.Get')
  servicePackages() {
    return this.contracts.servicePackages();
  }

  @Post('app/crud-service-package/to-list')
  @RequirePermissions('Contract.Get')
  @HttpCode(200)
  servicePackagesToList() {
    return this.contracts.legacyServicePackageList();
  }

  @Get('app/crud-service-package/service-pacakage')
  @RequirePermissions('Contract.Get')
  legacyServicePackages() {
    return this.contracts.legacyServicePackageList();
  }

  @Delete('app/crud-service-package/service-package-by-id')
  @RequirePermissions('Contract.Delete')
  @HttpCode(200)
  deleteLegacyServicePackageLink(
    @Query('contractId', ParseUUIDPipe) contractId: string,
    @Query('packageId', ParseUUIDPipe) packageId: string,
  ) {
    return this.contracts.deleteServicePackageById(contractId, packageId);
  }

  @Get('app/crud-service-package/service-package-by-tenant-id/:tenantId')
  @RequirePermissions('Contract.Get')
  servicePackagesByTenantId(
    @Param('tenantId', ParseUUIDPipe) tenantId: string,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.servicePackagesByTenantId(tenantId, request.principal);
  }

  @Get('contract-statuses')
  @RequirePermissions('ContractStatus.Get')
  listStatuses(@Query() query: ContractCatalogListQueryDto, @Req() request: AuthRequest) {
    return this.contracts.listStatuses(query, request.principal);
  }

  @Get('contract-statuses/by-code/:code')
  @RequirePermissions('ContractStatus.Get')
  statusByCode(@Param('code') code: string, @Req() request: AuthRequest) {
    return this.contracts.statusByCode(code, request.principal);
  }

  @Get('contract-statuses/:id')
  @RequirePermissions('ContractStatus.Get')
  getStatus(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.contracts.getStatus(id, request.principal);
  }

  @Post('contract-statuses')
  @RequirePermissions('ContractStatus.Create')
  createStatus(@Body() input: ContractStatusDto, @Req() request: AuthRequest) {
    return this.contracts.createStatus(input, request.principal);
  }

  @Put('contract-statuses/:id')
  @RequirePermissions('ContractStatus.Edit')
  updateStatus(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ContractStatusDto,
    @Req() request: AuthRequest,
  ) {
    return this.contracts.updateStatus(id, input, request.principal);
  }

  @Delete('contract-statuses/:id')
  @RequirePermissions('ContractStatus.Delete')
  deleteStatus(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.contracts.deleteStatus(id, request.principal);
  }

  @Get('service-packages')
  @RequirePermissions('ContractStatus.Get')
  listServicePackages(@Query() query: ContractCatalogListQueryDto) {
    return this.contracts.listServicePackages(query);
  }

  @Get('service-packages/:id')
  @RequirePermissions('ContractStatus.Get')
  getServicePackage(@Param('id', ParseUUIDPipe) id: string) {
    return this.contracts.getServicePackage(id);
  }

  @Post('service-packages')
  @RequirePermissions('ContractStatus.Create')
  createServicePackage(@Body() input: ServicePackageDto) {
    return this.contracts.createServicePackage(input);
  }

  @Put('service-packages/:id')
  @RequirePermissions('ContractStatus.Edit')
  updateServicePackage(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: ServicePackageDto,
  ) {
    return this.contracts.updateServicePackage(id, input);
  }

  @Delete('service-packages/:id')
  @RequirePermissions('ContractStatus.Delete')
  deleteServicePackage(@Param('id', ParseUUIDPipe) id: string) {
    return this.contracts.deleteServicePackage(id);
  }
}
