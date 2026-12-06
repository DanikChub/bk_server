import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import {
  TenantProfileCreateUpdateDto,
  TenantProfileListQueryDto,
  TenantProfileProvisionDto,
} from './tenant-profiles.dto';
import { TenantProfilesService } from './tenant-profiles.service';

const GROUP = 'TenantProfileManagement';

@Controller('tenant-profiles')
export class TenantProfilesController {
  constructor(private readonly profiles: TenantProfilesService) {}

  @Get()
  @RequirePermissions(GROUP, `${GROUP}.Get`)
  list(@Query() query: TenantProfileListQueryDto) {
    return this.profiles.list(query);
  }

  @Get('tenant-profile-list')
  @RequirePermissions(GROUP, `${GROUP}.Get`)
  getTenantProfileList() {
    return this.profiles.getTenantProfileList();
  }

  @Post('provision')
  provision(@Body() input: TenantProfileProvisionDto, @Req() request: AuthRequest) {
    return this.profiles.provision(input, request.principal);
  }

  @Get(':id')
  @RequirePermissions(GROUP, `${GROUP}.Get`)
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.profiles.get(id);
  }

  @Post()
  @RequirePermissions(GROUP, `${GROUP}.Create`)
  create(@Body() input: TenantProfileCreateUpdateDto, @Req() request: AuthRequest) {
    return this.profiles.create(input, request.principal);
  }

  @Put(':id')
  @RequirePermissions(GROUP, `${GROUP}.Edit`)
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: TenantProfileCreateUpdateDto,
    @Req() request: AuthRequest,
  ) {
    return this.profiles.update(id, input, request.principal);
  }

  @Delete(':id')
  @RequirePermissions(GROUP, `${GROUP}.Delete`)
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    await this.profiles.delete(id, request.principal);
  }
}
