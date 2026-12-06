import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import { Response } from 'express';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import { ReportsService } from './reports.service';

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('tickets')
  @RequirePermissions('Ticket.Get')
  tickets(
    @Query() query: Record<string, string | undefined>,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.download('tickets', query, request, response);
  }

  @Get('contracts')
  @RequirePermissions('Contract.Get')
  contracts(
    @Query() query: Record<string, string | undefined>,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.download('contracts', query, request, response);
  }

  @Get('customers')
  @RequirePermissions('CustomerManagement.Get')
  customers(
    @Query() query: Record<string, string | undefined>,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.download('customers', query, request, response);
  }

  @Get('users')
  @RequirePermissions('UserManagement.Get')
  users(
    @Query() query: Record<string, string | undefined>,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.download('users', query, request, response);
  }

  @Get('employees')
  @RequirePermissions('EmployeeProfileManagement.Get')
  employees(
    @Query() query: Record<string, string | undefined>,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.download('employees', query, request, response);
  }

  @Get('statistics')
  @RequirePermissions('CustomerManagement.Get')
  statistics(
    @Query() query: Record<string, string | undefined>,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.download('statistics', query, request, response);
  }

  @Get('customer-users')
  @RequirePermissions('CustomerManagement.Get')
  customerUsers(
    @Query() query: Record<string, string | undefined>,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    return this.download('customer-users', query, request, response);
  }

  private async download(
    kind: string,
    query: Record<string, string | undefined>,
    request: AuthRequest,
    response: Response,
  ) {
    const result = await this.reports.generate(kind, query, request.principal);
    response.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    response.setHeader(
      'Content-Disposition',
      `attachment; filename*=UTF-8''${encodeURIComponent(result.fileName)}`,
    );
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.send(result.bytes);
  }
}
