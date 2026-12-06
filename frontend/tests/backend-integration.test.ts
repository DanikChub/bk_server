import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { bootstrap } from '../src/server/bootstrap';
import { pool, one, rows, transaction, insert, update } from '../src/server/db';
import { customerEditor } from '../src/server/modules/customer-editor';
import { customers } from '../src/server/modules/customers';
import { users } from '../src/server/modules/users';
import { contracts } from '../src/server/modules/contracts';
import { createTicket, ticketDetails, mutateTicket, listTickets } from '../src/server/modules/tickets';
import { type Session } from '../src/server/auth/session';
import { createServer, type Server } from 'node:http';
import { uploadFiles, downloadFile, downloadZip } from '../src/server/modules/files';
import { login } from '../src/server/auth/session';
import { portalSnapshot, portalTicketConversation } from '../src/server/modules/portal';
import { queueJob } from '../src/server/jobs/queue';
import { runJob } from '../src/server/jobs/worker';
import { applyTenantEvent } from '../src/server/jobs/tenant-events';
import { randomUUID } from 'node:crypto';
import { statusCounts, spentTime, ticketSpent } from '../src/server/modules/statistics';
import { asset } from '../src/server/modules/assets';
import { sendEmail } from '../src/server/integrations/email';
import { createServer as createTcpServer } from 'node:net';
import { productionCalendar } from '../src/server/integrations/calendar';
import { roles, userPermissions } from '../src/server/modules/permissions';
import { deleteObject, objectKey, putObject } from '../src/server/storage/s3';

const enabled=Boolean(process.env.BACKEND_TEST_DATABASE_URL);
if(enabled)process.env.DATABASE_URL=process.env.BACKEND_TEST_DATABASE_URL;
let admin:Session,client:Session,other:Session,customerId:string,contractId:string,ticketId:string;
let s3Server:Server;
const objects=new Map<string,Buffer>();
const failedDeletes=new Set<string>();
const q=new URLSearchParams();
test('employee avatar object keys match the dedicated legacy blob container',()=>{
  const fileId=randomUUID();
  assert.equal(objectKey(null,fileId,'employee-avatar'),fileId);
  assert.equal(objectKey(null,fileId,'public'),`host/${fileId}`);
});
test('public avatar storage defaults to the legacy bucket and honors an explicit override',{skip:!enabled},async()=>{
  const previous=process.env.S3_PUBLIC_BUCKET;
  const id=randomUUID();
  try{
    delete process.env.S3_PUBLIC_BUCKET;
    await putObject('public',null,id,Buffer.from('legacy bucket default'),'application/octet-stream');
    assert.ok(objects.has(`/kv-public/host/${id}`));

    process.env.S3_PUBLIC_BUCKET='public-files';
    const overrideId=randomUUID();
    await putObject('public',null,overrideId,Buffer.from('custom bucket'),'application/octet-stream');
    assert.ok(objects.has(`/public-files/host/${overrideId}`));
  }finally{
    if(previous===undefined)delete process.env.S3_PUBLIC_BUCKET;
    else process.env.S3_PUBLIC_BUCKET=previous;
  }
});
before(async()=>{
  if(!enabled)return;
  assert.match(process.env.DATABASE_URL!,/backend_test/,'Integration tests must use a dedicated backend_test database');
  const adminUserName=process.env.HTTP_SMOKE_ADMIN ?? `integration-${randomUUID().slice(0,8)}`;
  const result=await bootstrap({userName:adminUserName,email:`${adminUserName}@example.test`,password:'Integration-Admin-Password!'});
  admin={userId:String((result as {id:string}).id),tenantId:null,userName:adminUserName,roles:['admin'],permissions:[],specialistId:null};
  s3Server=createServer(async(req,res)=>{
    const key=new URL(req.url!,'http://localhost').pathname;
    if(req.method==='PUT'){const parts:Buffer[]=[];for await(const part of req)parts.push(Buffer.from(part));objects.set(key,Buffer.concat(parts));res.writeHead(200);res.end();}
    else if(req.method==='GET' && objects.has(key)){const data=objects.get(key)!;res.writeHead(200,{'Content-Length':data.length,'Content-Type':'application/octet-stream'});res.end(data);}
    else if(req.method==='DELETE' && failedDeletes.has(key)){res.writeHead(500);res.end('Injected S3 deletion failure');}
    else if(req.method==='DELETE'){objects.delete(key);res.writeHead(204);res.end();}
    else{res.writeHead(404);res.end();}
  });
  await new Promise<void>(resolve=>s3Server.listen(0,'127.0.0.1',resolve));
  const port=(s3Server.address() as {port:number}).port;
  Object.assign(process.env,{S3_ENDPOINT:`http://127.0.0.1:${port}`,S3_REGION:'us-east-1',S3_ACCESS_KEY_ID:'test-key',S3_SECRET_ACCESS_KEY:'test-secret',S3_FORCE_PATH_STYLE:'true',S3_ATTACHMENTS_BUCKET:'attachments',S3_STORIES_BUCKET:'stories',S3_PUBLIC_BUCKET:'public'});
});
after(async()=>{if(enabled){await pool().end();if(s3Server)await new Promise<void>((resolve,reject)=>s3Server.close(error=>error?reject(error):resolve()));}});

