import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
  Res,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { plainToInstance } from 'class-transformer';
import { validate, validateSync } from 'class-validator';
import { Response } from 'express';
import { AuthRequest, RequirePermissions } from '../auth/auth.guard';
import {
  AssignTicketDto,
  CreateAdminTicketHistoryDto,
  CreateTicketRenewalDto,
  CreateStandaloneTicketHistoryDto,
  ReplyTicketDto,
  SaveTicketDto,
  SetTicketFavoriteDto,
  SetTicketRatingDto,
  TicketFavoriteListQueryDto,
  TicketFilesQueryDto,
  TicketListQueryDto,
  TicketSectionListQueryDto,
  TicketSectionDto,
  UpdateTicketHistoryDescriptionDto,
  UpdateTicketDescriptionDto,
  UpdateTicketSectionDto,
  UpdateTicketTypeDto,
  UpdateTicketStatusDto,
  SetTicketConstraintDto,
  UpdateTicketReadDto,
  UpdateTicketDto,
  UpdateTicketPatchDto,
  SpecialistWorkloadQueryDto,
  TicketMessageQueryDto,
  CreateTicketMessageDto,
  TicketHistoryQueryDto,
  LegacyCreateTicketDto,
} from './tickets.dto';
import { TicketFilesService } from './ticket-files.service';
import { TicketPdfService } from './ticket-pdf.service';
import { TicketsService } from './tickets.service';
import { TicketUpload } from './ticket-upload';
import { TicketSpentHistoryService } from './spent-history.service';
import { SetSpentTimeDto } from './spent-history.dto';

@Controller()
export class TicketsController {
  constructor(
    private readonly tickets: TicketsService,
    private readonly ticketFiles: TicketFilesService,
    private readonly ticketPdf: TicketPdfService,
    private readonly ticketSpentHistory: TicketSpentHistoryService,
  ) {}

  @Get('ticket-hours-spent-history/to-list-constraint-types')
  listConstraintTypes() {
    return this.ticketSpentHistory.listConstraintTypes();
  }

  @Get('ticket-hours-spent-history/to-list-ticket-range-by-ticket-id/:ticketId')
  @RequirePermissions('Ticket', 'Ticket.Get')
  listTicketSpentRanges(
    @Param('ticketId') ticketId: string,
    @Req() request: AuthRequest,
  ) {
    return this.ticketSpentHistory.listTicketRanges(ticketId, request.principal);
  }

  @Get(
    'ticket-hours-spent-history/to-list-display-constraint-types-contract-id/:contractId',
  )
  listSpentRangesByContract(
    @Param('contractId') contractId: string,
    @Req() request: AuthRequest,
  ) {
    return this.ticketSpentHistory.listDisplayByContract(contractId, request.principal);
  }

  @Post('ticket-hours-spent-history/set-spent-time')
  @HttpCode(200)
  async setSpentTime(@Body() body: unknown, @Req() request: AuthRequest) {
    const input = plainToInstance(SetSpentTimeDto, body);
    if ((await validate(input, { whitelist: true, forbidNonWhitelisted: true })).length) {
      throw new BadRequestException('Некорректные данные списания времени.');
    }
    return this.ticketSpentHistory.setSpentTime(input, request.principal);
  }

