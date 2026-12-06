export const CUSTOMER_USER_PHONE_NUMBERS_PROPERTY = 'PhoneNumbers';

export type CustomerUserExtraProperties = Record<string, unknown>;

export function parseCustomerUserExtraProperties(
  value: string | null | undefined,
): CustomerUserExtraProperties | null {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as CustomerUserExtraProperties)
      : null;
  } catch {
    return null;
  }
}

export function normalizeCustomerUserPhoneNumbers(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((entry): entry is string => typeof entry === 'string')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function customerUserPhoneNumbers(
  extraProperties: CustomerUserExtraProperties,
  primaryPhoneNumber: string | null | undefined,
): string[] {
  const saved = normalizeCustomerUserPhoneNumbers(
    extraProperties[CUSTOMER_USER_PHONE_NUMBERS_PROPERTY],
  );
  if (saved.length) return saved;
  return normalizeCustomerUserPhoneNumbers([primaryPhoneNumber]);
}

export function withCustomerUserPhoneNumbers(
  extraProperties: CustomerUserExtraProperties,
  phoneNumbers: string[],
): CustomerUserExtraProperties {
  const updated = { ...extraProperties };
  if (phoneNumbers.length > 1) {
    updated[CUSTOMER_USER_PHONE_NUMBERS_PROPERTY] = phoneNumbers;
  } else {
    delete updated[CUSTOMER_USER_PHONE_NUMBERS_PROPERTY];
  }
  return updated;
}

export function serializeCustomerUserExtraProperties(
  properties: CustomerUserExtraProperties,
): string {
  return Object.keys(properties).length ? JSON.stringify(properties) : '';
}
