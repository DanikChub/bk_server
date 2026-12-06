import { Controller, Get, Query, Req, Res } from '@nestjs/common';
import { Response } from 'express';
import { AuthRequest } from '../auth/auth.guard';
import { ExternalResourceQueryDto } from './external-resource.dto';
import { ExternalResourceService } from './external-resource.service';

@Controller('custom-account')
export class ExternalResourceController {
  constructor(private readonly externalResource: ExternalResourceService) {}

  @Get('AuthorizeResource')
  authorize(
    @Query() input: ExternalResourceQueryDto,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    const location = this.externalResource.authorize(
      input.resId,
      input.source,
      request.principal.userName,
    );
    return response
      .status(302)
      .set({
        Location: location,
        'Cache-Control': 'no-store',
        'Referrer-Policy': 'no-referrer',
      })
      .end();
  }
}