  @Get('specialists/workload')
  specialistWorkload(
    @Query() query: SpecialistWorkloadQueryDto,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(SpecialistWorkloadQueryDto, query);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный период.');
    }
    return this.tickets.specialistWorkload(input, request.principal);
  }

  @Get('ticket-specialists')
  @RequirePermissions('EmployeeManagement.Get')
  ticketSpecialists() {
    return this.tickets.ticketSpecialists();
  }

  @Get('tickets/:id/messages')
  listMessages(
    @Param('id') id: string,
    @Query() query: TicketMessageQueryDto,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(TicketMessageQueryDto, query);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректная страница сообщений.');
    }
    return this.tickets.listMessages(id, input, request.principal);
  }

  @Get('tickets/:id/history')
  historyPage(
    @Param('id') id: string,
    @Query() query: TicketHistoryQueryDto,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(TicketHistoryQueryDto, query);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректная страница истории.');
    }
    return this.tickets.historyPage(id, input, request.principal);
  }

  @Get('tickets/:id/history/:historyId')
  history(
    @Param('id') id: string,
    @Param('historyId', ParseUUIDPipe) historyId: string,
    @Query() query: TicketHistoryQueryDto,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(TicketHistoryQueryDto, query);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректная история.');
    }
    return this.tickets.historyPage(id, input, request.principal, historyId);
  }

  @Get('tickets/:id/messages/count')
  countMessages(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.tickets.countMessages(id, request.principal);
  }

  @Get('tickets/:id/messages/exists')
  hasMessages(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.tickets.hasMessages(id, request.principal);
  }

  @Post('tickets/:id/messages')
  createMessage(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(CreateTicketMessageDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректное сообщение.');
    }
    return this.tickets.createMessage(id, input, request.principal);
  }

  @Get('tickets')
  list(@Query() query: TicketListQueryDto, @Req() request: AuthRequest) {
    return this.tickets.list(query, request.principal);
  }

  @Get('tickets/favorites')
  favoriteList(@Query() query: TicketFavoriteListQueryDto, @Req() request: AuthRequest) {
    return this.tickets.favoriteList(query, request.principal);
  }

  @Get('tickets/specialist-by-ticket-id/:id')
  @RequirePermissions('SpecialistManagement.Get')
  specialistByTicketId(@Param('id') id: string) {
    return this.tickets.specialistByTicketId(id, true);
  }

  @Get('tickets-public/specialist-by-ticket-id/:id')
  publicSpecialistByTicketId(@Param('id') id: string) {
    return this.tickets.specialistByTicketId(id);
  }

  @Get('tickets/:id')
  details(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.tickets.details(id, request.principal);
  }

  @Delete('tickets/:id')
  deleteTicket(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.tickets.deleteTicket(id, request.principal);
  }

  @Put('tickets/:id')
  updateTicket(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(UpdateTicketDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные заявки.');
    }
    return this.tickets.updateTicket(id, input, request.principal);
  }

  @Patch('tickets/:id')
  patchTicket(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(UpdateTicketPatchDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные заявки.');
    }
    return this.tickets.patchTicket(id, input, request.principal);
  }

  @Get('tickets/:id/rating')
  getRating(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.tickets.getRating(id, request.principal);
  }

  @Post('tickets')
  @UseInterceptors(
    FilesInterceptor('files', 30, {
      limits: {
        fileSize: 50 * 1024 * 1024,
        files: 30,
        fields: 1,
        fieldSize: 2 * 1024 * 1024,
      },
    }),
  )
  async create(
    @Body() body: unknown,
    @Req() request: AuthRequest,
    @UploadedFiles() files: TicketUpload[] = [],
  ) {
    const input = this.saveInput(body);
    return this.tickets.saveTicket(input, request.principal, files);
  }

  @Post('tickets/legacy-create')
  @UseInterceptors(
    FilesInterceptor('files', 30, {
      limits: {
        fileSize: 50 * 1024 * 1024,
        files: 30,
        fields: 1,
        fieldSize: 2 * 1024 * 1024,
      },
    }),
  )
  async legacyCreate(
    @Body() body: unknown,
    @Req() request: AuthRequest,
    @UploadedFiles() files: TicketUpload[] = [],
  ) {
    const ticket = await this.tickets.createLegacyTicket(
      this.legacyCreateInput(body),
      request.principal,
    );
    if (files.length) {
      await this.ticketFiles.upload(
        String(ticket.Id),
        undefined,
        files,
        request.principal,
        { legacyUnscoped: true },
      );
    }
    return ticket;
  }

  @Post('portal/renewals')
  @UseInterceptors(
    FilesInterceptor('files', 30, {
      limits: {
        fileSize: 50 * 1024 * 1024,
        files: 30,
        fields: 1,
        fieldSize: 2 * 1024 * 1024,
      },
    }),
  )
  async createRenewal(
    @Body() body: unknown,
    @Req() request: AuthRequest,
    @UploadedFiles() files: TicketUpload[] = [],
  ) {
    let value = body;
    if (typeof body === 'object' && body !== null && 'data' in body) {
      const data = (body as { data?: unknown }).data;
      if (typeof data !== 'string') {
        throw new BadRequestException('Некорректные данные продления.');
      }
      try {
        value = JSON.parse(data);
      } catch {
        throw new BadRequestException('Некорректные данные продления.');
      }
    }
    const input = plainToInstance(CreateTicketRenewalDto, value);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные продления.');
    }
    return this.tickets.createRenewal(input, request.principal, files);
  }

  @Post('tickets/:id/draft')
  @UseInterceptors(
    FilesInterceptor('files', 30, {
      limits: {
        fileSize: 50 * 1024 * 1024,
        files: 30,
        fields: 1,
        fieldSize: 2 * 1024 * 1024,
      },
    }),
  )
  async saveDraft(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
    @UploadedFiles() files: TicketUpload[] = [],
  ) {
    return this.tickets.saveTicket(this.saveInput(body), request.principal, files, id);
  }

  @Post('tickets/:id/read')
  markRead(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const input =
      body === undefined ? undefined : plainToInstance(UpdateTicketReadDto, body);
    if (
      body !== undefined &&
      (!input ||
        Array.isArray(input) ||
        validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length)
    ) {
      throw new BadRequestException('Некорректные отметки прочтения заявки.');
    }
    return this.tickets.markRead(id, request.principal, input);
  }

  @Patch('tickets/:id/description')
  updateDescription(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(UpdateTicketDescriptionDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректное описание заявки.');
    }
    return this.tickets.updateDescription(id, input, request.principal);
  }

  @Post('tickets/:id/assign')
  assign(@Param('id') id: string, @Body() body: unknown, @Req() request: AuthRequest) {
    const input = plainToInstance(AssignTicketDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный исполнитель заявки.');
    }
    return this.tickets.assign(id, input, request.principal);
  }

  @Delete('tickets/:id/assign')
  removeAssignedSpecialist(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(AssignTicketDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный исполнитель заявки.');
    }
    return this.tickets.removeAssignedSpecialist(id, input, request.principal);
  }

  @Post('tickets/:id/not-pick-up')
  createNotPickUp(@Param('id') id: string, @Req() request: AuthRequest) {
    return this.tickets.createNotPickUp(id, request.principal);
  }

  @Post('ticket-histories')
  createStandaloneHistory(@Body() body: unknown, @Req() request: AuthRequest) {
    const input = plainToInstance(CreateStandaloneTicketHistoryDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные истории заявки.');
    }
    return this.tickets.createStandaloneHistory(input, request.principal);
  }

  @Post('ticket-histories/admin')
  createAdminHistory(@Body() body: unknown, @Req() request: AuthRequest) {
    const value =
      typeof body === 'object' && body !== null && !Array.isArray(body)
        ? Object.fromEntries(
            Object.entries(body).map(([key, field]) => [
              key.length ? key[0]!.toLowerCase() + key.slice(1) : key,
              field,
            ]),
          )
        : body;
    const input = plainToInstance(CreateAdminTicketHistoryDto, value);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные ответа специалиста.');
    }
    return this.tickets.createAdminHistory(input, request.principal);
  }

  @Post('tickets/:id/section')
  updateTicketSection(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(UpdateTicketSectionDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный раздел заявки.');
    }
    return this.tickets.updateTicketSection(id, input, request.principal);
  }

  @Post('tickets/:id/status')
  updateTicketStatus(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(UpdateTicketStatusDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный статус заявки.');
    }
    return this.tickets.updateTicketStatus(id, input, request.principal);
  }

  @Post('tickets/:id/type')
  updateTicketType(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(UpdateTicketTypeDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный тип заявки.');
    }
    return this.tickets.updateTicketType(id, input, request.principal);
  }

  @Post('tickets/:id/constraint')
  setTicketConstraint(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(SetTicketConstraintDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректное ограничение заявки.');
    }
    return this.tickets.setTicketConstraint(id, input, request.principal);
  }

  @Post('tickets/:id/history/:historyId/read')
  markHistoryRead(
    @Param('id') id: string,
    @Param('historyId', ParseUUIDPipe) historyId: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input =
      body === undefined ? undefined : plainToInstance(UpdateTicketReadDto, body);
    if (
      body !== undefined &&
      (!input ||
        Array.isArray(input) ||
        validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length)
    ) {
      throw new BadRequestException('Некорректные отметки прочтения истории.');
    }
    return this.tickets.markHistoryRead(id, historyId, request.principal, input);
  }

  @Patch('tickets/:id/history/:historyId')
  updateHistoryDescription(
    @Param('id') id: string,
    @Param('historyId', ParseUUIDPipe) historyId: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(UpdateTicketHistoryDescriptionDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный текст сообщения.');
    }
    return this.tickets.updateHistoryDescription(id, historyId, input, request.principal);
  }

  @Delete('tickets/:id/history/:historyId')
  deleteHistory(
    @Param('id') id: string,
    @Param('historyId', ParseUUIDPipe) historyId: string,
    @Req() request: AuthRequest,
  ) {
    return this.tickets.deleteHistory(id, historyId, request.principal);
  }

  @Post('tickets/:id/favorite')
  async setFavorite(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(SetTicketFavoriteDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректное значение избранного.');
    }
    return this.tickets.setFavorite(id, input, request.principal);
  }

  @Post('tickets/:id/rating')
  async setRating(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(SetTicketRatingDto, body);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректная оценка.');
    }
    return this.tickets.setRating(id, input, request.principal);
  }

  private saveInput(body: unknown) {
    let value = body;
    if (typeof body === 'object' && body !== null && 'data' in body) {
      const data = (body as { data?: unknown }).data;
      if (typeof data !== 'string')
        throw new BadRequestException('Некорректные данные заявки.');
      try {
        value = JSON.parse(data);
      } catch {
        throw new BadRequestException('Некорректные данные заявки.');
      }
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new BadRequestException('Некорректные данные заявки.');
    }
    const input = plainToInstance(SaveTicketDto, value);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные заявки.');
    }
    return input;
  }

  private legacyCreateInput(body: unknown) {
    let value = body;
    if (typeof body === 'object' && body !== null && 'data' in body) {
      const data = (body as { data?: unknown }).data;
      if (typeof data !== 'string')
        throw new BadRequestException('Некорректные данные заявки.');
      try {
        value = JSON.parse(data);
      } catch {
        throw new BadRequestException('Некорректные данные заявки.');
      }
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new BadRequestException('Некорректные данные заявки.');
    }
    const normalized = Object.fromEntries(
      Object.entries(value).map(([key, field]) => [
        key.length ? key[0]!.toLowerCase() + key.slice(1) : key,
        field,
      ]),
    );
    const input = plainToInstance(LegacyCreateTicketDto, normalized);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные заявки.');
    }
    return input;
  }

  @Get('tickets/:id/files/zip')
  async downloadZip(
    @Param('id') id: string,
    @Query() query: TicketFilesQueryDto,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    const result = await this.ticketFiles.zip(id, query, request.principal);
    response.setHeader('Content-Type', 'application/zip');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${result.fileName}"`,
    );
    response.setHeader('Cache-Control', 'private, no-store');
    result.archive.on('error', (error: Error) => response.destroy(error));
    result.archive.pipe(response);
  }

  @Get('tickets/:id/pdf')
  async printTicket(
    @Param('id') id: string,
    @Query('inline') inline: string | undefined,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    const stream = await this.ticketPdf.generate(id, request.principal);
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader(
      'Content-Disposition',
      `${inline === 'true' ? 'inline' : 'attachment'}; filename="ticket-${id}.pdf"`,
    );
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    stream.on('error', (error) => response.destroy(error));
    stream.pipe(response);
  }

  @Get('ticket-file/pdf-file-stream')
  async legacyPdfFileStream(
    @Query('ticketId') ticketId: string,
    @Query('fileId', ParseUUIDPipe) fileId: string,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    const result = await this.ticketPdf.generateFileStream(
      ticketId,
      fileId,
      request.principal,
    );
    response.setHeader('Content-Type', result.contentType);
    response.setHeader('Content-Disposition', result.disposition);
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    result.stream.on('error', (error) => response.destroy(error));
    result.stream.pipe(response);
  }

  @Get('tickets/:id/files')
  listFiles(
    @Param('id') id: string,
    @Query() query: TicketFilesQueryDto,
    @Req() request: AuthRequest,
  ) {
    const input = plainToInstance(TicketFilesQueryDto, query);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный выбор вложений.');
    }
    return this.ticketFiles.list(id, input, request.principal);
  }

  @Post('tickets/:id/files')
  @UseInterceptors(
    FilesInterceptor('files', 30, {
      limits: {
        fileSize: 50 * 1024 * 1024,
        files: 30,
        fields: 1,
        fieldSize: 128,
      },
    }),
  )
  uploadFiles(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
    @UploadedFiles() files: TicketUpload[] = [],
  ) {
    let historyId: string | undefined;
    if (typeof body === 'object' && body !== null && 'historyId' in body) {
      const value = (body as { historyId?: unknown }).historyId;
      if (typeof value !== 'string') {
        throw new BadRequestException('Некорректный идентификатор сообщения.');
      }
      historyId = value;
    }
    return this.ticketFiles.upload(id, historyId, files, request.principal);
  }

  @Get('tickets/:id/files/:fileId')
  async downloadFile(
    @Param('id') id: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
    @Req() request: AuthRequest,
    @Res() response: Response,
  ) {
    const result = await this.ticketFiles.download(id, fileId, request.principal);
    response.setHeader('Content-Type', result.contentType);
    response.setHeader('Content-Disposition', result.disposition);
    response.setHeader('Content-Length', result.file.sizeInBytes.toString());
    response.setHeader('Cache-Control', 'private, no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    result.stream.on('error', (error) => response.destroy(error));
    result.stream.pipe(response);
  }

  @Post('tickets/:id/reply')
  @UseInterceptors(
    FilesInterceptor('files', 30, {
      limits: {
        fileSize: 50 * 1024 * 1024,
        files: 30,
        fields: 1,
        fieldSize: 2 * 1024 * 1024,
      },
    }),
  )
  async reply(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthRequest,
    @UploadedFiles() files: TicketUpload[] = [],
  ) {
    let value = body;
    if (typeof body === 'object' && body !== null && 'data' in body) {
      const data = (body as { data?: unknown }).data;
      if (typeof data !== 'string')
        throw new BadRequestException('Некорректные данные ответа.');
      try {
        value = JSON.parse(data);
      } catch {
        throw new BadRequestException('Некорректные данные ответа.');
      }
    }
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new BadRequestException('Некорректные данные ответа.');
    }
    const input = plainToInstance(ReplyTicketDto, value);
    if ((await validate(input, { whitelist: true, forbidNonWhitelisted: true })).length) {
      throw new BadRequestException('Некорректные данные ответа.');
    }
    return this.tickets.reply(id, input, request.principal, files);
  }

  @Get('catalogs/ticket-statuses')
  statuses() {
    return this.tickets.statuses();
  }

  @Get('catalogs/ticket-types')
  types() {
    return this.tickets.types();
  }

  @Get('ticket-sections')
  sections() {
    return this.tickets.sections();
  }

  @Get('ticket-sections/management')
  @RequirePermissions('TicketSection.Get')
  managementSections(@Query() query: TicketSectionListQueryDto) {
    return this.tickets.managementSections(query);
  }

  @Get('ticket-sections/:id')
  @RequirePermissions('TicketSection.Get')
  getSection(@Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.getSection(id);
  }

  @Post('ticket-sections')
  @RequirePermissions('TicketSection.Create')
  createSection(@Body() input: TicketSectionDto) {
    return this.tickets.createSection(input);
  }

  @Put('ticket-sections/:id')
  @RequirePermissions('TicketSection.Edit')
  updateSection(@Param('id', ParseUUIDPipe) id: string, @Body() input: TicketSectionDto) {
    return this.tickets.updateSection(id, input);
  }

  @Delete('ticket-sections/:id')
  @RequirePermissions('TicketSection.Delete')
  deleteSection(@Param('id', ParseUUIDPipe) id: string) {
    return this.tickets.deleteSection(id);
  }
}
