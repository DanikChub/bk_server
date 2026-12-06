import { Controller, ForbiddenException, Get, Req } from '@nestjs/common';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import { PrismaService } from '../database/prisma.service';

@Controller('catalogs')
export class CustomerEditorRegionsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('regions')
  @RequirePermissions('CustomerManagement.Get')
  async regions() {
    const items = await this.prisma.regions.findMany({
      select: { id: true, name: true, code: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return { items, totalCount: items.length };
  }

  @Get('customer-service-packages')
  @RequirePermissions('CustomerManagement.Get')
  async servicePackages() {
    const items = await this.prisma.servicePackages.findMany({
      select: { id: true, name: true, style: true },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return { items, totalCount: items.length };
  }
}

@Controller('specialists')
export class CustomerEditorSpecialistsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @RequirePermissions('SpecialistManagement.Get')
  specialists(@Req() request: AuthRequest) {
    if (request.principal.tenantId !== null) {
      throw new ForbiddenException('Список специалистов доступен сотрудникам.');
    }
    return this.prisma.employeeProfile.findMany({
      where: { user: { isActive: true, isDeleted: false } },
      select: { id: true, firstName: true, lastName: true, middleName: true },
      orderBy: [{ lastName: 'asc' }, { id: 'asc' }],
    });
  }
}
