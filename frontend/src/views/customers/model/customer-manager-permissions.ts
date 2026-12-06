export function canOpenAddCustomerManager(
  permissions: readonly string[],
) {
  return (
    permissions.includes('ManagerManagement.Create') &&
    permissions.includes('EmployeeManagement.Get')
  );
}
