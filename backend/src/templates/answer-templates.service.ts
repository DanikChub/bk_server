import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../database/prisma.service';
import {
  AnswerTemplateInputDto,
  AnswerTemplateListQueryDto,
} from './answer-templates.dto';

@Injectable()
export class AnswerTemplatesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: AnswerTemplateListQueryDto) {
    const skip = query.skipCount ?? query.skip ?? 0;
    const take = query.maxResultCount ?? query.take ?? 10;
    const orderBy = this.sorting(query.sorting);
    const records = await this.prisma.answerTemplates.findMany({ orderBy });
    const metadata = await this.metadataFor(records);
    const filtered = this.filterRecords(records, metadata, query);
    return {
      totalCount: filtered.length,
      items: filtered
        .slice(skip, skip + take)
        .map((item) => this.toDto(item, metadata.get(item.id)!)),
    };
  }

  async listForExport(query: AnswerTemplateListQueryDto) {
    const items = await this.prisma.answerTemplates.findMany({
      orderBy: this.sorting(query.sorting),
    });
    const metadata = await this.metadataFor(items);
    return this.filterRecords(items, metadata, query).map((item) =>
      this.toDto(item, metadata.get(item.id)!),
    );
  }

  async toList() {
    const items = await this.prisma.answerTemplates.findMany();
    const metadata = await this.metadataFor(items);
    return items.map((item) => this.toDto(item, metadata.get(item.id)!));
  }

  async get(id: string) {
    const item = await this.prisma.answerTemplates.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Шаблон ответа не найден.');
    const metadata = (await this.metadataFor([item])).get(id)!;
    return this.toDto(item, metadata);
  }

  async create(input: AnswerTemplateInputDto) {
    const id = randomUUID();
    const item = await this.prisma.transaction(async (transaction) => {
      const created = await transaction.answerTemplates.create({
        data: {
          id,
          title: input.Title ?? null,
          description: input.Description ?? null,
        },
      });
      const metadata = await transaction.answerTemplateMetadata.create({
        data: { id, isActive: input.IsActive ?? true },
      });
      return { created, metadata };
    });
    return this.toDto(item.created, item.metadata);
  }

  async update(
    id: string,
    input: AnswerTemplateInputDto,
    provided?: { title: boolean; description: boolean; isActive: boolean },
  ) {
    const existing = await this.prisma.answerTemplates.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Шаблон ответа не найден.');
    }
    await this.metadataFor([existing]);
    const item = await this.prisma.transaction(async (transaction) => {
      const updated = await transaction.answerTemplates.update({
        where: { id },
        data: {
          title: provided && !provided.title ? existing.title : (input.Title ?? null),
          description:
            provided && !provided.description
              ? existing.description
              : (input.Description ?? null),
        },
      });
      const metadata = await transaction.answerTemplateMetadata.update({
        where: { id },
        data: provided?.isActive ? { isActive: input.IsActive ?? true } : {},
      });
      return { updated, metadata };
    });
    return this.toDto(item.updated, item.metadata);
  }

  async delete(id: string) {
    await this.prisma.transaction(async (transaction) => {
      await transaction.answerTemplateMetadata.deleteMany({ where: { id } });
      await transaction.answerTemplates.deleteMany({ where: { id } });
    });
    return { ok: true };
  }

  private sorting(value?: string) {
    if (!value) return [{ title: 'asc' as const }, { id: 'asc' as const }];
    const [field, direction = 'asc', ...extra] = value.trim().split(/\s+/);
    if (
      extra.length ||
      !['Title', 'Description', 'title', 'description'].includes(field ?? '')
    ) {
      throw new BadRequestException('Некорректная сортировка шаблонов.');
    }
    if (!['asc', 'desc'].includes(direction.toLowerCase())) {
      throw new BadRequestException('Некорректная сортировка шаблонов.');
    }
    const key = field?.toLowerCase() as 'title' | 'description';
    return [{ [key]: direction.toLowerCase() as 'asc' | 'desc' }, { id: 'asc' as const }];
  }

  private filterRecords<
    T extends { id: string; title: string | null; description: string | null },
  >(
    records: T[],
    metadata: Map<string, { isActive: boolean }>,
    query: AnswerTemplateListQueryDto,
  ) {
    const search = query.search?.trim();
    const normalized = search?.toLocaleLowerCase('ru-RU');
    return records.filter((item) => {
      const isActive = metadata.get(item.id)?.isActive ?? true;
      if (query.filter === 'active' && !isActive) return false;
      if (query.filter === 'inactive' && isActive) return false;
      if (
        normalized &&
        !`${item.title ?? ''}\n${item.description ?? ''}`
          .toLocaleLowerCase('ru-RU')
          .includes(normalized)
      ) {
        return false;
      }
      return true;
    });
  }

  private async metadataFor(items: { id: string }[]) {
    const ids = items.map((item) => item.id);
    if (!ids.length) return new Map<string, { isActive: boolean; creationTime: Date }>();
    const existing = await this.prisma.answerTemplateMetadata.findMany({
      where: { id: { in: ids } },
    });
    const existingIds = new Set(existing.map((item) => item.id));
    const missingIds = ids.filter((id) => !existingIds.has(id));
    if (missingIds.length) {
      await this.prisma.answerTemplateMetadata.createMany({
        data: missingIds.map((id) => ({ id, isActive: true })),
        skipDuplicates: true,
      });
    }
    const metadata = missingIds.length
      ? await this.prisma.answerTemplateMetadata.findMany({ where: { id: { in: ids } } })
      : existing;
    return new Map(metadata.map((item) => [item.id, item]));
  }

  private toDto(
    item: { id: string; title: string | null; description: string | null },
    metadata: { isActive: boolean; creationTime: Date },
  ) {
    return {
      Id: item.id,
      Title: item.title,
      Description: item.description,
      IsActive: metadata.isActive,
      CreationTime: metadata.creationTime,
    };
  }
}
