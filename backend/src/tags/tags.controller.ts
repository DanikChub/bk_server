import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import { CreateTagDto } from '../tickets/tickets.dto';
import { TagsService } from './tags.service';

@Controller()
export class TagsController {
  constructor(private readonly tags: TagsService) {}

  @Get('tags/popular-by-ticket-tag')
  @RequirePermissions('Ticket', 'Ticket.Get')
  popularByTicketTag() {
    return this.tags.popularByTicketTag();
  }

  @Post('tags')
  @RequirePermissions('Ticket', 'Ticket.Create')
  create(@Body() body: unknown) {
    const input = plainToInstance(CreateTagDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные тега.');
    }
    return this.tags.create(input);
  }

  @Get('tickets/:id/tags')
  @RequirePermissions('Ticket', 'Ticket.Get')
  listForTicket(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.tags.listForTicket(id, request.principal);
  }

  @Post('tickets/:id/tags')
  @RequirePermissions('Ticket', 'Ticket.Create')
  addToTicket(@Param('id') id: string, @Body() body: unknown) {
    const input = plainToInstance(CreateTagDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные тега.');
    }
    return this.tags.addToTicket(id, input);
  }

  @Delete('tickets/:id/tags/:tagId')
  @RequirePermissions('Ticket', 'Ticket.Delete')
  removeFromTicket(
    @Param('id') id: string,
    @Param('tagId', ParseUUIDPipe) tagId: string,
  ) {
    return this.tags.removeFromTicket(id, tagId);
  }
}