test('customer creation atomically creates tenant, role, grants, contract statuses and outbox', {skip:!enabled},async()=>{
  const result=await customers(admin,undefined,undefined,'POST',{LongName:'Тестовый клиент',ShortName:'Тест'},q) as {Id:string};customerId=result.Id;
  assert.ok(await one(`SELECT "Id" FROM "AbpTenants" WHERE "Id"=$1`,[customerId]));
  assert.equal((await rows(`SELECT * FROM "ContractStatuses" WHERE "TenantId"=$1`,[customerId])).length,4);
  assert.equal((await rows(`SELECT * FROM "AbpPermissionGrants" WHERE "TenantId"=$1`,[customerId])).length,11);
  assert.equal((await rows(`SELECT * FROM "NextJobs" WHERE "Kind"='tenant.created' AND "Payload"->>'id'=$1`,[customerId])).length,1);
  const created=await users(admin,undefined,undefined,'POST',{userName:'client',password:'Client-Password!',email:'client@example.test',tenantId:customerId},q) as {id:string};
  client={userId:created.id,tenantId:customerId,userName:'client',roles:['Клиент'],permissions:['TicketAttachments.Create'],specialistId:null};
  const second=await customers(admin,undefined,undefined,'POST',{LongName:'Другой клиент',ShortName:'Другой'},q) as {Id:string};
  other={...client,tenantId:second.Id};
});
test('direct user permissions replace only that user provider and stay scoped to the target tenant',{skip:!enabled},async()=>{
  const roleGrantCount=(await rows(
    `SELECT "Name" FROM "AbpPermissionGrants"
     WHERE "TenantId"=$1 AND "ProviderName"='R' AND "ProviderKey"='Клиент'`,
    [client.tenantId],
  )).length;
  assert.deepEqual(await userPermissions(admin,client.userId,'GET',undefined),{permissions:[]});
  await userPermissions(admin,client.userId,'PUT',{permissions:['Ticket.Get','Ticket.Create','Ticket.Create']});
  const saved=await userPermissions(admin,client.userId,'GET',undefined) as {permissions:{Name:string}[]};
  assert.deepEqual(saved.permissions.map(grant=>grant.Name),['Ticket.Create','Ticket.Get']);
  assert.equal((await rows(
    `SELECT "Name" FROM "AbpPermissionGrants"
     WHERE "TenantId"=$1 AND "ProviderName"='R' AND "ProviderKey"='Клиент'`,
    [client.tenantId],
  )).length,roleGrantCount);
  const tenantOperator:Session={...client,userId:randomUUID(),permissions:['AbpIdentity.Users.ManagePermissions']};
  await userPermissions(tenantOperator,client.userId,'PUT',{permissions:['Ticket.Edit']});
  assert.deepEqual((await userPermissions(tenantOperator,client.userId,'GET',undefined) as {permissions:{Name:string}[]}).permissions,[{Name:'Ticket.Edit'}]);
  await assert.rejects(()=>userPermissions(tenantOperator,admin.userId,'GET',undefined),/не найден/);
  await assert.rejects(()=>userPermissions(client,client.userId,'PUT',{permissions:['Ticket.Delete']}),/Недостаточно прав/);
  await assert.rejects(
    ()=>userPermissions(admin,randomUUID(),'GET',undefined),
    /Пользователь не найден/,
  );
});
test('ABP role permissions control tenant role listing, creation and grants',{skip:!enabled},async()=>{
  const tenantOperator:Session={...client,userId:randomUUID(),roles:['Role manager'],permissions:[
    'AbpIdentity.Roles','AbpIdentity.Roles.Create','AbpIdentity.Roles.ManagePermissions',
  ]};
  const existing=await roles(tenantOperator,undefined,undefined,'GET',undefined,q) as {Name:string}[];
  assert.ok(existing.some(role=>role.Name==='Клиент'));
  const created=await roles(tenantOperator,undefined,undefined,'POST',{name:'Tenant Specialist'},q) as {Id:string};
  await roles(tenantOperator,created.Id,'permissions','POST',{permissions:['Ticket.Get','Ticket.Create']},q);
  const saved=await roles(tenantOperator,created.Id,undefined,'GET',undefined,q) as {permissions:{Name:string}[]};
  assert.deepEqual(saved.permissions.map(permission=>permission.Name),['Ticket.Create','Ticket.Get']);
  await assert.rejects(
    ()=>roles(tenantOperator,undefined,undefined,'GET',undefined,new URLSearchParams({tenantId:other.tenantId})),
    /Нет доступа к ролям этой организации/,
  );
  await assert.rejects(()=>roles(client,undefined,undefined,'GET',undefined,q),/Недостаточно прав/);
});
test('contract, type, status and section produce a real ticket and trigger aggregates',{skip:!enabled},async()=>{
  const st=await one(`SELECT "Id" FROM "ContractStatuses" WHERE "TenantId"=$1 AND "Code"='in progress'`,[customerId]);
  const contract=await contracts(admin,undefined,undefined,'POST',{name:'Договор №1',tenantId:customerId,startsAt:'2026-01-01T00:00:00Z',endsAt:'2099-12-31T00:00:00Z',statusId:st!.Id},q) as {Id:string};contractId=contract.Id;
  const type=await one(`SELECT "Id" FROM "TicketTypes" ORDER BY "Id" LIMIT 1`),section=await one(`SELECT "Id" FROM "TicketSections" LIMIT 1`);
  const ticket=await createTicket(client,{subject:'Вопрос',description:'Описание',ticketTypeId:type!.Id,ticketSectionId:section!.Id,contractId});ticketId=String(ticket.Id);
  assert.equal(ticket.TenantId,customerId);
  const counts=await rows(`SELECT * FROM "ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1`,[contractId]);assert.equal(counts.length,1);assert.equal(counts[0].Count,1);
  assert.equal((await listTickets(client,q)).totalCount,1);
  assert.equal((await listTickets(other,q)).totalCount,0);
  await assert.rejects(()=>ticketDetails(other,ticketId),/не найдена/);
});
test('internal messages never appear in client details; client cannot forge privileged reply fields',{skip:!enabled},async()=>{
  await mutateTicket(admin,ticketId,'reply',{description:'Секретная заметка',internal:true});
  await mutateTicket(client,ticketId,'reply',{description:'Сообщение клиента'});
  const staff=await ticketDetails(admin,ticketId),publicView=await ticketDetails(client,ticketId);
  assert.ok(staff.history.some(h=>h.Description==='Секретная заметка'));
  assert.equal(publicView.history.some(h=>h.Description==='Секретная заметка'),false);
  await assert.rejects(()=>mutateTicket(client,ticketId,'reply',{description:'attack',internal:true}),/Недоступные поля/);
});
test('response, status change and limit write roll back as a unit on invalid reference',{skip:!enabled},async()=>{
  const before=await ticketDetails(admin,ticketId),st=await one(`SELECT "Id" FROM "TicketStatuses" WHERE "Name"='Answered'`);
  await assert.rejects(()=>mutateTicket(admin,ticketId,'reply',{description:'Must rollback',statusId:st!.Id,constraintTypeId:'00000000-0000-0000-0000-000000000001',spent:2}));
  const after=await ticketDetails(admin,ticketId);
  assert.equal(after.history.length,before.history.length);assert.equal(after.TicketStatusId,before.TicketStatusId);
});
test('limit writes use original PostgreSQL trigger, closed ticket reopens on customer reply',{skip:!enabled},async()=>{
  const constraint=await one(`SELECT "Id" FROM "ConstraintTypes" LIMIT 1`);
  await contracts(admin,contractId,'limits','POST',{constraintTypeId:constraint!.Id,max:10},q);
  await mutateTicket(admin,ticketId,'reply',{description:'Ответ специалиста',constraintTypeId:constraint!.Id,spent:3});
  const aggregate=await one(`SELECT "Sum","MaxCount" FROM "ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2`,[contractId,constraint!.Id]);
  assert.equal(aggregate!.Sum,3);assert.equal(aggregate!.MaxCount,10);
  const closed=await one(`SELECT "Id" FROM "TicketStatuses" WHERE "Name"='Answered'`),renewed=await one(`SELECT "Id" FROM "TicketStatuses" WHERE "Name"='Renewed'`);
  await mutateTicket(admin,ticketId,'status',{statusId:closed!.Id});
  await mutateTicket(client,ticketId,'reply',{description:'Дополнительный вопрос'});
  assert.equal((await ticketDetails(client,ticketId)).TicketStatusId,renewed!.Id);
});
test('favorites are scoped and idempotent',{skip:!enabled},async()=>{
  await mutateTicket(client,ticketId,'favorite',{favorite:true});await mutateTicket(client,ticketId,'favorite',{favorite:true});
  assert.equal((await listTickets(client,new URLSearchParams({favorite:'true'}))).totalCount,1);
});
test('legacy password login persists failures, isolates tenant and stores only hashed session tokens',{skip:!enabled},async()=>{
  await assert.rejects(()=>login('client','wrong','Тест','test'),/Неверные/);
  assert.equal((await one(`SELECT "AccessFailedCount" FROM "AbpUsers" WHERE "Id"=$1`,[client.userId]))!.AccessFailedCount,1);
  await assert.rejects(()=>login('client','Client-Password!',null,'test'),/Неверные/);
  const token=await login('client','Client-Password!','Тест','test');assert.match(token,/^[a-f0-9]{64}$/);
  const stored=await one(`SELECT "TokenHash","UserId" FROM "NextSessions" WHERE "UserId"=$1`,[client.userId]);assert.notEqual(stored!.TokenHash,token);
  assert.equal((await one(`SELECT "AccessFailedCount" FROM "AbpUsers" WHERE "Id"=$1`,[client.userId]))!.AccessFailedCount,0);
});
test('S3 upload and streamed download preserve legacy tenant paths; ZIP and tenant checks work',{skip:!enabled},async()=>{
  const form=new FormData();form.append('files',new File(['Содержимое файла'],'вложение.txt',{type:'text/plain'}));
  const uploaded=await uploadFiles(client,ticketId,new Request('http://localhost/upload',{method:'POST',body:form}));
  assert.equal(uploaded.length,1);const id=String(uploaded[0].Id);
  assert.ok(objects.has(`/attachments/tenants/${customerId}/${id}`));
  const response=await downloadFile(client,ticketId,id);assert.equal(await response.text(),'Содержимое файла');
  assert.match(response.headers.get('content-disposition')!,/filename\*=UTF-8/);
  await assert.rejects(()=>downloadFile(other,ticketId,id),/не найдена/);
  const zip=await downloadZip(client,ticketId),buffer=Buffer.from(await zip.arrayBuffer());assert.equal(buffer.subarray(0,2).toString(),'PK');assert.ok(buffer.includes(Buffer.from(id)));
  const snapshot=await portalSnapshot(client);assert.ok(snapshot.tickets.some(t=>t.id===ticketId && t.attachments.length===0 && t.messages.length===0));
  const conversation=await portalTicketConversation(client,ticketId);assert.ok(conversation.attachments.some(file=>file.id===id));
  assert.equal(conversation.messages.some(message=>message.text==='Секретная заметка'),false);
});
test('client profile colleagues exclude self and deleted users, include blocked users and stay tenant-scoped',{skip:!enabled},async()=>{
  const suffix=randomUUID().slice(0,8);
  const portalCustomer=await customers(admin,undefined,undefined,'POST',{LongName:`Портал ${suffix}`,ShortName:`П${suffix}`},q) as {Id:string};
  const portalUser=await users(admin,undefined,undefined,'POST',{userName:`portal-${suffix}`,password:'Portal-Client-Password!',email:`portal-${suffix}@example.test`,firstName:'Текущий',lastName:'Клиент',tenantId:portalCustomer.Id},q) as {id:string};
  const clientForPortal:Session={userId:portalUser.id,tenantId:portalCustomer.Id,userName:`portal-${suffix}`,roles:['Клиент'],permissions:[],specialistId:null};
  const colleague=await users(admin,undefined,undefined,'POST',{userName:`colleague-${suffix}`,password:'Portal-Colleague-Password!',email:`colleague-${suffix}@example.test`,firstName:'Коллега',lastName:'Тестовый',tenantId:portalCustomer.Id},q) as {id:string};
  const deleted=await users(admin,undefined,undefined,'POST',{userName:`deleted-${suffix}`,password:'Portal-Deleted-Password!',email:`deleted-${suffix}@example.test`,firstName:'Удалённый',lastName:'Тестовый',tenantId:portalCustomer.Id},q) as {id:string};
  const otherCustomer=await customers(admin,undefined,undefined,'POST',{LongName:`Чужой ${suffix}`,ShortName:`Ч${suffix}`},q) as {Id:string};
  const foreign=await users(admin,undefined,undefined,'POST',{userName:`foreign-${suffix}`,password:'Foreign-Colleague-Password!',email:`foreign-${suffix}@example.test`,firstName:'Чужой',lastName:'Клиент',tenantId:otherCustomer.Id},q) as {id:string};
  await update('AbpUsers',colleague.id,{IsActive:false});
  await update('AbpUsers',deleted.id,{IsDeleted:true});
  const snapshot=await portalSnapshot(clientForPortal);
  const names=snapshot.profile.colleagues.map(person=>person.name);
  assert.deepEqual(names,['Тестовый Коллега']);
  assert.equal(names.some(name=>name.includes('client')),false);
  assert.equal(names.some(name=>name.includes('Чужой')),false);
  assert.ok(await one(`SELECT "Id" FROM "AbpUsers" WHERE "Id"=$1`,[foreign.id]));
});
test('failed attachment SQL write compensates the object already uploaded to S3',{skip:!enabled},async()=>{
  await rows(`CREATE FUNCTION backend_test_reject_attachment() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$`);
  await rows(`CREATE TRIGGER backend_test_reject_attachment BEFORE INSERT ON "TicketAttachments" FOR EACH ROW EXECUTE FUNCTION backend_test_reject_attachment()`);
  const count=objects.size,before=(await one(`SELECT count(*)::integer AS count FROM "UploadedFiles"`))!.count;
  try{
    const form=new FormData();form.append('files',new File(['Rollback me'],'rollback.txt'));
    await assert.rejects(()=>uploadFiles(client,ticketId,new Request('http://localhost/upload',{method:'POST',body:form})),/test failure/);
    assert.equal(objects.size,count);assert.equal((await one(`SELECT count(*)::integer AS count FROM "UploadedFiles"`))!.count,before);
  }finally{await rows(`DROP TRIGGER backend_test_reject_attachment ON "TicketAttachments"`);await rows(`DROP FUNCTION backend_test_reject_attachment()`);}
});
test('ticket creation and reply roll back with failed attachment writes in the same transaction',{skip:!enabled},async()=>{
  const type=await one(`SELECT "Id" FROM "TicketTypes" LIMIT 1`);
  const before=await ticketDetails(admin,ticketId),count=objects.size;
  const attachment=()=>{const form=new FormData();form.append('files',new File(['Rollback entire command'],'atomic.txt'));return form;};
  await assert.rejects(()=>transaction(async()=>{
    const ticket=await createTicket(client,{subject:'Atomic rollback',description:'Описание',ticketTypeId:type!.Id,contractId});
    await uploadFiles(client,String(ticket.Id),attachment());
    throw new Error('atomic failure');
  }),/atomic failure/);
  assert.equal((await rows(`SELECT "Id" FROM "Tickets" WHERE "Subject"='Atomic rollback'`)).length,0);
  await assert.rejects(()=>transaction(async()=>{
    const history=await mutateTicket(client,ticketId,'reply',{description:'Atomic reply rollback'}) as {Id:string};
    const form=attachment();form.set('historyId',history.Id);await uploadFiles(client,ticketId,form);
    throw new Error('atomic failure');
  }),/atomic failure/);
  assert.equal((await ticketDetails(admin,ticketId)).history.length,before.history.length);
  assert.equal(objects.size,count);
});
test('reply notifications are transactional, target the creator and contain no internal message text',{skip:!enabled},async()=>{
  const count=async()=>Number((await one(`SELECT count(*)::integer AS n FROM "UserNotifications" WHERE "IdentityUserId"=$1`,[client.userId]))!.n);
  const before=await count();await mutateTicket(admin,ticketId,'reply',{description:'Private secret',internal:true});
  assert.equal(await count(),before+1);
  const notification=await one(`SELECT * FROM "UserNotifications" WHERE "IdentityUserId"=$1 ORDER BY "CreationTime" DESC LIMIT 1`,[client.userId]);assert.equal(notification!.Title,`Ответ по заявке ${ticketId}`);assert.equal(notification!.Url,`/client/ticket?id=${ticketId}`);
  await mutateTicket(client,ticketId,'reply',{description:'Self message'});assert.equal(await count(),before+1);
  await assert.rejects(()=>mutateTicket(admin,ticketId,'reply',{description:'Must rollback notification',constraintTypeId:randomUUID(),spent:1}));assert.equal(await count(),before+1);
});
test('full ticket edit and compound panel validate input and roll back all effects',{skip:!enabled},async()=>{
  const before=await ticketDetails(admin,ticketId);
  await mutateTicket(admin,ticketId,'update',{subject:'Отредактированная тема'});assert.equal((await ticketDetails(admin,ticketId)).Subject,'Отредактированная тема');
  await assert.rejects(()=>mutateTicket(admin,ticketId,'update',{subject:'forged',CreatorId:admin.userId}));
  const eventCount=Number((await one(`SELECT count(*)::integer AS n FROM "Events" WHERE "TicketId"=$1`,[ticketId]))!.n);
  await assert.rejects(()=>mutateTicket(admin,ticketId,'panel',{event:{title:'Rollback event',date:new Date().toISOString()},specialistId:randomUUID()}));
  assert.equal(Number((await one(`SELECT count(*)::integer AS n FROM "Events" WHERE "TicketId"=$1`,[ticketId]))!.n),eventCount);
  await mutateTicket(admin,ticketId,'update',{subject:before.Subject});
});
test('manager lists combine legacy additional managers and current responsible profiles',{skip:!enabled},async()=>{
  const manager=await users(admin,undefined,undefined,'POST',{userName:'test-manager',password:'Manager-Password!',email:'manager@example.test'},q) as {id:string;profileId:string};
  await rows(`INSERT INTO "TenantProfileManagers"("TenantProfileId","ManagerId") VALUES($1,$2)`,[customerId,manager.profileId]);
  const s:Session={...admin,userId:manager.id,roles:['Менеджер Отдела Продаж'],permissions:['Ticket','Ticket.Get','Contract','Contract.Get'],specialistId:null};
  const tickets=await listTickets(s,q);assert.ok(tickets.items.length);assert.ok(tickets.items.every(t=>t.TenantId===customerId));
  const page=await contracts(s,undefined,undefined,'GET',undefined,q) as {items:{TenantId:string}[]};assert.ok(page.items.length);assert.ok(page.items.every(c=>c.TenantId===customerId));
  const explicit=await listTickets(admin,new URLSearchParams({managerId:manager.profileId}));assert.equal(explicit.totalCount,tickets.totalCount);
  const counts=await statusCounts(s,new URLSearchParams({favorite:'true'}));assert.equal(counts.reduce((sum,c)=>sum+Number(c.count),0),0);
});
test('history ZIP selection cannot expose internal or foreign history files',{skip:!enabled},async()=>{
  const history=await mutateTicket(admin,ticketId,'reply',{description:'Hidden attachment',internal:true}) as {Id:string};
  const form=new FormData();form.set('historyId',history.Id);form.append('files',new File(['Internal file'],'internal.txt'));
  const files=await uploadFiles(admin,ticketId,form);
  await assert.rejects(()=>downloadZip(client,ticketId,{kind:'history',historyId:history.Id}),/не найдено/);
  await assert.rejects(()=>downloadZip(admin,ticketId,{kind:'history',historyId:randomUUID()}),/не найдено/);
  const zip=Buffer.from(await (await downloadZip(admin,ticketId,{kind:'history',historyId:history.Id})).arrayBuffer());assert.ok(zip.includes(Buffer.from(String(files[0].Id))));
  const ticketZip=Buffer.from(await (await downloadZip(admin,ticketId,{kind:'ticket'})).arrayBuffer());assert.equal(ticketZip.includes(Buffer.from(String(files[0].Id))),false);
});
test('administrative avatar operations check permissions and preserve public container tenant keys',{skip:!enabled},async()=>{
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a6K0AAAAASUVORK5CYII=','base64');
  const form=new FormData();form.set('file',new File([png],'avatar.png',{type:'image/png'}));
  await assert.rejects(()=>asset(client,'avatar','POST',new Request('http://localhost/upload',{method:'POST',body:form}),undefined,{userId:admin.userId,employee:true}),/сотрудникам/);
  const uploaded=await asset(admin,'avatar','POST',new Request('http://localhost/upload',{method:'POST',body:form}),undefined,{userId:client.userId,employee:false}) as {id:string};
  assert.ok(objects.has(`/public/tenants/${customerId}/${uploaded.id}`));
  const downloaded=await asset(admin,'avatar','GET',new Request('http://localhost/avatar'),undefined,{userId:client.userId,employee:false}) as Response;
  assert.equal(Buffer.compare(Buffer.from(await downloaded.arrayBuffer()),png),0);
  const identity=await users(admin,undefined,undefined,'POST',{userName:'attach-profile',password:'Attach-Profile-Password!',email:'attach@example.test'},q,true) as {id:string};
  await rows(`DELETE FROM "EmployeeProfiles" WHERE "IdentityUserId"=$1`,[identity.id]);
  const attached=await users(admin,identity.id,'profile','POST',undefined,q,true) as {IdentityUserId:string};assert.equal(attached.IdentityUserId,identity.id);
  await assert.rejects(()=>users(admin,identity.id,'profile','POST',undefined,q,true),/уже существует/);
});
test('package assignment semantics remain independent of public active contract eligibility',{skip:!enabled},async()=>{
  const pkg=await transaction(db=>insert('ServicePackages',{Name:'Package test',Style:''},db,admin.userId));
  await contracts(admin,contractId,'replace-package','POST',{servicePackageId:pkg.Id},q);
  const assigned=await customers(admin,customerId,'packages','GET',undefined,q) as {items:{Id:string}[]};assert.ok(assigned.items.some(p=>p.Id===pkg.Id));
  const unused=await customers(admin,customerId,'packages','GET',undefined,new URLSearchParams({assigned:'false'})) as {items:{Id:string}[]};assert.equal(unused.items.some(p=>p.Id===pkg.Id),false);
  const st=await one(`SELECT "StatusId" FROM "Contracts" WHERE "Id"=$1`,[contractId]);
  const future=await contracts(admin,undefined,undefined,'POST',{name:'Future public eligibility',tenantId:customerId,startsAt:'2090-01-01T00:00:00Z',endsAt:'2099-12-31T00:00:00Z',statusId:st!.StatusId},q) as {Id:string};
  const active=await contracts(admin,undefined,undefined,'GET',undefined,new URLSearchParams({active:'true',tenantId:customerId})) as {items:{Id:string}[]};assert.equal(active.items.some(c=>c.Id===future.Id),false);
  const expiry=await contracts(admin,undefined,undefined,'GET',undefined,new URLSearchParams({active:'true',activePolicy:'expiry',tenantId:customerId})) as {items:{Id:string}[]};assert.ok(expiry.items.some(c=>c.Id===future.Id));
});
test('monthly counters handle past years, moved groups, multiple settings and deleted history',{skip:!enabled},async()=>{
  const types=await rows(`SELECT "Id" FROM "TicketTypes" LIMIT 2`),sections=await rows(`SELECT "Id" FROM "TicketSections" LIMIT 2`),constraint=await one(`SELECT "Id" FROM "ConstraintTypes" LIMIT 1`);
  const ticket=await createTicket(client,{subject:'Monthly boundaries',description:'Test',ticketTypeId:types[0].Id,ticketSectionId:sections[0].Id,contractId});
  await transaction(async db=>{
    await db.query(`UPDATE "Tickets" SET "CreationTime"='2025-12-31 12:00:00' WHERE "Id"=$1`,[ticket.Id]);
    await insert('ContractSettings',{ContractId:contractId,ConstraintTypeId:constraint!.Id,Max:11},db,admin.userId);
    const history=await insert('TicketHistory',{TicketId:ticket.Id,TicketStatusId:ticket.TicketStatusId,Description:'Historical spend',Type:1,IsInternal:false},db,admin.userId);
    await insert('TicketHoursSpentHistories',{TicketHistoryId:history.Id,ConstraintTypeId:constraint!.Id,Spent:4,CreationTime:new Date('2025-12-31T12:00:00Z')},db,admin.userId);
    assert.equal((await one(`SELECT "Sum" FROM "ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND "Year"=2025 AND "Month"=12`,[contractId,constraint!.Id],db))!.Sum,4);
    await update('TicketHistory',history.Id,{IsDeleted:true},db,admin.userId);
    assert.equal((await one(`SELECT "Sum" FROM "ContractConstraintsByMonths" WHERE "ContractId"=$1 AND "ConstraintTypeId"=$2 AND "Year"=2025 AND "Month"=12`,[contractId,constraint!.Id],db))!.Sum,0);
  });
  await rows(`UPDATE "Tickets" SET "TicketTypeId"=$2,"TicketSectionId"=$3,"CreationTime"='2026-01-01 12:00:00' WHERE "Id"=$1`,[ticket.Id,types[1].Id,sections[1].Id]);
  assert.equal((await one(`SELECT "Count" FROM "ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=2025 AND "Month"=12`,[contractId,types[0].Id]))!.Count,0);
  assert.equal((await one(`SELECT "Count" FROM "ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=2026 AND "Month"=1`,[contractId,types[1].Id]))!.Count,1);
  await rows(`UPDATE "Tickets" SET "IsDeleted"=true WHERE "Id"=$1`,[ticket.Id]);
  assert.equal((await one(`SELECT "Count" FROM "ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=2026 AND "Month"=1`,[contractId,types[1].Id]))!.Count,0);
});
test('serialization retry rolls back failed attempt before executing the command again',{skip:!enabled},async()=>{
  let attempts=0;const name='Serialization test '+randomUUID();
  await transaction(async db=>{await insert('Regions',{Name:name},db,admin.userId);attempts++;if(attempts===1)throw Object.assign(new Error('serialization fixture'),{code:'40001'});});
  assert.equal(attempts,2);assert.equal((await rows(`SELECT "Id" FROM "Regions" WHERE "Name"=$1`,[name])).length,1);
});

