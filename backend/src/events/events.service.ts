import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Principal } from '../auth/auth.types';
import { DatabaseService, SqlClient } from '../database/database.service';
import { TicketsService } from '../tickets/tickets.service';
import {
  CreateEventDto,
  CreateEventRangeDto,
  EventListQueryDto,
  UpdateEventDto,
} from './events.dto';

type EventRow = Record<string, unknown>;

@Injectable()
export class EventsService {
  constructor(
    private readonly database: DatabaseService,
    private readonly tickets: TicketsService,
  ) {}

  async list(query: EventListQueryDto, principal: Principal) {
    if (query.ticketId) {
      this.requirePermission(principal, 'Event.Get');
      await this.tickets.assertTicketVisible(query.ticketId, principal);
      const result = await this.database.query<EventRow>(
        `SELECT * FROM public."Events"
         WHERE "TicketId"=$1 AND NOT "IsDeleted"
         ORDER BY "EventDate" ASC, "Id" ASC`,
        [query.ticketId],
      );
      return result.rows;
    }

    const { start, end } = this.period(query.start, query.end);
    const mine = query.mine === 'true';
    const result = mine
      ? await this.database.query<EventRow>(
          `SELECT * FROM public."Events"
           WHERE "CreatorId"=$1 AND NOT "IsDeleted"
             AND $2 < "EventDate" AND $3 > "EventDate"
           ORDER BY "EventDate" ASC, "Id" ASC`,
          [principal.id, start, end],
        )
      : await this.database.query<EventRow>(
          `SELECT * FROM public."Events"
           WHERE "TenantId" IS NOT DISTINCT FROM $1::uuid AND NOT "IsDeleted"
             AND $2 < "EventDate" AND $3 > "EventDate"
           ORDER BY "EventDate" ASC, "Id" ASC`,
          [principal.tenantId, start, end],
        );
    return result.rows;
  }

  async get(id: string, principal: Principal) {
    const result = await this.database.query<EventRow>(
      `SELECT * FROM public."Events"
       WHERE "Id"=$1 AND NOT "IsDeleted"
         AND ("TenantId" IS NOT DISTINCT FROM $2::uuid OR "CreatorId"=$3)`,
      [id, principal.tenantId, principal.id],
    );
    const event = result.rows[0];
    if (!event) throw new NotFoundException('Событие не найдено.');
    return event;
  }

  async create(input: CreateEventDto, principal: Principal) {
    const eventDate = this.eventDate(input.date ?? input.eventDate);
    const eventType = input.type ?? input.eventType ?? 0;
    const ticketId = input.ticketId ?? null;

    return this.database.transaction(async (transaction) => {
      let tenantId = principal.tenantId;
      if (ticketId) {
        const ticket = await this.ticketForEvent(ticketId, principal, transaction);
        tenantId = String(ticket.TenantId ?? '') || null;
        if (input.tenantId && input.tenantId !== tenantId) {
          throw new BadRequestException('Организация события не совпадает с заявкой.');
        }
      } else {
        this.requirePermission(principal, 'Calendar.Create');
        if (!principal.tenantId) {
          tenantId = input.tenantId ?? null;
          if (tenantId) await this.assertTenantExists(tenantId, transaction);
        } else if (input.tenantId && input.tenantId !== principal.tenantId) {
          throw new ForbiddenException('Нельзя создать событие для другой организации.');
        }
      }

      const result = await transaction.query<EventRow>(
        `INSERT INTO public."Events"
           ("Id","Title","Description","EventType","TenantId","EventDate",
            "ExtraProperties","CreationTime","CreatorId","IsDeleted","TicketId")
         VALUES ($1,$2,$3,$4,$5,$6,$7::text,now(),$8,false,$9)
         RETURNING *`,
        [
          randomUUID(),
          input.title,
          input.description ?? null,
          eventType,
          tenantId,
          eventDate,
          JSON.stringify(input.extraProperties ?? {}),
          principal.id,
          ticketId,
        ],
      );
      return result.rows[0];
    });
  }

