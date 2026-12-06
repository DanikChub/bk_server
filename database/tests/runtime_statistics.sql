-- Run after 005_runtime_statistics.sql on a disposable initialized database.
-- Multiple historical settings for one contract/type previously generated
-- duplicate aggregate rows and failed ON CONFLICT DO UPDATE.
BEGIN;
SET LOCAL search_path = public;
SET LOCAL plpgsql.check_asserts = on;

DO $runtime_statistics$
DECLARE
    tenant_id uuid := 'f1000000-0000-0000-0000-000000000001';
    contract_status_id uuid := 'f1000000-0000-0000-0000-000000000002';
    contract_id uuid := 'f1000000-0000-0000-0000-000000000003';
    ticket_status_id uuid := 'f1000000-0000-0000-0000-000000000004';
    constraint_type_id uuid := 'f1000000-0000-0000-0000-000000000005';
    setting_old_id uuid := 'f1000000-0000-0000-0000-000000000006';
    setting_latest_id uuid := 'f1000000-0000-0000-0000-000000000007';
    ticket_id bigint;
    history_a_id uuid := 'f1000000-0000-0000-0000-000000000008';
    history_b_id uuid := 'f1000000-0000-0000-0000-000000000009';
    spent_a_id uuid := 'f1000000-0000-0000-0000-00000000000a';
    spent_b_id uuid := 'f1000000-0000-0000-0000-00000000000b';
    ticket_type_id uuid := 'a736e1b2-3ad6-471f-971f-d2a27f86a416';
    ticket_section_id uuid := '1736e1b2-3ad6-471f-971f-d2a27f86a417';
    stat_year integer := extract(year FROM now())::integer;
    stat_month integer := extract(month FROM now())::integer;
BEGIN
    INSERT INTO "TenantProfiles" ("Id","ShortName","LongName","CreationTime","ExtraProperties")
    VALUES (tenant_id,'Runtime fixture','Runtime statistics fixture',now(),'{}');
    INSERT INTO "ContractStatuses" ("Id","Code","Title","TenantId")
    VALUES (contract_status_id,'runtime-fixture','Runtime fixture',tenant_id);
    INSERT INTO "Contracts" ("Id","StatusId","TenantId","ContractStartDate","ContractFinishDate","CreationTime","Name")
    VALUES (contract_id,contract_status_id,tenant_id,now(),now()+interval '1 year',now(),'Runtime statistics fixture');
    INSERT INTO "TicketStatuses" ("Id","Name","DisplayName")
    VALUES (ticket_status_id,'RuntimeFixture','Runtime fixture');
    INSERT INTO "ConstraintTypes" ("Id","Name")
    VALUES (constraint_type_id,'Runtime fixture constraint');

    INSERT INTO "ContractSettings" ("Id","ContractId","ConstraintTypeId","Max","CreationTime")
    VALUES
      (setting_old_id,contract_id,constraint_type_id,10,date_trunc('month',now())-interval '2 months'),
      (setting_latest_id,contract_id,constraint_type_id,20,date_trunc('month',now())-interval '1 month');

    INSERT INTO "Tickets" ("TenantId","ContractId","TicketTypeId","TicketSectionId","TicketStatusId","Subject","Description","CreationTime","DueDate","AttachmentsCount","ExtraProperties")
    VALUES (tenant_id,contract_id,ticket_type_id,ticket_section_id,ticket_status_id,'Runtime fixture','Runtime fixture',now(),now()+interval '1 day',0,'{}')
    RETURNING "Id" INTO ticket_id;
    INSERT INTO "TicketHistory" ("Id","TicketId","TicketStatusId","CreationTime","Description")
    VALUES (history_a_id,ticket_id,ticket_status_id,now(),'Runtime spend A'),
           (history_b_id,ticket_id,ticket_status_id,now(),'Runtime spend B');
    INSERT INTO "TicketHoursSpentHistories" ("Id","TicketHistoryId","ConstraintTypeId","Spent","CreationTime")
    VALUES (spent_a_id,history_a_id,constraint_type_id,3,now()),
           (spent_b_id,history_b_id,constraint_type_id,2,now());

    ASSERT (SELECT count(*) FROM "ContractConstraintsByMonths" WHERE "ContractId"=contract_id AND "ConstraintTypeId"=constraint_type_id AND "Year"=stat_year AND "Month"=stat_month)=1,
      'Multiple settings must still produce one monthly aggregate row';
    ASSERT (SELECT "Sum" FROM "ContractConstraintsByMonths" WHERE "ContractId"=contract_id AND "ConstraintTypeId"=constraint_type_id AND "Year"=stat_year AND "Month"=stat_month)=5,
      'Both spends must aggregate without duplicate-setting multiplication';
    ASSERT (SELECT "MaxCount" FROM "ContractConstraintsByMonths" WHERE "ContractId"=contract_id AND "ConstraintTypeId"=constraint_type_id AND "Year"=stat_year AND "Month"=stat_month)=20,
      'The latest contract-specific setting supplies MaxCount';

    UPDATE "ContractSettings" SET "Max"=25 WHERE "Id"=setting_latest_id;
    ASSERT (SELECT "MaxCount" FROM "ContractConstraintsByMonths" WHERE "ContractId"=contract_id AND "ConstraintTypeId"=constraint_type_id AND "Year"=stat_year AND "Month"=stat_month)=25,
      'Updating the latest setting refreshes current MaxCount';

    UPDATE "TicketHistory" SET "IsDeleted"=true WHERE "Id"=history_a_id;
    ASSERT (SELECT "Sum" FROM "ContractConstraintsByMonths" WHERE "ContractId"=contract_id AND "ConstraintTypeId"=constraint_type_id AND "Year"=stat_year AND "Month"=stat_month)=2,
      'Soft-deleted history is excluded from the spend aggregate';

    UPDATE "Tickets" SET "IsDeleted"=true WHERE "Id"=ticket_id;
    ASSERT (SELECT "Count" FROM "ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=contract_id AND "TicketTypeId"=ticket_type_id AND "Year"=stat_year AND "Month"=stat_month)=0,
      'Soft-deleted ticket is excluded from monthly type counters';
    ASSERT (SELECT "Count" FROM "ContractTicketsByTicketSectionByMonths" WHERE "ContractId"=contract_id AND "TicketSectionId"=ticket_section_id AND "Year"=stat_year AND "Month"=stat_month)=0,
      'Soft-deleted ticket is excluded from monthly section counters';
    ASSERT (SELECT "Sum" FROM "ContractConstraintsByMonths" WHERE "ContractId"=contract_id AND "ConstraintTypeId"=constraint_type_id AND "Year"=stat_year AND "Month"=stat_month)=0,
      'Soft-deleted ticket is excluded from monthly spend aggregates';

    RAISE NOTICE 'Runtime statistics migration assertions passed (multiple settings, latest Max, soft deletion and monthly counters).';
END;
$runtime_statistics$;

ROLLBACK;
