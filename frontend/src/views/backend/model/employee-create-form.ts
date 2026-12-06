export function splitLegacyEmployeeFio(value: string) {
  const parts = value.split(' ');
  if (parts.length === 1) return { lastName: parts[0] };
  if (parts.length === 2) return { lastName: parts[0], firstName: parts[1] };
  if (parts.length === 3) {
    return { lastName: parts[0], firstName: parts[1], middleName: parts[2] };
  }
  return {};
}

export function defaultEmployeeRoleNames(roles: { name: string }[]) {
  const name = roles.find((role) => /^(admin|администратор)$/i.test(role.name))?.name;
  return name ? [name] : [];
}

export function canSubmitEmployeeCreate(
  canCreate: boolean,
  roles: { name: string }[] | null | undefined,
  busy: boolean,
) {
  return canCreate && roles != null && !busy;
}

export function toggleEmployeeRole(roleNames: string[], roleName: string) {
  return roleNames.includes(roleName)
    ? roleNames.filter((name) => name !== roleName)
    : [...roleNames, roleName];
}
