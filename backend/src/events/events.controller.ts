import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import {
  CreateEventDto,
  CreateEventRangeDto,
  EventListQueryDto,
  UpdateEventDto,
} from './events.dto';
import { EventsService } from './events.service';

@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  list(@Query() query: EventListQueryDto, @Req() request: AuthRequest) {
    const input = plainToInstance(EventListQueryDto, query);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный запрос календаря.');
    }
    return this.events.list(input, request.principal);
  }

  @Get(':id')
  @RequirePermissions('Event.Get')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.events.get(id, request.principal);
  }

  @Post()
  create(@Body() body: CreateEventDto, @Req() request: AuthRequest) {
    const input = plainToInstance(CreateEventDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные события.');
    }
    return this.events.create(input, request.principal);
  }

  @Post('range')
  createRange(@Body() body: CreateEventRangeDto, @Req() request: AuthRequest) {
    const input = plainToInstance(CreateEventRangeDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный диапазон событий.');
    }
    return this.events.createRange(input, request.principal);
  }

  @Patch(':id')
  @RequirePermissions('Calendar.Edit')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateEventDto,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(UpdateEventDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные изменения события.');
    }
    return this.events.update(id, input, request.principal);
  }

  @Delete(':id')
  @RequirePermissions('Calendar.Delete')
  delete(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthRequest) {
    return this.events.delete(id, request.principal);
  }
}
