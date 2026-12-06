import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Req,
} from '@nestjs/common';
import { AuthRequest } from '../auth/auth.guard';
import { TicketsService } from './tickets.service';

@Controller('ticket-status')
export class TicketStatusController {
  constructor(private readonly tickets: TicketsService) {}

  @Get('statuses')
  listStatuses() {
    return this.tickets.listLegacyStatuses();
  }

  @Get()
  async getList() {
    const items = await this.tickets.listLegacyStatuses();
    return { totalCount: items.length, items };
  }

  @Get('ticket-status-by-creator-id-and-tenant/:creatorId')
  statusCountsByCreator(
    @Param('creatorId') creatorId: string,
    @Req() request: AuthRequest,
  ) {
    return this.tickets.statusCountsByCreator(
      this.nullableGuid(creatorId),
      request.principal,
    );
  }

  @Get('my-ticket-status-by-responsible-id/:responsibleId')
  myTicketStatus(
    @Param('responsibleId') responsibleId: string,
    @Req() request: AuthRequest,
  ) {
    return this.tickets.myTicketStatus(
      this.nullableGuid(responsibleId),
      request.principal,
    );
  }

  @Get('ticket-favorite-info')
  favoriteTicketStatus(@Req() request: AuthRequest) {
    return this.tickets.favoriteTicketStatus(request.principal);
  }

  @Get('count-ticket-by-ticket-status/:statusId')
  countByStatus(@Param('statusId') statusId: string, @Req() request: AuthRequest) {
    return this.tickets.countByStatus(this.nullableGuid(statusId), request.principal);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.getLegacyStatus(id);
  }

  private nullableGuid(value: string): string | null {
    if (!value || value === 'null' || value === 'undefined') return null;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
      throw new BadRequestException('Некорректный идентификатор статуса заявки.');
    }
    return value;
  }
}
