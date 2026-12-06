import 'server-only';
import { z } from 'zod';
import { randomUUID } from 'node:crypto';
import { one, rows, insert, transaction, update } from '../db';
import { isHostAdmin, requirePermission, type Session } from '../auth/session';
import { assert } from '../errors';

export async function userPermissions(s:Session,id:string,method:string,body:unknown) {
  requirePermission(s,'AbpIdentity.Users.ManagePermissions');
  z.string().uuid().parse(id);
  assert(method==='GET'||method==='PUT',405,'Метод не поддерживается');

  if(method==='GET') {
    const user=await one(`SELECT "Id","TenantId" FROM "AbpUsers" WHERE "Id"=$1 AND NOT "IsDeleted"`,[id]);
    assert(user,404,'Пользователь не найден');
    assert(user.TenantId===s.tenantId||isHostAdmin(s),404,'Пользователь не найден');
    return {
      permissions:await rows(
        `SELECT "Name" FROM "AbpPermissionGrants"
         WHERE "ProviderName"='U' AND "ProviderKey"=$1
           AND "TenantId" IS NOT DISTINCT FROM $2::uuid
         ORDER BY "Name"`,
        [id,user.TenantId],
      ),
    };
  }

  const data=z.object({
    permissions:z.array(z.string().min(1).max(128)).max(500),
  }).strict().parse(body);

  return transaction(async db=>{
    const user=await one(
      `SELECT "Id","TenantId" FROM "AbpUsers"
       WHERE "Id"=$1 AND NOT "IsDeleted" FOR UPDATE`,
      [id],
      db,
    );
    assert(user,404,'Пользователь не найден');
    assert(user.TenantId===s.tenantId||isHostAdmin(s),404,'Пользователь не найден');
    await db.query(
      `DELETE FROM "AbpPermissionGrants"
       WHERE "ProviderName"='U' AND "ProviderKey"=$1
         AND "TenantId" IS NOT DISTINCT FROM $2::uuid`,
      [id,user.TenantId],
    );
    for(const name of new Set(data.permissions)) {
      await insert(
        'AbpPermissionGrants',
        {
          Id:randomUUID(),
          TenantId:user.TenantId,
          Name:name,
          ProviderName:'U',
          ProviderKey:id,
        },
        db,
        s.userId,
      );
    }
    return {ok:true};
  });
}

export async function roles(s:Session,id:string|undefined,action:string|undefined,method:string,body:unknown,query:URLSearchParams) {
  const requestedTenant=query.get('tenantId');
  if(requestedTenant)z.string().uuid().parse(requestedTenant);
  const tenantId=requestedTenant||s.tenantId;
  assert(tenantId===s.tenantId||isHostAdmin(s),403,'Нет доступа к ролям этой организации');

  if(method==='GET') {
    requirePermission(s,'AbpIdentity.Roles');
    if(!id)return rows(`SELECT * FROM "AbpRoles" WHERE "TenantId" IS NOT DISTINCT FROM $1::uuid ORDER BY "Name"`,[tenantId]);
    z.string().uuid().parse(id);const role=await one(`SELECT * FROM "AbpRoles" WHERE "Id"=$1 AND "TenantId" IS NOT DISTINCT FROM $2::uuid`,[id,tenantId]);assert(role,404,'Роль не найдена');
    return {...role,permissions:await rows(`SELECT "Name" FROM "AbpPermissionGrants" WHERE "ProviderName"='R' AND "ProviderKey"=$1 AND "TenantId" IS NOT DISTINCT FROM $2::uuid ORDER BY "Name"`,[role.Name,role.TenantId])};
  }
  return transaction(async db=>{
    if(!id) {
      requirePermission(s,'AbpIdentity.Roles.Create');
      const data=z.object({name:z.string().trim().min(1).max(256),tenantId:z.string().uuid().nullable().optional()}).strict().parse(body);
      const targetTenant=data.tenantId===undefined?s.tenantId:data.tenantId;
      assert(targetTenant===s.tenantId||isHostAdmin(s),403,'Нет доступа к ролям этой организации');
      await db.query(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,[`role:${targetTenant??'host'}:${data.name.toUpperCase()}`]);
      assert(!await one(`SELECT "Id" FROM "AbpRoles" WHERE "NormalizedName"=$1 AND "TenantId" IS NOT DISTINCT FROM $2::uuid`,[data.name.toUpperCase(),targetTenant],db),409,'Роль уже существует');
      return insert('AbpRoles',{Name:data.name,NormalizedName:data.name.toUpperCase(),TenantId:targetTenant,EntityVersion:0,IsDefault:false,IsPublic:true,IsStatic:false},db,s.userId);
    }
    z.string().uuid().parse(id);const role=await one(`SELECT * FROM "AbpRoles" WHERE "Id"=$1 AND "TenantId" IS NOT DISTINCT FROM $2::uuid FOR UPDATE`,[id,tenantId],db);assert(role,404,'Роль не найдена');
    if(action==='permissions') {
      requirePermission(s,'AbpIdentity.Roles.ManagePermissions');
      assert(role.Name!=='admin',409,'Права системного администратора не редактируются');
      const data=z.object({permissions:z.array(z.string().min(1).max(128)).max(500)}).strict().parse(body);
      await db.query(`DELETE FROM "AbpPermissionGrants" WHERE "ProviderName"='R' AND "ProviderKey"=$1 AND "TenantId" IS NOT DISTINCT FROM $2::uuid`,[role.Name,role.TenantId]);
      for(const name of new Set(data.permissions))await insert('AbpPermissionGrants',{Id:randomUUID(),TenantId:role.TenantId,Name:name,ProviderName:'R',ProviderKey:role.Name},db);
      return {ok:true};
    }
    assert(!role.IsStatic,409,'Системную роль нельзя изменить');
    if(method==='DELETE') {
      requirePermission(s,'AbpIdentity.Roles.Delete');
      await db.query(`DELETE FROM "AbpUserRoles" WHERE "RoleId"=$1`,[id]);
      await db.query(`DELETE FROM "AbpPermissionGrants" WHERE "ProviderName"='R' AND "ProviderKey"=$1 AND "TenantId" IS NOT DISTINCT FROM $2::uuid`,[role.Name,role.TenantId]);
      await db.query(`DELETE FROM "AbpRoles" WHERE "Id"=$1`,[id]);return {ok:true};
    }
    requirePermission(s,'AbpIdentity.Roles.Update');
    const {name}=z.object({name:z.string().trim().min(1).max(256)}).strict().parse(body);
    await db.query(`SELECT pg_advisory_xact_lock(hashtextextended($1,0))`,[`role:${role.TenantId??'host'}:${name.toUpperCase()}`]);
    assert(!await one(`SELECT "Id" FROM "AbpRoles" WHERE "NormalizedName"=$1 AND "TenantId" IS NOT DISTINCT FROM $2::uuid AND "Id"<>$3`,[name.toUpperCase(),role.TenantId,id],db),409,'Роль уже существует');
    await db.query(`UPDATE "AbpPermissionGrants" SET "ProviderKey"=$1 WHERE "ProviderName"='R' AND "ProviderKey"=$2 AND "TenantId" IS NOT DISTINCT FROM $3::uuid`,[name,role.Name,role.TenantId]);
    return update('AbpRoles',id,{Name:name,NormalizedName:name.toUpperCase()},db,s.userId);
  });
}
