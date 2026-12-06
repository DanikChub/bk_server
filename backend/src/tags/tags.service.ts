import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Principal } from '../auth/auth.types';
import { PrismaService } from '../database/prisma.service';
import { TicketsService } from '../tickets/tickets.service';
import { CreateTagDto } from '../tickets/tickets.dto';

@Injectable()
export class TagsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tickets: TicketsService,
  ) {}

  async popularByTicketTag() {
    const tags = await this.prisma.tags.findMany();
    return tags.map(({ id, name }) => ({ id, name }));
  }

  async create(input: CreateTagDto) {
    const name = input.name ?? input.Name ?? input.tagName ?? input.TagName;
    if (!name) throw new BadRequestException('Укажите название тега.');
    const tag = await this.prisma.tags.create({ data: { id: randomUUID(), name } });
    return { id: tag.id, name: tag.name };
  }

  async listForTicket(ticketId: string, principal: Principal) {
    await this.tickets.assertTicketVisible(ticketId, principal);
    const links = await this.prisma.ticketTags.findMany({
      where: { ticketId: BigInt(ticketId) },
      include: { tags: { select: { id: true, name: true } } },
      orderBy: { tags: { name: 'asc' } },
    });
    return links.map(({ tags }) => ({ id: tags.id, name: tags.name }));
  }

  async addToTicket(ticketId: string, input: CreateTagDto) {
    if (!/^\d+$/.test(ticketId))
      throw new BadRequestException('Некорректный номер заявки.');
    return this.prisma.transaction(async (tx) => {
      let tag = input.tagId
        ? await tx.tags.findUnique({ where: { id: input.tagId } })
        : input.TagId
          ? await tx.tags.findUnique({ where: { id: input.TagId } })
          : await tx.tags.findFirst({
              where: { name: input.name ?? input.Name ?? input.tagName ?? input.TagName },
            });
      const name = input.name ?? input.Name ?? input.tagName ?? input.TagName;
      if (!tag && name) {
        tag = await tx.tags.create({ data: { id: randomUUID(), name } });
      }
      if (!tag) throw new NotFoundException('Тег не найден.');
      await tx.ticketTags.upsert({
        where: { ticketId_tagId: { ticketId: BigInt(ticketId), tagId: tag.id } },
        create: { ticketId: BigInt(ticketId), tagId: tag.id },
        update: {},
      });
      return { id: tag.id, name: tag.name };
    });
  }

  async removeFromTicket(ticketId: string, tagId: string) {
    if (!/^\d+$/.test(ticketId))
      throw new BadRequestException('Некорректный номер заявки.');
    await this.prisma.ticketTags.deleteMany({
      where: { ticketId: BigInt(ticketId), tagId },
    });
    return { ok: true };
  }
}