test('concurrent contract updates serialize aggregate refresh without losing ticket counts',{skip:!enabled},async()=>{
  const type=await one(`SELECT "Id" FROM "TicketTypes" LIMIT 1`);
  const ids=await Promise.all(Array.from({length:6},(_,i)=>createTicket(admin,{subject:`Concurrent ${i}`,description:'Test',ticketTypeId:type!.Id,contractId})));
  assert.equal(new Set(ids.map(t=>t.Id)).size,6);
  const actual=await one(`SELECT count(*)::integer AS n FROM "Tickets" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND NOT "IsDeleted" AND extract(year FROM "CreationTime")=extract(year FROM now()) AND extract(month FROM "CreationTime")=extract(month FROM now())`,[contractId,type!.Id]);
  const aggregate=await one(`SELECT "Count" FROM "ContractTicketsByTicketTypeByMonths" WHERE "ContractId"=$1 AND "TicketTypeId"=$2 AND "Year"=extract(year FROM now()) AND "Month"=extract(month FROM now())`,[contractId,type!.Id]);
  assert.equal(aggregate!.Count,actual!.n);
});

test('calendar uses only the start year and caches with the legacy relative expiration',{skip:!enabled},async()=>{
  const previousProvider=process.env.WORK_CALENDAR_PROVIDER,previousToken=process.env.WORK_CALENDAR_TOKEN,original=globalThis.fetch;
  process.env.WORK_CALENDAR_PROVIDER='production-calendar';process.env.WORK_CALENDAR_TOKEN='integration-calendar-token';
  const year=new Date().getUTCFullYear()+20,key=`production-calendar:${year}`;
  let calls=0;globalThis.fetch=async()=>{calls++;return new Response(JSON.stringify({days:[
    {date:`01.01.${year}`,working_hours:0},{date:`02.01.${year}`,working_hours:0},
    {date:`03.01.${year}`,working_hours:8},{date:`31.12.${year}`,working_hours:0},
  ]}));};
  try{
    const start=new Date(`${year}-01-01T00:00:00.000Z`),before=Date.now();
    const result=await productionCalendar(`${year}-01-01`,`${year}-01-03`),after=Date.now();
    assert.equal(result.countDays,3);assert.equal(result.countWorkdays,1);assert.deepEqual(result.holidays,[`${year}-01-01`,`${year}-01-02`]);
    const cache=await one<{ExpiresAt:string|Date}>(`SELECT "ExpiresAt" FROM "NextCache" WHERE "Key"=$1`,[key]);assert.ok(cache);
    const expiration=new Date(cache!.ExpiresAt).getTime(),legacyInterval=Date.UTC(year+1,0,1)-start.getTime();
    assert.ok(expiration>=before+legacyInterval);assert.ok(expiration<=after+legacyInterval);
    const crossingYear=await productionCalendar(`${year}-12-31`,`${year+1}-01-02`);
    assert.equal(crossingYear.countDays,3);assert.deepEqual(crossingYear.holidays,[`${year}-12-31`]);assert.equal(calls,1);
    globalThis.fetch=async()=>new Response('100');await assert.rejects(()=>productionCalendar(`${year+1}-01-01`,`${year+1}-01-03`),/Некорректный ответ/);
  }finally{
    globalThis.fetch=original;await rows(`DELETE FROM "NextCache" WHERE "Key"=$1`,[key]);
    if(previousProvider===undefined)delete process.env.WORK_CALENDAR_PROVIDER;else process.env.WORK_CALENDAR_PROVIDER=previousProvider;
    if(previousToken===undefined)delete process.env.WORK_CALENDAR_TOKEN;else process.env.WORK_CALENDAR_TOKEN=previousToken;
  }
});
test('email MFA tokens are single-use and SMTP sends through a real protocol connection',{skip:!enabled},async()=>{
  const delivered:string[]=[];
  const smtp=createTcpServer(socket=>{
    socket.write('220 localhost ESMTP\r\n');let buffer='',data=false,message='';
    socket.on('data',chunk=>{buffer+=chunk.toString();while(buffer.includes('\r\n')){const at=buffer.indexOf('\r\n'),line=buffer.slice(0,at);buffer=buffer.slice(at+2);
      if(data){if(line==='.'){delivered.push(message);message='';data=false;socket.write('250 queued\r\n');}else message+=line+'\n';}
      else if(line.startsWith('EHLO')||line.startsWith('HELO'))socket.write('250-localhost\r\n250 8BITMIME\r\n');
      else if(line==='DATA'){data=true;socket.write('354 End with dot\r\n');}
      else if(line==='QUIT'){socket.end('221 bye\r\n');}else socket.write('250 OK\r\n');
    }});
  });
  await new Promise<void>(resolve=>smtp.listen(0,'127.0.0.1',resolve));
  const previous={...process.env};Object.assign(process.env,{SMTP_HOST:'127.0.0.1',SMTP_PORT:String((smtp.address() as {port:number}).port),SMTP_FROM:'noreply@example.test',SMTP_REQUIRE_TLS:'false',APP_URL:'https://showcase.example.test'});delete process.env.SMTP_USER;
  try{
    const user=await users(admin,undefined,undefined,'POST',{userName:'mfa-user',password:'Mfa-Original-Password!',email:'mfa@example.test',tenantId:customerId},q) as {id:string};
    await login('mfa-user','Mfa-Original-Password!','Тест','mfa-before-enable');
    await rows(`UPDATE "AbpUsers" SET "EmailConfirmed"=true,"TwoFactorEnabled"=true WHERE "Id"=$1`,[user.id]);
    await assert.rejects(()=>login('mfa-user','Mfa-Original-Password!','Тест','mfa-test'),/Код входа отправлен/);
    const otpMail=await one(`SELECT "Payload" FROM "NextJobs" WHERE "Kind"='email.send' AND "Payload"->>'to'='mfa@example.test' ORDER BY "CreatedAt" DESC LIMIT 1`);
    const payload=otpMail!.Payload as {to:string;subject:string;text:string};await sendEmail(payload);assert.equal(delivered.length,1);
    const code=(otpMail!.Payload as {text:string}).text.match(/\b\d{6}\b/)![0];
    await assert.rejects(()=>login('mfa-user','Mfa-Original-Password!','Тест','mfa-test','000000'),/код/);
    await login('mfa-user','Mfa-Original-Password!','Тест','mfa-test',code);
    await assert.rejects(()=>login('mfa-user','Mfa-Original-Password!','Тест','mfa-test',code),/код/);
  }finally{
    for(const key of ['SMTP_HOST','SMTP_PORT','SMTP_FROM','SMTP_REQUIRE_TLS','SMTP_USER','APP_URL']){if(previous[key]===undefined)delete process.env[key];else process.env[key]=previous[key];}
    await new Promise<void>(resolve=>smtp.close(()=>resolve()));
  }
});
test('staff create on behalf of a customer validates organization and preserves the chosen author',{skip:!enabled},async()=>{
  const type=await one(`SELECT "Id" FROM "TicketTypes" LIMIT 1`),status=await one(`SELECT "Id" FROM "TicketStatuses" WHERE "Name"='InProgress'`);
  const ticket=await createTicket(admin,{subject:'Created on behalf',description:'Test',ticketTypeId:type!.Id,contractId,onBehalfOfUserId:client.userId,statusId:status!.Id});
  assert.equal(ticket.CreatorId,client.userId);assert.equal(ticket.TenantId,customerId);assert.equal(ticket.TicketStatusId,status!.Id);
  await assert.rejects(()=>createTicket(client,{subject:'forged',description:'Test',ticketTypeId:type!.Id,contractId,onBehalfOfUserId:admin.userId}),/сотрудникам/);
  await assert.rejects(()=>createTicket(admin,{subject:'invalid',description:'Test',ticketTypeId:type!.Id,contractId:randomUUID()}),/не найден/);
});
test('ticket spend totals use the matching constraint and never reveal internal or foreign history',{skip:!enabled},async()=>{
  const type=await one(`SELECT "Id" FROM "TicketTypes" LIMIT 1`),constraint=await one(`SELECT "Id","Name" FROM "ConstraintTypes" LIMIT 1`);
  const ticket=await createTicket(client,{subject:'Spend summary',description:'Test',ticketTypeId:type!.Id,contractId});
  const visible=await mutateTicket(admin,String(ticket.Id),'reply',{description:'Visible response'}),hidden=await mutateTicket(admin,String(ticket.Id),'reply',{description:'Internal response',internal:true});
  const result=await spentTime(admin,String(ticket.Id),{historyId:visible.Id,constraintTypeId:constraint!.Id,spent:3});assert.equal(result.ConstraintTypeName,constraint!.Name);
  await spentTime(admin,String(ticket.Id),{historyId:hidden.Id,constraintTypeId:constraint!.Id,spent:9});
  assert.equal((await ticketSpent(client,String(ticket.Id)))[0].NowCount,3);assert.equal((await ticketSpent(admin,String(ticket.Id)))[0].NowCount,12);
  await assert.rejects(()=>ticketSpent(other,String(ticket.Id)),/не найдена/);
});

