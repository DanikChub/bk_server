import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Principal } from '../auth/auth.types';
import { DatabaseService } from '../database/database.service';
import { TicketsService } from './tickets.service';
import { SetSpentTimeDto } from './spent-history.dto';

const emptyId = '00000000-0000-0000-0000-000000000000';

@Injectable()
export class TicketSpentHistoryService {
  constructor(
    private readonly database: DatabaseService,
    private readonly tickets: TicketsService,
  ) {}

  async listConstraintTypes() {
    const result = await this.database.query<{ Id: string; Name: string | null }>(
      `SELECT "Id","Name" FROM "ConstraintTypes"`,
    );
    return result.rows.map(({ Id, Name }) => ({
      id: Id,
      name: Name,
      nowCount: 0,
      maxCount: 0,
    }));
  }

  async listTicketRanges(ticketId: string, principal: Principal) {
    const ticket = await this.tickets.assertTicketVisible(ticketId, principal);
    const result = await this.database.query<{
      Name: string | null;
      NowCount: number;
      MaxCount: number | null;
    }>(
      `SELECT c."Name",
              sum(spent."Spent")::int AS "NowCount",
              coalesce((SELECT setting."Max" FROM "ContractSettings" setting WHERE setting."ContractId"=$2 LIMIT 1),10)::int AS "MaxCount"
       FROM "TicketHistory" history
       JOIN "TicketHoursSpentHistories" spent ON spent."TicketHistoryId"=history."Id"
       JOIN "ConstraintTypes" c ON c."Id"=spent."ConstraintTypeId"
       WHERE history."TicketId"=$1 AND NOT history."IsDeleted" AND c."Name" IS NOT NULL
       GROUP BY c."Name"
       ORDER BY max(history."CreationTime") DESC,c."Name" ASC`,
      [ticketId, ticket.ContractId ?? null],
    );
    return result.rows.map(({ Name, NowCount, MaxCount }) => ({
      id: emptyId,
      name: Name,
      nowCount: NowCount,
      maxCount: MaxCount ?? 10,
    }));
  }

  async listDisplayByContract(contractIdInput: string, principal: Principal) {
    const contractId = contractIdInput === 'null' ? null : contractIdInput;
    if (principal.tenantId) {
      const contract = await this.database.query(
        `SELECT 1 FROM "Contracts" WHERE "Id" IS NOT DISTINCT FROM $1::uuid AND "TenantId"=$2 AND NOT "IsDeleted"`,
        [contractId, principal.tenantId],
      );
      if (!contract.rowCount) throw new NotFoundException('Договор не найден.');
    }
    const [histories, settings] = await Promise.all([
      this.database.query<{
        Month: number;
        Spent: number;
        Name: string | null;
      }>(
        `SELECT extract(month FROM history."CreationTime")::int AS "Month",spent."Spent",c."Name"
         FROM "TicketHistory" history
         JOIN "Tickets" ticket ON ticket."Id"=history."TicketId"
         JOIN "TicketHoursSpentHistories" spent ON spent."TicketHistoryId"=history."Id"
         JOIN "ConstraintTypes" c ON c."Id"=spent."ConstraintTypeId"
         WHERE ticket."ContractId" IS NOT DISTINCT FROM $1::uuid
           AND NOT ticket."IsDeleted"
           AND NOT history."IsDeleted"
           AND ($2::uuid IS NULL OR ticket."TenantId"=$2::uuid)
         ORDER BY history."CreationTime" DESC,c."Name" ASC`,
        [contractId, principal.tenantId ?? null],
      ),
      this.database.query<{
        Name: string | null;
        Max: number;
        Month: number;
      }>(
        `SELECT c."Name",setting."Max",extract(month FROM setting."CreationTime")::int AS "Month"
         FROM "ContractSettings" setting
         JOIN "ConstraintTypes" c ON c."Id"=setting."ConstraintTypeId"
         WHERE setting."ContractId" IS NOT DISTINCT FROM $1::uuid`,
        [contractId],
      ),
    ]);

    type ConstraintRange = {
      id: string;
      name: string | null;
      nowCount: number;
      maxCount: number;
    };
    type MonthGroup = {
      month: number;
      contractId: null;
      constraintTypes: ConstraintRange[];
    };
    const groups: MonthGroup[] = [];
    let lastMonth = -1;
    for (const history of histories.rows) {
      const name = history.Name;
      const setting = settings.rows.find((row) => row.Name === name);
      const historyMonth = history.Month;
      const settingMonth = setting?.Month ?? historyMonth;
      if (historyMonth !== settingMonth) continue;

      if (lastMonth !== historyMonth) {
        groups.push({ month: historyMonth, contractId: null, constraintTypes: [] });
      }
      const constraintTypes = groups[groups.length - 1]!.constraintTypes;
      let spent = history.Spent;
      const existing = constraintTypes.find((row) => row.name === name);
      if (existing) {
        spent += existing.nowCount;
        // The legacy implementation removes the final item rather than the
        // matching item. Preserve this DTO aggregation behavior for parity.
        constraintTypes.splice(constraintTypes.length - 1, 1);
      }
      constraintTypes.push({
        id: emptyId,
        name,
        nowCount: spent,
        maxCount: setting?.Max ?? 10,
      });
      lastMonth = historyMonth;
    }
    return groups;
  }

  async setSpentTime(input: SetSpentTimeDto, principal: Principal) {
    if (!principal.permissions.includes('TicketHoursSpentHistory.Create')) {
      throw new ForbiddenException('Недостаточно прав.');
    }
    const id = input.id ?? randomUUID();
    return this.database.transaction(async (db) => {
      const inserted = await db.query<{ Id: string }>(
        `INSERT INTO "TicketHoursSpentHistories" ("Id","Spent","ConstraintTypeId","TicketHistoryId","CreationTime","CreatorId")
         VALUES ($1,$2,$3,$4,now(),$5) RETURNING "Id"`,
        [id, input.spent, input.constraintTypeId, input.ticketHistoryId, principal.id],
      );
      if (!inserted.rowCount) throw new NotFoundException('Запись списания не создана.');
      const result = await db.query<Record<string, unknown>>(
        `SELECT spent."Id",spent."Spent",spent."TicketHistoryId",spent."CreationTime",spent."CreatorId",spent."LastModificationTime",spent."LastModifierId",c."Name" AS "ConstraintTypeName"
         FROM "TicketHoursSpentHistories" spent
         JOIN "ConstraintTypes" c ON c."Id"=spent."ConstraintTypeId"
         WHERE spent."Id"=$1`,
        [id],
      );
      const row = result.rows[0]!;
      return {
        id: row.Id,
        spent: row.Spent,
        constraintTypeName: row.ConstraintTypeName,
        ticketHistoryId: row.TicketHistoryId,
        creationTime: row.CreationTime,
        creatorId: row.CreatorId,
        lastModificationTime: row.LastModificationTime,
        lastModifierId: row.LastModifierId,
      };
    });
  }
}
