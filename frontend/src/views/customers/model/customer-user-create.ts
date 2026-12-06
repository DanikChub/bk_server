export interface CustomerUserCreateInput {
  login: string;
  password: string;
  email: string;
  firstName: string;
  lastName: string;
  middleName: string;
  phoneNumber: string;
  phoneNumbers?: string[];
  jobPost: string;
  dateOfBirthDay: string;
}

export function customerUserCreatePayload(input: CustomerUserCreateInput) {
  const phoneNumbers = input.phoneNumbers ?? (input.phoneNumber ? [input.phoneNumber] : []);
  return {
    login: input.login,
    password: input.password,
    email: input.email,
    firstName: input.firstName,
    lastName: input.lastName,
    middleName: input.middleName,
    phoneNumber: phoneNumbers[0] || null,
    phoneNumbers,
    jobPost: input.jobPost,
    dateOfBirthDay: input.dateOfBirthDay || null,
  };
}
