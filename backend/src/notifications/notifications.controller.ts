import { Controller, Get, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { AuthRequest } from '../auth/auth.guard';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get('categories')
  categories() {
    return this.notifications.categories();
  }

  @Get('statuses')
  statuses(@Req() request: AuthRequest) {
    return this.notifications.statuses(request.principal.id);
  }

  @Get('count')
  count(@Req() request: AuthRequest, @Query() query: Record<string, string | undefined>) {
    return this.notifications.count(request.principal.id, query);
  }

  @Get()
  list(@Req() request: AuthRequest, @Query() query: Record<string, string | undefined>) {
    return this.notifications.list(request.principal.id, query);
  }

  @Get(':id')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.notifications.get(id, request.principal.id);
  }

  @Post(':id/read')
  markRead(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.notifications.markRead(id, request.principal);
  }
}
