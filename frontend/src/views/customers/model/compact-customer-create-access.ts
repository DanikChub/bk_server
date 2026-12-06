export const compactCustomerCreatePermissions = [
  "CustomerManagement.Create",
  "EmployeeManagement.Create",
] as const;

export function canOpenCompactCustomerCreate(
  permissions: readonly string[] | null | undefined,
): boolean {
  return compactCustomerCreatePermissions.every((permission) =>
    permissions?.includes(permission),
  );
}