  async createRange(input: CreateEventRangeDto, principal: Principal) {
    const recipients = input.tenantIds && [...new Set(input.tenantIds.map((id) => id.toLowerCase()))];
    if (recipients && (input.tenantId || input.ticketId)) {
      throw new BadRequestException('Укажите один способ выбора организаций.');
    }
    if (recipients && principal.tenantId) {
      throw new ForbiddenException('Групповые события доступны только сотрудникам.');
    }
    const startDate = this.eventDate(input.startDate);
    const endDate = this.eventDate(input.endDate);
    const startDay = Date.UTC(
      startDate.getUTCFullYear(),
      startDate.getUTCMonth(),
      startDate.getUTCDate(),
    );
    const endDay = Date.UTC(
      endDate.getUTCFullYear(),
      endDate.getUTCMonth(),
      endDate.getUTCDate(),
    );
    if (endDay < startDay) {
      throw new BadRequestException('Дата окончания не может быть раньше даты начала.');
    }
    const dayCount = Math.floor((endDay - startDay) / 86_400_000) + 1;
    if (dayCount > 366) {
      throw new BadRequestException('Период события не может превышать один год.');
    }

    const eventType = input.type ?? input.eventType ?? 0;
    const ticketId = input.ticketId ?? null;
    return this.database.transaction(async (transaction) => {
      let tenantId = principal.tenantId;
      if (ticketId) {
        const ticket = await this.ticketForEvent(ticketId, principal, transaction);
        tenantId = String(ticket.TenantId ?? '') || null;
        if (input.tenantId && input.tenantId !== tenantId) {
          throw new BadRequestException('Организация события не совпадает с заявкой.');
        }
      } else {
        this.requirePermission(principal, 'Calendar.Create');
        if (!principal.tenantId) {
          tenantId = input.tenantId ?? null;
          if (tenantId) await this.assertTenantExists(tenantId, transaction);
        } else if (input.tenantId && input.tenantId !== principal.tenantId) {
          throw new ForbiddenException('Нельзя создать событие для другой организации.');
        }
      }

      if (recipients) {
        for (const id of recipients) await this.assertTenantExists(id, transaction);
      }

      const events: EventRow[] = [];
      for (const recipientId of recipients ?? [tenantId]) {
        const parameters: unknown[] = [];
        const tuples = Array.from({ length: dayCount }, (_, index) => {
          const eventDate = new Date(startDay + index * 86_400_000);
          const row = [
            randomUUID(),
            input.title,
            input.description ?? null,
            eventType,
            recipientId,
            eventDate,
            JSON.stringify(input.extraProperties ?? {}),
            principal.id,
            ticketId,
          ];
          const firstParameter = parameters.length + 1;
          parameters.push(...row);
          return `($${firstParameter},$${firstParameter + 1},$${firstParameter + 2},$${firstParameter + 3},$${firstParameter + 4},$${firstParameter + 5},$${firstParameter + 6}::text,now(),$${firstParameter + 7},false,$${firstParameter + 8})`;
        });
        const result = await transaction.query<EventRow>(
          `INSERT INTO public."Events"
             ("Id","Title","Description","EventType","TenantId","EventDate",
              "ExtraProperties","CreationTime","CreatorId","IsDeleted","TicketId")
           VALUES ${tuples.join(', ')}
           RETURNING *`,
          parameters,
        );
        events.push(...result.rows);
      }
      return events;
    });
  }

