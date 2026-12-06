import 'server-only';
import { rows, one, transaction, update } from '../db';
import type { Row } from '../db';
import type { Session } from '../auth/session';
import { requirePermission } from '../auth/session';
import { assert } from '../errors';
import type { PortalSnapshot, PortalAttachment, PortalTicket } from '@/entities/client-portal/model/types';
import { z } from 'zod';
import { createTicket } from './tickets';
import { scopeContract } from './contracts';
import { portalContractTimeline } from '@/entities/client-portal/model/contracts';
import { orderPortalServicePackages } from '@/entities/client-portal/model/service-packages';
import { legacyPortalHistoryKind } from '@/entities/client-portal/model/history-message';

const text=(v:unknown)=>String(v??'');
const iso=(v:unknown)=>v?new Date(v as string).toISOString():'';
const fullName=(r:Row)=>[r.LastName,r.FirstName,r.MiddleName].filter(Boolean).join(' ');
const attachment=(r:Row):PortalAttachment=>({id:text(r.Id),name:text(r.FileName),size:Number(r.SizeInBytes),type:text(r.ContentType)});
export async function portalSnapshot(s:Session):Promise<PortalSnapshot> {
  assert(s.tenantId,403,'Кабинет доступен пользователю организации');
  const profile=await one(`SELECT p.*,u."PhoneNumber" FROM "CustomerUserProfiles" p JOIN "AbpUsers" u ON u."Id"=p."IdentityUserId" WHERE p."IdentityUserId"=$1 AND p."TenantId"=$2`,[s.userId,s.tenantId]);assert(profile,404,'Профиль не найден');
  const organization=await one(`SELECT * FROM "TenantProfiles" WHERE "Id"=$1 AND NOT "IsDeleted"`,[s.tenantId]);assert(organization,404,'Организация не найдена');
  const [ticketNavigationStatusRows,myTicketCountRows,favoriteCountRows]=await Promise.all([
    rows(`SELECT s."Name",count(t."Id")::text AS "Count" FROM "TicketStatuses" s LEFT JOIN "Tickets" t ON t."TicketStatusId"=s."Id" AND t."TenantId"=$1 AND NOT t."IsDeleted" AND (s."IsPublic" OR t."CreatorId"=$2) GROUP BY s."Id",s."Name"`,[s.tenantId,s.userId]),
    rows(`SELECT count(*)::text AS "Count" FROM "Tickets" WHERE "TenantId"=$1 AND NOT "IsDeleted"`,[s.tenantId]),
    rows(`SELECT count(*)::text AS "Count" FROM "TicketClientFavorites" WHERE "ClientId"=$1`,[profile.Id]),
  ]);
  const tickets=await rows(`SELECT t.*,st."Name" AS status,se."Name" AS section,e."FirstName",e."LastName",e."MiddleName",e."JobPost" AS "SpecialistJob",e."Phone" AS "SpecialistPhone",tt."Name" AS "TypeName",concat_ws(' ',author."Surname",author."Name") AS "AuthorName",EXISTS(SELECT 1 FROM "TicketClientFavorites" f WHERE f."TicketId"=t."Id" AND f."ClientId"=$2) AS favorite FROM "Tickets" t JOIN "TicketStatuses" st ON st."Id"=t."TicketStatusId" LEFT JOIN "TicketSections" se ON se."Id"=t."TicketSectionId" LEFT JOIN "EmployeeProfiles" e ON e."Id"=t."ResponsibleId" LEFT JOIN "TicketTypes" tt ON tt."Id"=t."TicketTypeId" LEFT JOIN "AbpUsers" author ON author."Id"=t."CreatorId" WHERE t."TenantId"=$1 AND NOT t."IsDeleted" AND ((st."IsPublic" AND st."Name"<>'Draft') OR t."CreatorId"=$3) ORDER BY t."CreationTime" DESC`,[s.tenantId,profile.Id,s.userId]);
  const allContracts=await rows(`SELECT c.*,s."Title" AS "StatusTitle" FROM "Contracts" c JOIN "ContractStatuses" s ON s."Id"=c."StatusId" WHERE c."TenantId"=$1 AND NOT c."IsDeleted" ORDER BY c."CreationTime" DESC`,[s.tenantId]);
  const ticketTypes=await rows(`SELECT "Id","Name" FROM "TicketTypes"`);
  const ticketSections=await rows(`SELECT "Id","Name" FROM "TicketSections" ORDER BY "Name"`);
  const ticketContracts=s.permissions.includes('Contract.Get')?await rows(`SELECT c."Id",c."Name",c."ContractStartDate",c."ContractFinishDate" FROM "Contracts" c JOIN "ContractStatuses" status ON status."Id"=c."StatusId" WHERE c."TenantId"=$1 AND NOT c."IsDeleted" AND c."ContractStartDate"<=now() AND c."ContractFinishDate">=now() AND status."Code"='in progress' ORDER BY c."ContractStartDate" DESC`,[s.tenantId]):[];
  const ticketEditContracts=await rows(`SELECT c."Id",c."ContractFinishDate"<now() AS "Expired" FROM "Contracts" c WHERE c."TenantId"=$1 AND NOT c."IsDeleted" ORDER BY c."ContractFinishDate"`,[s.tenantId]);
  const packages=await rows(`SELECT p."Name",l.* FROM "ContractServicePackages" l JOIN "ServicePackages" p ON p."Id"=l."ServicePackageId" JOIN "Contracts" c ON c."Id"=l."ContractId" WHERE c."TenantId"=$1 AND NOT c."IsDeleted"`,[s.tenantId]);
  const servicePackageRows=await rows(`SELECT sp."Id",sp."Name",EXISTS(SELECT 1 FROM "ContractServicePackages" l JOIN "Contracts" c ON c."Id"=l."ContractId" WHERE l."ServicePackageId"=sp."Id" AND c."TenantId"=$1 AND NOT c."IsDeleted") AS "Active" FROM "ServicePackages" sp`,[s.tenantId]);
  const servicePackages=orderPortalServicePackages(servicePackageRows.map(item=>({id:text(item.Id),name:text(item.Name),active:Boolean(item.Active)})));
  const limits=await rows(`SELECT m.*,t."Name" FROM "ContractConstraintsByMonths" m JOIN "ConstraintTypes" t ON t."Id"=m."ConstraintTypeId" JOIN "Contracts" c ON c."Id"=m."ContractId" WHERE c."TenantId"=$1 AND NOT c."IsDeleted" ORDER BY m."Year" DESC,m."Month" DESC`,[s.tenantId]);
  const colleagues=await rows(`SELECT p."Id",p."FirstName",p."LastName",p."MiddleName" FROM "CustomerUserProfiles" p JOIN "AbpUsers" u ON u."Id"=p."IdentityUserId" WHERE p."TenantId"=$1 AND p."Id"<>$2 AND NOT u."IsDeleted" ORDER BY p."LastName"`,[s.tenantId,profile.Id]);
  const events=await rows(`SELECT * FROM "Events" WHERE "TenantId"=$1 AND "CreatorId"=$2 AND NOT "IsDeleted" ORDER BY "EventDate"`,[s.tenantId,s.userId]);
  const statuses:Record<string,PortalTicket['status']>={New:'Новая',InProgress:'В работе',MoreDetails:'Требует уточнения',Draft:'Черновик',Answered:'Закрыта',Renewed:'Возобновленная',WaitingForSpecialistResponse:'Ожидание ответа'};
  return {
    servicePackages,
    ticketNavigationCounts:{my:Number(myTicketCountRows[0]?.Count??0),favorites:Number(favoriteCountRows[0]?.Count??0),byStatus:Object.fromEntries(ticketNavigationStatusRows.map(item=>[text(item.Name),Number(item.Count??0)]))},
    profile:{id:text(profile.Id),name:fullName(profile),firstName:text(profile.FirstName),lastName:text(profile.LastName),middleName:text(profile.MiddleName),position:text(profile.JobPost),phone:text(profile.PhoneNumber),email:text(profile.Email),birthDate:iso(profile.DateOfBirthDay),avatarUrl:profile.UserAvatarFileId?'/api/v1/profile/avatar':undefined,organization:{name:text(organization.LongName),address:text(organization.Address),inn:text(organization.INNNumber),kpp:text(organization.KPPNumber),active:Boolean(organization.IsActive)},colleagues:colleagues.map(r=>({id:text(r.Id),name:fullName(r)}))},
    tickets:tickets.map(t=>({id:text(t.Id),subject:text(t.Subject),description:text(t.Description),status:statuses[text(t.status)]??'В работе',section:text(t.section),ticketTypeId:text(t.TicketTypeId),ticketSectionId:t.TicketSectionId?text(t.TicketSectionId):null,contractId:t.ContractId?text(t.ContractId):null,createdAt:iso(t.CreationTime),updatedAt:iso(t.LastModificationTime??t.CreationTime),dueDate:iso(t.DueDate),type:text(t.TypeName),authorName:text(t.AuthorName),specialistJob:text(t.SpecialistJob),specialistPhone:text(t.SpecialistPhone),specialistAvatarUrl:t.ResponsibleId?`/EmployeeAvatar/Avatar?employeeId=${encodeURIComponent(text(t.ResponsibleId))}`:undefined,packages:packages.filter(p=>p.ContractId===t.ContractId).map(p=>text(p.Name)),packageIds:packages.filter(p=>p.ContractId===t.ContractId).map(p=>text(p.ServicePackageId)),specialist:fullName(t)||'Не назначен',favorite:Boolean(t.favorite),rating:Number(t.Rating)||null,attachments:[],messages:[]})),
    contracts:allContracts.map(c=>{
      const contractLimits=limits.filter(l=>l.ContractId===c.Id),months=[...new Set(contractLimits.map(l=>`${l.Year}-${String(l.Month).padStart(2,'0')}`))];
      const timeline=portalContractTimeline(c.ContractStartDate as Date,c.ContractFinishDate as Date);
      return {id:text(c.Id),number:text(c.Name),statusTitle:text(c.StatusTitle),package:packages.filter(p=>p.ContractId===c.Id).map(p=>p.Name).join(', '),packages:packages.filter(p=>p.ContractId===c.Id).map(p=>text(p.Name)),startsAt:iso(c.ContractStartDate),endsAt:iso(c.ContractFinishDate),active:timeline.active,progress:timeline.progress,months:months.map(month=>({month,limits:contractLimits.filter(l=>`${l.Year}-${String(l.Month).padStart(2,'0')}`===month).map(l=>({title:text(l.Name),total:Number(l.MaxCount),used:Number(l.Sum)}))}))};
    }),
    ticketTypes:ticketTypes.map(r=>({id:text(r.Id),name:text(r.Name)})),
    ticketSections:ticketSections.map(r=>({id:text(r.Id),name:text(r.Name)})),
    ticketContracts:ticketContracts.map(c=>({id:text(c.Id),number:text(c.Name),startsAt:iso(c.ContractStartDate),endsAt:iso(c.ContractFinishDate),packages:packages.filter(p=>p.ContractId===c.Id).map(p=>text(p.Name))})),
    ticketEditContractId:ticketEditContracts.length===1?text(ticketEditContracts[0]!.Id):null,
    draftContractsExpired:ticketEditContracts.length>0&&Boolean(ticketEditContracts.at(-1)?.Expired),
    events:events.map(e=>{let extra:Record<string,unknown>={};try{extra=JSON.parse(text(e.ExtraProperties)||'{}');}catch{}return {id:text(e.Id),title:text(e.Title),date:iso(e.EventDate),completed:Boolean(extra.completed),important:e.EventType===1};}),
    content:{news:[],articles:[]},
  };
}
export async function portalTicketConversation(s:Session,ticketId:string) {
  assert(s.tenantId,403,'Кабинет доступен пользователю организации');
  assert(/^\d+$/.test(ticketId),400,'Некорректный номер заявки');
  const visible=await one(`SELECT t."Id" FROM "Tickets" t JOIN "TicketStatuses" st ON st."Id"=t."TicketStatusId" WHERE t."Id"=$1 AND t."TenantId"=$2 AND NOT t."IsDeleted" AND ((st."IsPublic" AND st."Name"<>'Draft') OR t."CreatorId"=$3)`,[ticketId,s.tenantId,s.userId]);
  assert(visible,404,'Заявка не найдена');
  const history=await rows(`SELECT h.*,u."Name" AS "FirstName",u."Surname" AS "LastName",u."UserName" FROM "TicketHistory" h LEFT JOIN "AbpUsers" u ON u."Id"=h."CreatorId" WHERE h."TicketId"=$1 AND NOT h."IsDeleted" AND NOT h."IsInternal" AND h."Type"<>5 ORDER BY h."CreationTime",h."Id"`,[ticketId]);
  const files=await rows(`SELECT f.* FROM "TicketAttachments" a JOIN "UploadedFiles" f ON f."Id"=a."UploadedFileId" WHERE a."TicketId"=$1`,[ticketId]);
  const historyFiles=history.length?await rows(`SELECT a."TicketHistoryId",f.* FROM "TicketHistoryAttachments" a JOIN "UploadedFiles" f ON f."Id"=a."UploadedFileId" WHERE a."TicketHistoryId"=ANY($1::uuid[])`,[history.map(item=>item.Id)]):[];
  return {
    attachments:files.map(attachment),
    messages:history.map(item=>({id:text(item.Id),kind:legacyPortalHistoryKind(Number(item.Type)),creatorId:text(item.CreatorId),read:Boolean(item.ReadBySpecialistDate),readByClient:Boolean(item.ReadByClientDate),author:fullName(item)||text(item.UserName)||'Система',text:text(item.Description),createdAt:iso(item.CreationTime),attachments:historyFiles.filter(file=>file.TicketHistoryId===item.Id).map(attachment)})),
  };
}
export async function portalProfile(s:Session,body:unknown) {
  assert(s.tenantId,403,'Кабинет клиента недоступен');
  const data=z.object({firstName:z.string().max(256),lastName:z.string().max(256),middleName:z.string().max(256),position:z.string().max(1000),phone:z.string().max(16),email:z.string().email().max(256),birthDate:z.string().refine(v=>!v||Number.isFinite(Date.parse(v)),'Некорректная дата')}).strict().parse(body);
  await transaction(async db=>{
    const profile=await one(`SELECT "Id" FROM "CustomerUserProfiles" WHERE "IdentityUserId"=$1 AND "TenantId"=$2`,[s.userId,s.tenantId],db);assert(profile,404,'Профиль не найден');
    await update('CustomerUserProfiles',profile.Id,{FirstName:data.firstName,LastName:data.lastName,MiddleName:data.middleName,JobPost:data.position,Email:data.email,DateOfBirthDay:data.birthDate||null},db,s.userId);
    await update('AbpUsers',s.userId,{Email:data.email,NormalizedEmail:data.email.toUpperCase(),PhoneNumber:data.phone},db,s.userId);
  });
  return (await portalSnapshot(s)).profile;
}
export async function completeEvent(s:Session,id:string,body:unknown) {
  const {completed}=z.object({completed:z.boolean()}).strict().parse(body);z.string().uuid().parse(id);requirePermission(s,'Calendar.Edit');
  await transaction(async db=>{
    const event=await one(`SELECT * FROM "Events" WHERE "Id"=$1 AND "CreatorId"=$2 AND "TenantId" IS NOT DISTINCT FROM $3::uuid AND NOT "IsDeleted" FOR UPDATE`,[id,s.userId,s.tenantId],db);assert(event,404,'Событие не найдено');
    const extra=JSON.parse(text(event.ExtraProperties)||'{}');extra.completed=completed;
    await update('Events',id,{ExtraProperties:JSON.stringify(extra)},db,s.userId);
  });return (await portalSnapshot(s)).events.find(e=>e.id===id);
}
export async function renewal(s:Session,body:unknown) {
  assert(s.tenantId,403,'Кабинет клиента недоступен');requirePermission(s,'Ticket.Create');
  const data=z.object({contractId:z.string().uuid(),description:z.string().trim().min(1).max(1_000_000)}).strict().parse(body);
  const contract=await scopeContract(s,data.contractId);
  const type=await one(`SELECT "Id" FROM "TicketTypes" WHERE "Name"='Письменная'`);assert(type,409,'Тип письменной заявки не настроен');
  return createTicket(s,{subject:`Продление договора ${contract.Name}`,description:data.description,ticketTypeId:type.Id,contractId:data.contractId},{allowExpiredContract:true});
}