test('worker refreshes organization activity by non-deleted contract finish date and claims atomically',{skip:!enabled},async()=>{
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2100-01-01' WHERE "CompletedAt" IS NULL`);
  const futureTenant=(await customers(admin,undefined,undefined,'POST',{LongName:'Status future tenant',ShortName:'Status future'},q) as {Id:string}).Id;
  const expiredTenant=(await customers(admin,undefined,undefined,'POST',{LongName:'Status expired tenant',ShortName:'Status expired'},q) as {Id:string}).Id;
  const deletedTenant=(await customers(admin,undefined,undefined,'POST',{LongName:'Status deleted tenant',ShortName:'Status deleted'},q) as {Id:string}).Id;
  const completeStatus=await one(`SELECT "Id" FROM "ContractStatuses" WHERE "TenantId"=$1 AND "Code"='complete'`,[futureTenant]);
  const inProgressStatus=await one(`SELECT "Id" FROM "ContractStatuses" WHERE "TenantId"=$1 AND "Code"='in progress'`,[expiredTenant]);
  const deletedStatus=await one(`SELECT "Id" FROM "ContractStatuses" WHERE "TenantId"=$1 AND "Code"='in progress'`,[deletedTenant]);
  assert.ok(completeStatus);assert.ok(inProgressStatus);assert.ok(deletedStatus);
  await contracts(admin,undefined,undefined,'POST',{
    name:'Future-start complete contract',tenantId:futureTenant,statusId:completeStatus!.Id,
    startsAt:'2099-01-01T00:00:00.000Z',endsAt:'2099-12-31T00:00:00.000Z',
  },q) as {Id:string};
  await contracts(admin,undefined,undefined,'POST',{
    name:'Expired in-progress contract',tenantId:expiredTenant,statusId:inProgressStatus!.Id,
    startsAt:'2020-01-01T00:00:00.000Z',endsAt:'2020-12-31T00:00:00.000Z',
  },q);
  const deletedContract=await contracts(admin,undefined,undefined,'POST',{
    name:'Soft-deleted future contract',tenantId:deletedTenant,statusId:deletedStatus!.Id,
    startsAt:'2020-01-01T00:00:00.000Z',endsAt:'2099-12-31T00:00:00.000Z',
  },q) as {Id:string};
  await rows(`UPDATE "Contracts" SET "IsDeleted"=true WHERE "Id"=$1`,[deletedContract.Id]);
  await rows(`UPDATE "TenantProfiles" SET "IsActive"=false WHERE "Id"=$1`,[customerId]);
  await rows(`UPDATE "TenantProfiles" SET "IsActive"=false WHERE "Id"=$1`,[futureTenant]);
  await rows(`UPDATE "TenantProfiles" SET "IsActive"=true WHERE "Id"=$1`,[expiredTenant]);
  await rows(`UPDATE "TenantProfiles" SET "IsActive"=true WHERE "Id"=$1`,[deletedTenant]);
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2100-01-01' WHERE "CompletedAt" IS NULL`);
  const id=await queueJob('customers.refresh-active',{});
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01' WHERE "Id"=$1`,[id]);
  assert.equal(await runJob(),true);
  assert.equal((await one(`SELECT "IsActive" FROM "TenantProfiles" WHERE "Id"=$1`,[customerId]))!.IsActive,true);
  assert.equal((await one(`SELECT "IsActive" FROM "TenantProfiles" WHERE "Id"=$1`,[futureTenant]))!.IsActive,true,
    'legacy activity ignores future contract start and status code');
  assert.equal((await one(`SELECT "IsActive" FROM "TenantProfiles" WHERE "Id"=$1`,[expiredTenant]))!.IsActive,false,
    'an expired contract does not keep the organization active');
  assert.equal((await one(`SELECT "IsActive" FROM "TenantProfiles" WHERE "Id"=$1`,[deletedTenant]))!.IsActive,false,
    'a soft-deleted contract does not keep the organization active');
  const batchProfileIds=Array.from({length:105},()=>randomUUID());
  try{
    await rows(
      `INSERT INTO "TenantProfiles"("Id","ShortName","LongName","IsActive")
       SELECT profile_id,'Batch test','Batch test',true
       FROM unnest($1::uuid[]) AS profile_id`,
      [batchProfileIds],
    );
    await rows(`UPDATE "NextJobs" SET "AvailableAt"='2100-01-01' WHERE "CompletedAt" IS NULL`);
    const batchJobId=await queueJob('customers.refresh-active',{});
    await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01' WHERE "Id"=$1`,[batchJobId]);
    assert.equal(await runJob(),true);
    const inactiveBatchCount=Number((await one(
      `SELECT count(*) AS count FROM "TenantProfiles"
       WHERE "Id"=ANY($1::uuid[]) AND "IsActive"=false`,
      [batchProfileIds],
    ))!.count);
    assert.equal(inactiveBatchCount,batchProfileIds.length,
      'the set-based worker refreshes profiles beyond the legacy first-100 page');
  }finally{
    await rows(`DELETE FROM "TenantProfiles" WHERE "Id"=ANY($1::uuid[])`,[batchProfileIds]);
  }
  const job=await one(`SELECT "CompletedAt","Attempts","LockedUntil" FROM "NextJobs" WHERE "Id"=$1`,[id]);assert.ok(job!.CompletedAt);assert.equal(job!.Attempts,1);assert.equal(job!.LockedUntil,null);
});
test('worker reclaims an expired lease once after a stopped process',{skip:!enabled},async()=>{
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2100-01-01',"LockedUntil"=NULL WHERE "CompletedAt" IS NULL`);
  const jobId=await queueJob('customers.refresh-active',{},`worker-lease-recovery:${randomUUID()}`);
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01',"LockedUntil"=now()+interval '5 minutes' WHERE "Id"=$1`,[jobId]);

  assert.equal(await runJob(),false,'a live lease prevents a second worker from claiming the task');
  let job=await one(`SELECT "CompletedAt","Attempts","LockedUntil" FROM "NextJobs" WHERE "Id"=$1`,[jobId]);
  assert.equal(job!.CompletedAt,null);
  assert.equal(job!.Attempts,0);
  assert.ok(new Date(job!.LockedUntil as string).getTime()>Date.now());

  await rows(`UPDATE "NextJobs" SET "LockedUntil"=now()-interval '1 second' WHERE "Id"=$1`,[jobId]);
  const claims=await Promise.all([runJob(),runJob()]);
  assert.equal(claims.filter(Boolean).length,1,'SKIP LOCKED allows only one worker to reclaim an expired lease');
  job=await one(`SELECT "CompletedAt","Attempts","LockedUntil" FROM "NextJobs" WHERE "Id"=$1`,[jobId]);
  assert.ok(job!.CompletedAt);
  assert.equal(job!.Attempts,1);
  assert.equal(job!.LockedUntil,null);
  assert.equal(await runJob(),false,'a completed task cannot be claimed again');
});
test('tenant create handler logs profile insert failure and acknowledges like the C# handler',{skip:!enabled},async()=>{
  const tenantId=randomUUID();
  const messageId=`tenant.created:retry:${tenantId}`;
  await rows(`CREATE FUNCTION public.test_tenant_event_profile_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW."Id" = '${tenantId}'::uuid THEN
        RAISE EXCEPTION 'injected tenant profile insert failure';
      END IF;
      RETURN NEW;
    END
  $$;
  CREATE TRIGGER test_tenant_event_profile_failure BEFORE INSERT ON "TenantProfiles"
    FOR EACH ROW EXECUTE FUNCTION public.test_tenant_event_profile_failure()`);
  try{
    assert.deepEqual(
      await applyTenantEvent('created',{Entity:{Id:tenantId,Name:'Retry tenant'}},messageId),
      {duplicate:false},
      'the legacy event handler logs the profile failure and returns normally',
    );
    assert.ok(await one(`SELECT 1 FROM "NextInboxMessages" WHERE "MessageId"=$1`,[messageId]));
    assert.equal(await one(`SELECT 1 FROM "TenantProfiles" WHERE "Id"=$1`,[tenantId]),undefined);
  }finally{
    await rows(`DROP TRIGGER test_tenant_event_profile_failure ON "TenantProfiles";
      DROP FUNCTION public.test_tenant_event_profile_failure()`);
  }

  assert.deepEqual(
    await applyTenantEvent('created',{Entity:{Id:tenantId,Name:'Retry tenant'}},messageId),
    {duplicate:true},
    'the legacy handler acknowledges profile failures, so redelivery is treated as a duplicate',
  );
  await rows(`DELETE FROM "NextInboxMessages" WHERE "MessageId"=$1`,[messageId]);
});
test('story image cleanup preserves shared references and retries S3 failures',{skip:!enabled},async()=>{
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2100-01-01' WHERE "CompletedAt" IS NULL`);
  const imageId=randomUUID(),imageUrl=`/api/assets/stories/${imageId}`,objectPath=`/stories/host/${imageId}`;
  const coverStoryId=randomUUID(),slideStoryId=randomUUID(),slideId=randomUUID();
  await rows(`INSERT INTO "Stories"("Id","CoverImageUrl","OrderIndex","GroupName","Name","Status","CreationTime")
              VALUES($1,$2,0,'cleanup','Cover reference',1,now()),($3,NULL,0,'cleanup','Slide reference',1,now())`,[coverStoryId,imageUrl,slideStoryId]);
  await rows(`INSERT INTO "Slides"("Id","StoryId","ImageUrl","OrderIndex","CreationTime") VALUES($1,$2,$3,0,now())`,[slideId,slideStoryId,imageUrl]);
  objects.set(objectPath,Buffer.from('shared story image'));

  await rows(`DELETE FROM "Stories" WHERE "Id"=$1`,[coverStoryId]);
  let jobId=await queueJob('story.delete-image',{id:imageId});
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01' WHERE "Id"=$1`,[jobId]);
  assert.equal(await runJob(),true);
  assert.equal(objects.has(objectPath),true,'slide URL must keep the shared image alive after its cover story is deleted');

  await rows(`DELETE FROM "Stories" WHERE "Id"=$1`,[slideStoryId]);
  jobId=await queueJob('story.delete-image',{id:imageId});
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01' WHERE "Id"=$1`,[jobId]);
  assert.equal(await runJob(),true);
  assert.equal(objects.has(objectPath),false,'the image is deleted after the last story/slide reference is removed');

  const failedImageId=randomUUID(),failedObjectPath=`/stories/host/${failedImageId}`;
  objects.set(failedObjectPath,Buffer.from('retry story image'));
  failedDeletes.add(failedObjectPath);
  const failedJobId=await queueJob('story.delete-image',{id:failedImageId});
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01' WHERE "Id"=$1`,[failedJobId]);
  assert.equal(await runJob(),true);
  let failedJob=await one(`SELECT "CompletedAt","Attempts","LockedUntil","LastError","AvailableAt" FROM "NextJobs" WHERE "Id"=$1`,[failedJobId]);
  assert.equal(failedJob!.CompletedAt,null);
  assert.equal(failedJob!.Attempts,1);
  assert.equal(failedJob!.LockedUntil,null);
  assert.ok(failedJob!.LastError);
  assert.ok(new Date(failedJob!.AvailableAt as string).getTime()>Date.now());
  assert.equal(objects.has(failedObjectPath),true);

  failedDeletes.delete(failedObjectPath);
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01' WHERE "Id"=$1`,[failedJobId]);
  assert.equal(await runJob(),true);
  failedJob=await one(`SELECT "CompletedAt","Attempts","LockedUntil" FROM "NextJobs" WHERE "Id"=$1`,[failedJobId]);
  assert.ok(failedJob!.CompletedAt);
  assert.equal(failedJob!.Attempts,2);
  assert.equal(failedJob!.LockedUntil,null);
  assert.equal(objects.has(failedObjectPath),false);
});
test('customer avatar rollback cleanup retries the queued public-object job',{skip:!enabled},async()=>{
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2100-01-01' WHERE "CompletedAt" IS NULL`);
  const fileId=randomUUID(),key=`/public/tenants/${customerId}/${fileId}`;
  const jobId=await queueJob('file.delete-if-unreferenced',{
    id:fileId,tenantId:customerId,container:'public',
  },`customer-user-avatar-upload-rollback:${fileId}`);
  objects.set(key,Buffer.from('orphaned customer avatar'));
  failedDeletes.add(key);
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01' WHERE "Id"=$1`,[jobId]);
  assert.equal(await runJob(),true);
  let job=await one(`SELECT "CompletedAt","Attempts","LockedUntil","LastError","AvailableAt"
                     FROM "NextJobs" WHERE "Id"=$1`,[jobId]);
  assert.equal(job!.CompletedAt,null);
  assert.equal(job!.Attempts,1);
  assert.equal(job!.LockedUntil,null);
  assert.ok(job!.LastError);
  assert.ok(new Date(job!.AvailableAt as string).getTime()>Date.now());
  assert.equal(objects.has(key),true);

  failedDeletes.delete(key);
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01' WHERE "Id"=$1`,[jobId]);
  assert.equal(await runJob(),true);
  job=await one(`SELECT "CompletedAt","Attempts","LockedUntil" FROM "NextJobs" WHERE "Id"=$1`,[jobId]);
  assert.ok(job!.CompletedAt);
  assert.equal(job!.Attempts,2);
  assert.equal(job!.LockedUntil,null);
  assert.equal(objects.has(key),false);
});
test('worker retries S3 cleanup when completion persistence fails after deletion',{skip:!enabled},async()=>{
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2100-01-01' WHERE "CompletedAt" IS NULL`);
  const fileId=randomUUID(),key=`/public/host/${fileId}`;
  const jobId=await queueJob('file.delete-if-unreferenced',{id:fileId,tenantId:null,container:'public'});
  objects.set(key,Buffer.from('object removed before completion could be persisted'));
  await rows(`CREATE OR REPLACE FUNCTION backend_test_fail_job_completion() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF NEW."Id"='${jobId}'::uuid AND OLD."CompletedAt" IS NULL AND NEW."CompletedAt" IS NOT NULL THEN
        RAISE EXCEPTION 'Injected completion persistence failure';
      END IF;
      RETURN NEW;
    END
  $$`);
  await rows(`CREATE TRIGGER backend_test_fail_job_completion BEFORE UPDATE OF "CompletedAt" ON "NextJobs" FOR EACH ROW EXECUTE FUNCTION backend_test_fail_job_completion()`);
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01' WHERE "Id"=$1`,[jobId]);

  try{
    assert.equal(await runJob(),true);
    assert.equal(objects.has(key),false,'the S3 side effect completed before the database failure');
    const job=await one(`SELECT "CompletedAt","Attempts","LockedUntil","LastError","AvailableAt"
                         FROM "NextJobs" WHERE "Id"=$1`,[jobId]);
    assert.equal(job!.CompletedAt,null);
    assert.equal(job!.Attempts,1);
    assert.equal(job!.LockedUntil,null);
    assert.match(String(job!.LastError),/Injected completion persistence failure/);
    assert.ok(new Date(job!.AvailableAt as string).getTime()>Date.now());
  }finally{
    await rows(`DROP TRIGGER IF EXISTS backend_test_fail_job_completion ON "NextJobs"`);
    await rows(`DROP FUNCTION IF EXISTS backend_test_fail_job_completion()`);
  }

  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2000-01-01' WHERE "Id"=$1`,[jobId]);
  assert.equal(await runJob(),true);
  job=await one(`SELECT "CompletedAt","Attempts","LockedUntil" FROM "NextJobs" WHERE "Id"=$1`,[jobId]);
  assert.ok(job!.CompletedAt);
  assert.equal(job!.Attempts,2);
  assert.equal(job!.LockedUntil,null);
  assert.equal(objects.has(key),false);
});
test('worker reclaims S3 cleanup after a process stops between deletion and completion',{skip:!enabled},async()=>{
  await rows(`UPDATE "NextJobs" SET "AvailableAt"='2100-01-01' WHERE "CompletedAt" IS NULL`);
  const fileId=randomUUID(),key=`/public/host/${fileId}`;
  const jobId=await queueJob('file.delete-if-unreferenced',{id:fileId,tenantId:null,container:'public'});
  objects.set(key,Buffer.from('object deleted before the worker process stopped'));
  await deleteObject('public',null,fileId);
  assert.equal(objects.has(key),false,'the external S3 effect completed before the simulated process stop');
  await rows(`UPDATE "NextJobs" SET "Attempts"=1,"LockedUntil"=now()+interval '5 minutes',"AvailableAt"='2000-01-01' WHERE "Id"=$1`,[jobId]);

  assert.equal(await runJob(),false,'a live lease prevents a second worker from racing the stopped process');
  let job=await one(`SELECT "CompletedAt","Attempts","LockedUntil" FROM "NextJobs" WHERE "Id"=$1`,[jobId]);
  assert.equal(job!.CompletedAt,null);
  assert.equal(job!.Attempts,1);
  assert.ok(new Date(job!.LockedUntil as string).getTime()>Date.now());

  await rows(`UPDATE "NextJobs" SET "LockedUntil"=now()-interval '1 second' WHERE "Id"=$1`,[jobId]);
  assert.equal(await runJob(),true,'an expired lease makes the incomplete job reclaimable');
  job=await one(`SELECT "CompletedAt","Attempts","LockedUntil" FROM "NextJobs" WHERE "Id"=$1`,[jobId]);
  assert.ok(job!.CompletedAt);
  assert.equal(job!.Attempts,2);
  assert.equal(job!.LockedUntil,null);
  assert.equal(objects.has(key),false);
});
test('deleting a customer removes its profiles, soft-deletes tickets/contracts and revokes access together',{skip:!enabled},async()=>{
  const owner=await users(admin,undefined,undefined,'POST',{userName:'removed-client',password:'Removed-Client-Password!',email:'removed@example.test',tenantId:other.tenantId},q) as {id:string};
  const status=await one(`SELECT "Id" FROM "ContractStatuses" WHERE "TenantId"=$1 LIMIT 1`,[other.tenantId]);
  const contract=await contracts(admin,undefined,undefined,'POST',{name:'Удаляемый договор',tenantId:other.tenantId,startsAt:'2026-01-01T00:00:00Z',endsAt:'2099-12-31T00:00:00Z',statusId:status!.Id},q) as {Id:string};
  const type=await one(`SELECT "Id" FROM "TicketTypes" LIMIT 1`);
  const ticket=await createTicket({...other,userId:owner.id},{subject:'Удаляемая заявка',description:'Описание',ticketTypeId:type!.Id,contractId:contract.Id});
  await customers(admin,other.tenantId!,undefined,'DELETE',undefined,q);
  assert.equal((await one(`SELECT "IsDeleted" FROM "Tickets" WHERE "Id"=$1`,[ticket.Id]))!.IsDeleted,true);
  assert.equal((await one(`SELECT "IsDeleted" FROM "Contracts" WHERE "Id"=$1`,[contract.Id]))!.IsDeleted,true);
  assert.equal((await rows(`SELECT "Id" FROM "CustomerUserProfiles" WHERE "TenantId"=$1`,[other.tenantId])).length,0);
  assert.equal((await one(`SELECT "IsActive" FROM "AbpUsers" WHERE "Id"=$1`,[owner.id]))!.IsActive,false);
  await assert.rejects(()=>login('removed-client','Removed-Client-Password!','Другой','test'),/Неверные/);
});
test('tenant event handlers accept both serializer cases and deduplicate broker redelivery',{skip:!enabled},async()=>{
  const failedCreationId=randomUUID(),failedCreationMessageId=randomUUID();
  assert.equal((await applyTenantEvent('created',{Entity:{Id:failedCreationId,Name:'\u0000'}},failedCreationMessageId)).duplicate,false);
  assert.equal(await one(`SELECT "Id" FROM "TenantProfiles" WHERE "Id"=$1`,[failedCreationId]),undefined);
  assert.ok(await one(`SELECT "MessageId" FROM "NextInboxMessages" WHERE "MessageId"=$1`,[failedCreationMessageId]));
  const id=randomUUID(),messageId=randomUUID();
  assert.equal((await applyTenantEvent('created',{entity:{id,name:'Из события'}},messageId)).duplicate,false);
  assert.equal((await applyTenantEvent('created',{Entity:{Id:id,Name:'Не перезаписывать'}},messageId)).duplicate,true);
  assert.equal((await one(`SELECT "ShortName" FROM "TenantProfiles" WHERE "Id"=$1`,[id]))!.ShortName,'Из события');
  const deletedMessageId=randomUUID();
  const ticket=await one(`INSERT INTO "Tickets"("Subject","Description","AttachmentsCount","TicketTypeId","TicketStatusId","TenantId","CreationTime")
    VALUES('FK retry fixture','',0,(SELECT "Id" FROM "TicketTypes" LIMIT 1),(SELECT "Id" FROM "TicketStatuses" LIMIT 1),$1,now()) RETURNING "Id"`,[id]);
  assert.ok(ticket);
  await assert.rejects(()=>applyTenantEvent('deleted',{Entity:{Id:id}},deletedMessageId),error=>(error as {code?:string}).code==='23503');
  assert.ok(await one(`SELECT "Id" FROM "TenantProfiles" WHERE "Id"=$1`,[id]));
  assert.equal(await one(`SELECT "MessageId" FROM "NextInboxMessages" WHERE "MessageId"=$1`,[deletedMessageId]),undefined);
  await rows(`DELETE FROM "Tickets" WHERE "Id"=$1`,[ticket.Id]);
  assert.equal((await applyTenantEvent('deleted',{Entity:{Id:id}},deletedMessageId)).duplicate,false);
  assert.equal(await one(`SELECT "Id" FROM "TenantProfiles" WHERE "Id"=$1`,[id]),undefined);
  assert.equal((await applyTenantEvent('deleted',{Entity:{Id:id}},deletedMessageId)).duplicate,true);
});


