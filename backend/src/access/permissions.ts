import legacy from './legacy-permissions.json';

export type PermissionDefinition = { name: string; side: string; source: string };
// ABP Identity 8.0.4 built-in permissions used by the administrative endpoints.
const identity: PermissionDefinition[] = [
  'AbpIdentity.Users',
  'AbpIdentity.Users.Create',
  'AbpIdentity.Users.Update',
  'AbpIdentity.Users.ManagePermissions',
  'AbpIdentity.Users.Delete',
  'AbpIdentity.Roles',
  'AbpIdentity.Roles.Create',
  'AbpIdentity.Roles.Update',
  'AbpIdentity.Roles.ManagePermissions',
  'AbpIdentity.Roles.Delete',
].map((name) => ({
  name,
  side: 'both',
  source: 'ABP Identity 8.0.4 / IdentityPermissions.cs',
}));
const tenantManagement: PermissionDefinition[] = [
  'AbpTenantManagement.Tenants',
  'AbpTenantManagement.Tenants.Create',
  'AbpTenantManagement.Tenants.Update',
  'AbpTenantManagement.Tenants.Delete',
  'AbpTenantManagement.Tenants.ManageConnectionStrings',
].map((name) => ({
  name,
  side: 'host',
  source: 'ABP Tenant Management 8.0.4 / TenantManagementPermissions.cs',
}));
export const permissionDefinitions: PermissionDefinition[] = [
  ...legacy.permissions,
  ...identity,
  ...tenantManagement,
];
export const permissionMap = new Map(permissionDefinitions.map((p) => [p.name, p]));
export const clientPermissions = legacy.clientPermissions;

export function allowedOnSide(name: string, tenantId: string | null): boolean {
  const definition = permissionMap.get(name);
  return (
    !!definition &&
    (definition.side === 'both' || definition.side === (tenantId ? 'tenant' : 'host'))
  );
}
