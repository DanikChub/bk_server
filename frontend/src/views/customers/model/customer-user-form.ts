export function splitLegacyCustomerName(value: string) {
  const parts = value.split(' ');
  if (parts.length === 2) {
    return { lastName: parts[0]!, firstName: parts[1]!, middleName: '' };
  }
  if (parts.length === 1) {
    return { lastName: parts[0]!, firstName: '', middleName: '' };
  }
  return {
    lastName: parts[0]!,
    firstName: parts[1]!,
    middleName: parts.slice(2).join(' '),
  };
}
