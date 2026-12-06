export function contractActionPermissions(permissions: readonly string[]) {
  const has = (permission: string) => permissions.includes(permission);
  return {
    canEdit: has("Contract") && has("Contract.Edit"),
    canCreatePackage: has("Contract.Create"),
    canDelete: has("Contract.Delete"),
    canEditTags: has("Contract") && has("Contract.Edit"),
    canDeleteTags: has("Contract"),
  };
}
