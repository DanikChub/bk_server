import { Controller, Get, ParseUUIDPipe, Query, Res } from '@nestjs/common';
import { createReadStream } from 'node:fs';
import { resolve } from 'node:path';
import { Response } from 'express';
import { EmployeesService } from './employees.service';

@Controller('employee-avatar')
export class LegacyEmployeeAvatarController {
  constructor(private readonly employees: EmployeesService) {}

  @Get('avatar')
  async avatar(
    @Query('employeeId', new ParseUUIDPipe({ optional: true }))
    employeeId: string | undefined,
    @Query('indentityUserId', new ParseUUIDPipe({ optional: true }))
    identityUserId: string | undefined,
    @Res() response: Response,
  ) {
    const avatar = await this.employees.legacyAvatar(employeeId, identityUserId);
    response.setHeader('Content-Type', 'application/octet-stream');
    response.setHeader('Cache-Control', 'public, max-age=180');
    if (avatar) {
      avatar.stream.pipe(response);
      return;
    }

    createReadStream(resolve(process.cwd(), 'assets', 'default-avatar.png')).pipe(
      response,
    );
  }
}
