import 'server-only';
import { z } from 'zod';
import { one, insert, rows, transaction } from '../db';
const envelope=z.object({Entity:z.object({Id:z.string().uuid(),Name:z.string().max(1000).optional()})});
export async function applyTenantEvent(kind:'created'|'deleted',body:unknown,messageId:string) {
  const raw=body as {Entity?:{Id?:string;Name?:string};entity?:{id?:string;name?:string}};
  const data=envelope.parse(raw?.Entity?raw:{Entity:{Id:raw?.entity?.id,Name:raw?.entity?.name}});
  return transaction(async db=>{
    const accepted=await one(`INSERT INTO "NextInboxMessages"("MessageId") VALUES($1) ON CONFLICT DO NOTHING RETURNING "MessageId"`,[messageId],db);
    if(!accepted)return {duplicate:true};
    const id=data.Entity.Id,existing=await one(`SELECT "Id" FROM "TenantProfiles" WHERE "Id"=$1`,[id],db);
    if(kind==='created') {
      if(!existing) {
        await db.query('SAVEPOINT tenant_profile_insert');
        try {
          await insert('TenantProfiles',{Id:id,ShortName:data.Entity.Name??'',LongName:'',Address:'',IsActive:false},db);
          await db.query('RELEASE SAVEPOINT tenant_profile_insert');
        } catch(error) {
          await db.query('ROLLBACK TO SAVEPOINT tenant_profile_insert');
          await db.query('RELEASE SAVEPOINT tenant_profile_insert');
          console.error('Tenant profile creation failed',{tenantId:id,errorName:(error as Error).name});
        }
      }
    }else if(existing)await rows(`DELETE FROM "TenantProfiles" WHERE "Id"=$1`,[id],db);
    return {duplicate:false};
  });
}
