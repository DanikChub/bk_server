export interface LegacyCustomerProfileResponse {
  Id: string;
  IdentityUserId: string;
  FirstName: string | null;
  LastName: string | null;
  MiddleName: string | null;
  Street: string | null;
  City: string | null;
  Country: string | null;
  UserAvatarFileId: string | null;
  TenantId: string | null;
  ConcurrencyStamp: string;
  CreationTime: Date;
  CreatorId: string | null;
  LastModificationTime: Date | null;
  LastModifierId: string | null;
  DateOfBirthDay: Date | null;
  JobPost: string | null;
  Note: string | null;
  Email: string | null;
}