test('NEW customer editor commits company and contact together, preserves passwords and rolls back failures',{skip:!enabled},async()=>{
  const input={company:{LongName:'Editor integration company',ShortName:'Editor test'},meta:{organizationType:'education',networkEdition:'Network edition',subordinateIds:[],bitrixUrl:''},contact:{fullName:'Editor Contact Person',email:'editor@example.test',userName:'editor-contact',password:'Editor-Password!'},responsibleManagerId:null};
  const created=await customerEditor(admin,undefined,'POST',input) as {id:string};
  const saved=await customerEditor(admin,created.id,'GET',undefined) as {company:Record<string,unknown>;meta:Record<string,unknown>;contact:Record<string,unknown>};
  assert.equal(saved.company.ShortName,'Editor test');assert.equal(saved.meta.organizationType,'education');assert.equal(saved.contact.password,'');assert.equal(saved.contact.userName,'editor-contact');
  const user=await one(`SELECT "PasswordHash" FROM "AbpUsers" WHERE "TenantId"=$1 AND "UserName"='editor-contact'`,[created.id]);
  await customerEditor(admin,created.id,'PATCH',{company:{...saved.company,ShortName:'Edited'},meta:saved.meta,responsibleManagerId:null,contact:{...saved.contact,jobPost:'Director',password:''}});
  const edited=await customerEditor(admin,created.id,'GET',undefined) as {company:Record<string,unknown>;meta:Record<string,unknown>;contact:Record<string,unknown>};
  assert.equal(edited.company.ShortName,'Edited');assert.equal(edited.contact.jobPost,'Director');assert.equal((await one(`SELECT "PasswordHash" FROM "AbpUsers" WHERE "TenantId"=$1 AND "UserName"='editor-contact'`,[created.id]))!.PasswordHash,user!.PasswordHash);
  await assert.rejects(()=>customerEditor(client,created.id,'GET',undefined));
  const count=await one(`SELECT count(*) AS n FROM "TenantProfiles"`);
  await assert.rejects(()=>customerEditor(admin,undefined,'POST',{...input,contact:{...input.contact,password:'short'}}),/8/);
  assert.equal((await one(`SELECT count(*) AS n FROM "TenantProfiles"`))!.n,count!.n);
});

test('read receipts preserve first read and do not expose internal notes to clients',{skip:!enabled},async()=>{
  await mutateTicket(client,ticketId,'read',{});
  const first=await one(`SELECT "ReadByClientDate" FROM "Tickets" WHERE "Id"=$1`,[ticketId]);
  await mutateTicket(client,ticketId,'read',{});
  assert.equal(String((await one(`SELECT "ReadByClientDate" FROM "Tickets" WHERE "Id"=$1`,[ticketId]))!.ReadByClientDate),String(first!.ReadByClientDate));
  assert.equal((await rows(`SELECT "Id" FROM "TicketHistory" WHERE "TicketId"=$1 AND NOT "IsDeleted" AND NOT "IsInternal" AND "Type"<>5 AND "ReadByClientDate" IS NULL`,[ticketId])).length,0);
});