  async update(id: string, input: UpdateEventDto, principal: Principal) {
    const fields: Array<[string, unknown]> = [];
    if (input.title !== undefined) fields.push(['Title', input.title]);
    if (input.description !== undefined) fields.push(['Description', input.description]);
    if (input.date !== undefined || input.eventDate !== undefined) {
      fields.push(['EventDate', this.eventDate(input.date ?? input.eventDate)]);
    }
    const eventType = input.type ?? input.eventType;
    if (eventType !== undefined) fields.push(['EventType', eventType]);
    if (Object.hasOwn(input, 'ticketId'))
      fields.push(['TicketId', input.ticketId ?? null]);
    if (!fields.length) throw new BadRequestException('Нет изменений события.');

    return this.database.transaction(async (transaction) => {
      this.requirePermission(principal, 'Calendar.Edit');
      const event = await this.lockEvent(id, principal, transaction);
      if (Object.hasOwn(input, 'ticketId') && input.ticketId) {
        const ticket = await this.ticketForEvent(input.ticketId, principal, transaction);
        if (String(ticket.TenantId ?? '') !== String(event.TenantId ?? '')) {
          throw new BadRequestException('Заявка относится к другой организации.');
        }
      }

      const values: unknown[] = [id];
      const assignments = fields.map(([column, value]) => {
        values.push(value);
        return `"${column}"=$${values.length}`;
      });
      values.push(principal.id);
      assignments.push('"LastModificationTime"=now()');
      assignments.push(`"LastModifierId"=$${values.length}`);
      const updated = await transaction.query<EventRow>(
        `UPDATE public."Events" SET ${assignments.join(', ')}
         WHERE "Id"=$1 RETURNING *`,
        values,
      );
      return updated.rows[0];
    });
  }

  async delete(id: string, principal: Principal) {
    return this.database.transaction(async (transaction) => {
      this.requirePermission(principal, 'Calendar.Delete');
      await this.lockEvent(id, principal, transaction);
      const result = await transaction.query<EventRow>(
        `UPDATE public."Events"
         SET "IsDeleted"=true,"DeletionTime"=now(),"DeleterId"=$2,
             "LastModificationTime"=now(),"LastModifierId"=$2
         WHERE "Id"=$1 RETURNING *`,
        [id, principal.id],
      );
      return result.rows[0];
    });
  }

  private period(startValue?: string, endValue?: string) {
    if (!startValue || !endValue) {
      throw new BadRequestException('Укажите начало и конец периода.');
    }
    const start = new Date(startValue);
    const end = new Date(endValue);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime())) {
      throw new BadRequestException('Некорректный период событий.');
    }
    if (end <= start) throw new BadRequestException('Проверьте период.');
    return { start, end };
  }

  private eventDate(input?: string) {
    if (!input) throw new BadRequestException('Укажите дату события.');
    const eventDate = new Date(input);
    if (!Number.isFinite(eventDate.getTime())) {
      throw new BadRequestException('Некорректная дата события.');
    }
    return eventDate;
  }

  private requirePermission(principal: Principal, permission: string) {
    if (!principal.permissions.includes(permission)) {
      throw new ForbiddenException('Недостаточно прав.');
    }
  }

  private async ticketForEvent(
    ticketId: string,
    principal: Principal,
    transaction: SqlClient,
  ) {
    if (!/^\d+$/.test(ticketId))
      throw new BadRequestException('Некорректный номер заявки.');
    return this.tickets.assertTicketVisible(ticketId, principal, transaction);
  }

  private async assertTenantExists(tenantId: string, transaction: SqlClient) {
    const tenants = await transaction.query<EventRow>(
      `SELECT "Id" FROM public."AbpTenants" WHERE "Id"=$1 AND NOT "IsDeleted"`,
      [tenantId],
    );
    if (!tenants.rows[0]) throw new NotFoundException('Организация не найдена.');
  }

  private async lockEvent(id: string, principal: Principal, transaction: SqlClient) {
    const result = await transaction.query<EventRow>(
      `SELECT * FROM public."Events"
       WHERE "Id"=$1 AND NOT "IsDeleted"
         AND ("TenantId" IS NOT DISTINCT FROM $2::uuid OR "CreatorId"=$3)
       FOR UPDATE`,
      [id, principal.tenantId, principal.id],
    );
    const event = result.rows[0];
    if (!event) throw new NotFoundException('Событие не найдено.');
    return event;
  }
}
