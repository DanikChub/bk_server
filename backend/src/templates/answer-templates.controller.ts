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
  Put,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import ExcelJS from 'exceljs';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RequirePermissions } from '../auth/auth.guard';
import {
  AnswerTemplateInputDto,
  AnswerTemplateListQueryDto,
} from './answer-templates.dto';
import { AnswerTemplatesService } from './answer-templates.service';

@Controller()
export class AnswerTemplatesController {
  constructor(private readonly templates: AnswerTemplatesService) {}

  @Get('answer-templates')
  @RequirePermissions('AnswerTemplate.Get')
  list(@Query() query: AnswerTemplateListQueryDto) {
    return this.templates.list(this.validateQuery(query));
  }

  @Get('answer-templates/export')
  @RequirePermissions('AnswerTemplate.Get')
  async export(@Query() query: AnswerTemplateListQueryDto, @Res() response: Response) {
    const result = await this.templates.listForExport(this.validateQuery(query));
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Шаблоны ответов');
    sheet.columns = [
      { header: 'Название шаблона', key: 'title', width: 36 },
      { header: 'Текст ответа', key: 'description', width: 80 },
      { header: 'Статус', key: 'status', width: 16 },
      { header: 'Дата создания', key: 'createdAt', width: 22 },
    ];
    for (const item of result) {
      sheet.addRow({
        title: item.Title,
        description: item.Description,
        status: item.IsActive ? 'Активен' : 'Неактивен',
        createdAt: new Date(item.CreationTime).toLocaleDateString('ru-RU'),
      });
    }
    const bytes = await workbook.xlsx.writeBuffer();
    response
      .setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
      .setHeader('Content-Disposition', 'attachment; filename="answer-templates.xlsx"')
      .send(Buffer.from(bytes));
  }

  @Get('answer-templates/to-list')
  toList() {
    return this.templates.toList();
  }

  @Get('answer-templates/:id')
  @RequirePermissions('AnswerTemplate.Get')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.templates.get(id);
  }

  @Post('answer-templates')
  @RequirePermissions('AnswerTemplate.Create')
  create(@Body() body: unknown) {
    return this.templates.create(this.validateBody(body));
  }

  @Patch('answer-templates/:id')
  @RequirePermissions('AnswerTemplate.Edit')
  updatePatch(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.templates.update(id, this.validateBody(body), {
      title: this.hasField(body, 'Title'),
      description: this.hasField(body, 'Description'),
      isActive: this.hasField(body, 'IsActive'),
    });
  }

  @Put('answer-templates/:id')
  @RequirePermissions('AnswerTemplate.Edit')
  updatePut(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) {
    return this.templates.update(id, this.validateBody(body));
  }

  @Delete('answer-templates/:id')
  @RequirePermissions('AnswerTemplate.Delete')
  delete(@Param('id', ParseUUIDPipe) id: string) {
    return this.templates.delete(id);
  }

  @Get('catalogs/answer-templates')
  legacyCatalogList(@Query() query: AnswerTemplateListQueryDto) {
    return this.templates.list(this.validateQuery(query));
  }

  private validateBody(value: unknown) {
    const input = plainToInstance(AnswerTemplateInputDto, value);
    if (validateSync(input, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректные данные шаблона ответа.');
    }
    return input;
  }

  private validateQuery(value: unknown) {
    const query = plainToInstance(AnswerTemplateListQueryDto, value);
    if (validateSync(query, { whitelist: true, forbidNonWhitelisted: true }).length) {
      throw new BadRequestException('Некорректный список шаблонов ответа.');
    }
    return query;
  }

  private hasField(value: unknown, field: string) {
    return (
      typeof value === 'object' &&
      value !== null &&
      Object.prototype.hasOwnProperty.call(value, field)
    );
  }
}
