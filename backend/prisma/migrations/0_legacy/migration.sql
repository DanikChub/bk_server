-- Initial Prisma baseline. Generated from the verified legacy SQL sources.
-- Includes all original functions/triggers and the new auth infrastructure.
-- Already initialized databases mark this migration as applied after catalog validation.
BEGIN;
SET LOCAL search_path = public;
-- Final PostgreSQL structure after the original migration operations.
-- Includes migration-only defaults, FK actions, sequences and raw unique constraints.
-- See README for the two undefined-trigger transitions in the historical migration chain.

--
-- Name: AbpAuditLogActions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpAuditLogActions" (
    "Id" uuid NOT NULL,
    "TenantId" uuid,
    "AuditLogId" uuid NOT NULL,
    "ServiceName" character varying(256),
    "MethodName" character varying(128),
    "Parameters" character varying(2000),
    "ExecutionTime" timestamp without time zone NOT NULL,
    "ExecutionDuration" integer NOT NULL,
    "ExtraProperties" text
);



--
-- Name: AbpAuditLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpAuditLogs" (
    "Id" uuid NOT NULL,
    "ApplicationName" character varying(96),
    "UserId" uuid,
    "UserName" character varying(256),
    "TenantId" uuid,
    "TenantName" character varying(64),
    "ImpersonatorUserId" uuid,
    "ImpersonatorTenantId" uuid,
    "ExecutionTime" timestamp without time zone NOT NULL,
    "ExecutionDuration" integer NOT NULL,
    "ClientIpAddress" character varying(64),
    "ClientName" character varying(128),
    "ClientId" character varying(64),
    "CorrelationId" character varying(64),
    "BrowserInfo" character varying(512),
    "HttpMethod" character varying(16),
    "Url" character varying(256),
    "Exceptions" text,
    "Comments" character varying(256),
    "HttpStatusCode" integer,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "ImpersonatorTenantName" character varying(64),
    "ImpersonatorUserName" character varying(256)
);



--
-- Name: AbpBackgroundJobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpBackgroundJobs" (
    "Id" uuid NOT NULL,
    "JobName" character varying(128) NOT NULL,
    "JobArgs" character varying(1048576) NOT NULL,
    "TryCount" smallint DEFAULT 0 NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "NextTryTime" timestamp without time zone NOT NULL,
    "LastTryTime" timestamp without time zone,
    "IsAbandoned" boolean DEFAULT false NOT NULL,
    "Priority" smallint DEFAULT 15 NOT NULL,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL
);



--
-- Name: AbpClaimTypes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpClaimTypes" (
    "Id" uuid NOT NULL,
    "Name" character varying(256) NOT NULL,
    "Required" boolean NOT NULL,
    "IsStatic" boolean NOT NULL,
    "Regex" character varying(512),
    "RegexDescription" character varying(128),
    "Description" character varying(256),
    "ValueType" integer NOT NULL,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL
);



--
-- Name: AbpEntityChanges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpEntityChanges" (
    "Id" uuid NOT NULL,
    "AuditLogId" uuid NOT NULL,
    "TenantId" uuid,
    "ChangeTime" timestamp without time zone NOT NULL,
    "ChangeType" smallint NOT NULL,
    "EntityTenantId" uuid,
    "EntityId" character varying(128),
    "EntityTypeFullName" character varying(128) NOT NULL,
    "ExtraProperties" text
);



--
-- Name: AbpEntityPropertyChanges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpEntityPropertyChanges" (
    "Id" uuid NOT NULL,
    "TenantId" uuid,
    "EntityChangeId" uuid NOT NULL,
    "NewValue" character varying(512),
    "OriginalValue" character varying(512),
    "PropertyName" character varying(128) NOT NULL,
    "PropertyTypeFullName" character varying(64) NOT NULL
);



--
-- Name: AbpFeatureGroups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpFeatureGroups" (
    "Id" uuid NOT NULL,
    "Name" character varying(128) NOT NULL,
    "DisplayName" character varying(256) NOT NULL,
    "ExtraProperties" text
);



--
-- Name: AbpFeatureValues; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpFeatureValues" (
    "Id" uuid NOT NULL,
    "Name" character varying(128) NOT NULL,
    "Value" character varying(128) NOT NULL,
    "ProviderName" character varying(64),
    "ProviderKey" character varying(64)
);



--
-- Name: AbpFeatures; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpFeatures" (
    "Id" uuid NOT NULL,
    "GroupName" character varying(128) NOT NULL,
    "Name" character varying(128) NOT NULL,
    "ParentName" character varying(128),
    "DisplayName" character varying(256) NOT NULL,
    "Description" character varying(256),
    "DefaultValue" character varying(256),
    "IsVisibleToClients" boolean NOT NULL,
    "IsAvailableToHost" boolean NOT NULL,
    "AllowedProviders" character varying(256),
    "ValueType" character varying(2048),
    "ExtraProperties" text
);



--
-- Name: AbpLinkUsers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpLinkUsers" (
    "Id" uuid NOT NULL,
    "SourceUserId" uuid NOT NULL,
    "SourceTenantId" uuid,
    "TargetUserId" uuid NOT NULL,
    "TargetTenantId" uuid
);



--
-- Name: AbpOrganizationUnitRoles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpOrganizationUnitRoles" (
    "RoleId" uuid NOT NULL,
    "OrganizationUnitId" uuid NOT NULL,
    "TenantId" uuid,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid
);



--
-- Name: AbpOrganizationUnits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpOrganizationUnits" (
    "Id" uuid NOT NULL,
    "TenantId" uuid,
    "ParentId" uuid,
    "Code" character varying(95) NOT NULL,
    "DisplayName" character varying(128) NOT NULL,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone,
    "EntityVersion" integer DEFAULT 0 NOT NULL
);



--
-- Name: AbpPermissionGrants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpPermissionGrants" (
    "Id" uuid NOT NULL,
    "TenantId" uuid,
    "Name" character varying(128) NOT NULL,
    "ProviderName" character varying(64) NOT NULL,
    "ProviderKey" character varying(64) NOT NULL
);



--
-- Name: AbpPermissionGroups; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpPermissionGroups" (
    "Id" uuid NOT NULL,
    "Name" character varying(128) NOT NULL,
    "DisplayName" character varying(256) NOT NULL,
    "ExtraProperties" text
);



--
-- Name: AbpPermissions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpPermissions" (
    "Id" uuid NOT NULL,
    "GroupName" character varying(128) NOT NULL,
    "Name" character varying(128) NOT NULL,
    "ParentName" character varying(128),
    "DisplayName" character varying(256) NOT NULL,
    "IsEnabled" boolean NOT NULL,
    "MultiTenancySide" smallint NOT NULL,
    "Providers" character varying(128),
    "StateCheckers" character varying(256),
    "ExtraProperties" text
);



--
-- Name: AbpRoleClaims; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpRoleClaims" (
    "Id" uuid NOT NULL,
    "RoleId" uuid NOT NULL,
    "TenantId" uuid,
    "ClaimType" character varying(256) NOT NULL,
    "ClaimValue" character varying(1024)
);



--
-- Name: AbpRoles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpRoles" (
    "Id" uuid NOT NULL,
    "TenantId" uuid,
    "Name" character varying(256) NOT NULL,
    "NormalizedName" character varying(256) NOT NULL,
    "IsDefault" boolean NOT NULL,
    "IsStatic" boolean NOT NULL,
    "IsPublic" boolean NOT NULL,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "EntityVersion" integer DEFAULT 0 NOT NULL
);



--
-- Name: AbpSecurityLogs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpSecurityLogs" (
    "Id" uuid NOT NULL,
    "TenantId" uuid,
    "ApplicationName" character varying(96),
    "Identity" character varying(96),
    "Action" character varying(96),
    "UserId" uuid,
    "UserName" character varying(256),
    "TenantName" character varying(64),
    "ClientId" character varying(64),
    "CorrelationId" character varying(64),
    "ClientIpAddress" character varying(64),
    "BrowserInfo" character varying(512),
    "CreationTime" timestamp without time zone NOT NULL,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL
);



--
-- Name: AbpSettingDefinitions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpSettingDefinitions" (
    "Id" uuid NOT NULL,
    "Name" character varying(128) NOT NULL,
    "DisplayName" character varying(256) NOT NULL,
    "Description" character varying(512),
    "DefaultValue" character varying(2048),
    "IsVisibleToClients" boolean NOT NULL,
    "Providers" character varying(1024),
    "IsInherited" boolean NOT NULL,
    "IsEncrypted" boolean NOT NULL,
    "ExtraProperties" text
);



--
-- Name: AbpSettings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpSettings" (
    "Id" uuid NOT NULL,
    "Name" character varying(128) NOT NULL,
    "Value" character varying(2048) NOT NULL,
    "ProviderName" character varying(64),
    "ProviderKey" character varying(64)
);



--
-- Name: AbpTenantConnectionStrings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpTenantConnectionStrings" (
    "TenantId" uuid NOT NULL,
    "Name" character varying(64) NOT NULL,
    "Value" character varying(1024) NOT NULL
);



--
-- Name: AbpTenants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpTenants" (
    "Id" uuid NOT NULL,
    "Name" character varying(64) NOT NULL,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone,
    "EntityVersion" integer DEFAULT 0 NOT NULL
);



--
-- Name: AbpUserClaims; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpUserClaims" (
    "Id" uuid NOT NULL,
    "UserId" uuid NOT NULL,
    "TenantId" uuid,
    "ClaimType" character varying(256) NOT NULL,
    "ClaimValue" character varying(1024)
);



--
-- Name: AbpUserDelegations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpUserDelegations" (
    "Id" uuid NOT NULL,
    "TenantId" uuid,
    "SourceUserId" uuid NOT NULL,
    "TargetUserId" uuid NOT NULL,
    "StartTime" timestamp without time zone NOT NULL,
    "EndTime" timestamp without time zone NOT NULL
);



--
-- Name: AbpUserLogins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpUserLogins" (
    "UserId" uuid NOT NULL,
    "LoginProvider" character varying(64) NOT NULL,
    "TenantId" uuid,
    "ProviderKey" character varying(196) NOT NULL,
    "ProviderDisplayName" character varying(128)
);



--
-- Name: AbpUserOrganizationUnits; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpUserOrganizationUnits" (
    "UserId" uuid NOT NULL,
    "OrganizationUnitId" uuid NOT NULL,
    "TenantId" uuid,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid
);



--
-- Name: AbpUserRoles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpUserRoles" (
    "UserId" uuid NOT NULL,
    "RoleId" uuid NOT NULL,
    "TenantId" uuid
);



--
-- Name: AbpUserTokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpUserTokens" (
    "UserId" uuid NOT NULL,
    "LoginProvider" character varying(64) NOT NULL,
    "Name" character varying(128) NOT NULL,
    "TenantId" uuid,
    "Value" text
);



--
-- Name: AbpUsers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AbpUsers" (
    "Id" uuid NOT NULL,
    "TenantId" uuid,
    "UserName" character varying(256) NOT NULL,
    "NormalizedUserName" character varying(256) NOT NULL,
    "Name" character varying(64),
    "Surname" character varying(64),
    "Email" character varying(256) NOT NULL,
    "NormalizedEmail" character varying(256) NOT NULL,
    "EmailConfirmed" boolean DEFAULT false NOT NULL,
    "PasswordHash" character varying(256),
    "SecurityStamp" character varying(256) NOT NULL,
    "IsExternal" boolean DEFAULT false NOT NULL,
    "PhoneNumber" character varying(16),
    "PhoneNumberConfirmed" boolean DEFAULT false NOT NULL,
    "TwoFactorEnabled" boolean DEFAULT false NOT NULL,
    "LockoutEnd" timestamp with time zone,
    "LockoutEnabled" boolean DEFAULT false NOT NULL,
    "AccessFailedCount" integer DEFAULT 0 NOT NULL,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone,
    "IsActive" boolean DEFAULT false NOT NULL,
    "EntityVersion" integer DEFAULT 0 NOT NULL,
    "LastPasswordChangeTime" timestamp with time zone,
    "ShouldChangePasswordOnNextLogin" boolean DEFAULT false NOT NULL
);



--
-- Name: AnswerTemplates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."AnswerTemplates" (
    "Id" uuid NOT NULL,
    "Title" text,
    "Description" text
);



--
-- Name: ConstraintTypes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ConstraintTypes" (
    "Id" uuid NOT NULL,
    "Name" text
);



--
-- Name: ContractConstraintsByMonths; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContractConstraintsByMonths" (
    "ContractId" uuid NOT NULL,
    "ConstraintTypeId" uuid NOT NULL,
    "Year" integer NOT NULL,
    "Month" integer NOT NULL,
    "MaxCount" integer NOT NULL,
    "Sum" integer NOT NULL,
    "Id" bigint NOT NULL
);



--
-- Name: ContractConstraintsByMonths_Id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."ContractConstraintsByMonths" ALTER COLUMN "Id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public."ContractConstraintsByMonths_Id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



--
-- Name: ContractServicePackages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContractServicePackages" (
    "ContractId" uuid NOT NULL,
    "ServicePackageId" uuid NOT NULL,
    "ContractStartDate" timestamp without time zone NOT NULL,
    "ContractFinishDate" timestamp without time zone NOT NULL
);



--
-- Name: ContractSettings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContractSettings" (
    "Id" uuid NOT NULL,
    "Max" integer NOT NULL,
    "ConstraintTypeId" uuid NOT NULL,
    "ContractId" uuid NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid
);



--
-- Name: ContractStatuses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContractStatuses" (
    "Id" uuid NOT NULL,
    "TenantId" uuid,
    "Title" text,
    "Code" character varying(256)
);



--
-- Name: ContractTags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContractTags" (
    "ContractId" uuid NOT NULL,
    "TagId" uuid NOT NULL
);



--
-- Name: ContractTicketsByTicketSectionByMonths; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContractTicketsByTicketSectionByMonths" (
    "ContractId" uuid NOT NULL,
    "TicketSectionId" uuid NOT NULL,
    "Year" integer NOT NULL,
    "Month" integer NOT NULL,
    "Count" integer NOT NULL,
    "Id" bigint NOT NULL
);



--
-- Name: ContractTicketsByTicketSectionByMonths_Id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."ContractTicketsByTicketSectionByMonths" ALTER COLUMN "Id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public."ContractTicketsByTicketSectionByMonths_Id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



--
-- Name: ContractTicketsByTicketTypeByMonths; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ContractTicketsByTicketTypeByMonths" (
    "ContractId" uuid NOT NULL,
    "TicketTypeId" uuid NOT NULL,
    "Year" integer NOT NULL,
    "Month" integer NOT NULL,
    "Count" integer NOT NULL,
    "Id" bigint NOT NULL
);



--
-- Name: ContractTicketsByTicketTypeByMonths_Id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."ContractTicketsByTicketTypeByMonths" ALTER COLUMN "Id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public."ContractTicketsByTicketTypeByMonths_Id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



--
-- Name: Contracts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Contracts" (
    "Id" uuid NOT NULL,
    "Name" text,
    "ContractStartDate" timestamp without time zone CONSTRAINT "Contracts_ContractDate_not_null" NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "StatusId" uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    "TenantId" uuid,
    "ContractFinishDate" timestamp without time zone DEFAULT '-infinity'::timestamp with time zone NOT NULL,
    "IsArchive" boolean DEFAULT false NOT NULL,
    "IsDraft" boolean DEFAULT false NOT NULL,
    "ContractPayer" text,
    "ServicePackagesData" text
);



--
-- Name: CustomerUserProfiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."CustomerUserProfiles" (
    "Id" uuid NOT NULL,
    "IdentityUserId" uuid NOT NULL,
    "FirstName" character varying(256),
    "LastName" character varying(256),
    "MiddleName" character varying(256),
    "Street" character varying(512),
    "City" character varying(256),
    "Country" character varying(256),
    "UserAvatarFileId" uuid,
    "TenantId" uuid,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "DateOfBirthDay" timestamp without time zone,
    "JobPost" text,
    "Note" text,
    "Email" text
);



--
-- Name: EmployeeProfiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."EmployeeProfiles" (
    "Id" uuid NOT NULL,
    "Birthday" timestamp without time zone,
    "FirstName" character varying(256),
    "LastName" character varying(256),
    "MiddleName" character varying(256),
    "IdentityUserId" uuid NOT NULL,
    "UserAvatarFileId" uuid,
    "JobPost" text,
    "ExtraProperties" text NOT NULL,
    "ConcurrencyStamp" character varying(40) NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "Phone" text,
    "Email" text
);



--
-- Name: Events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Events" (
    "Id" uuid NOT NULL,
    "Title" text,
    "Description" text,
    "EventType" integer NOT NULL,
    "TenantId" uuid,
    "EventDate" timestamp without time zone NOT NULL,
    "ExtraProperties" text,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone,
    "TicketId" bigint
);



--
-- Name: NotificationCategories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."NotificationCategories" (
    "Id" uuid NOT NULL,
    "Name" text,
    "Style" text
);



--
-- Name: NotificationStatuses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."NotificationStatuses" (
    "Id" uuid NOT NULL,
    "Name" text,
    "DisplayName" text,
    "Style" text,
    "DisplayNameMany" text,
    "Icon" text,
    "Status" integer DEFAULT 0 NOT NULL
);



--
-- Name: OpenIddictApplications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."OpenIddictApplications" (
    "Id" uuid NOT NULL,
    "ClientId" character varying(100),
    "ClientSecret" text,
    "ConsentType" character varying(50),
    "DisplayName" text,
    "DisplayNames" text,
    "Permissions" text,
    "PostLogoutRedirectUris" text,
    "Properties" text,
    "RedirectUris" text,
    "Requirements" text,
    "ClientType" character varying(50),
    "ClientUri" text,
    "LogoUri" text,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone,
    "ApplicationType" character varying(50),
    "JsonWebKeySet" text,
    "Settings" text
);



--
-- Name: OpenIddictAuthorizations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."OpenIddictAuthorizations" (
    "Id" uuid NOT NULL,
    "ApplicationId" uuid,
    "CreationDate" timestamp without time zone,
    "Properties" text,
    "Scopes" text,
    "Status" character varying(50),
    "Subject" character varying(400),
    "Type" character varying(50),
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone
);



--
-- Name: OpenIddictScopes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."OpenIddictScopes" (
    "Id" uuid NOT NULL,
    "Description" text,
    "Descriptions" text,
    "DisplayName" text,
    "DisplayNames" text,
    "Name" character varying(200),
    "Properties" text,
    "Resources" text,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone
);



--
-- Name: OpenIddictTokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."OpenIddictTokens" (
    "Id" uuid NOT NULL,
    "ApplicationId" uuid,
    "AuthorizationId" uuid,
    "CreationDate" timestamp without time zone,
    "ExpirationDate" timestamp without time zone,
    "Payload" text,
    "Properties" text,
    "RedemptionDate" timestamp without time zone,
    "ReferenceId" character varying(100),
    "Status" character varying(50),
    "Subject" character varying(400),
    "Type" character varying(50),
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone
);



--
-- Name: Regions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Regions" (
    "Id" uuid NOT NULL,
    "Name" text NOT NULL,
    "Code" character varying(256)
);



--
-- Name: ServicePackages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."ServicePackages" (
    "Id" uuid NOT NULL,
    "Name" text,
    "Style" text
);



--
-- Name: Slides; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Slides" (
    "Id" uuid NOT NULL,
    "StoryId" uuid NOT NULL,
    "ImageUrl" text,
    "OrderIndex" integer NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid
);



--
-- Name: Stories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Stories" (
    "Id" uuid NOT NULL,
    "CoverImageUrl" text,
    "OrderIndex" integer NOT NULL,
    "Name" text,
    "Status" integer NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "GroupName" text
);



--
-- Name: Tags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Tags" (
    "Id" uuid NOT NULL,
    "Name" text
);



--
-- Name: TenantProfileManagers; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TenantProfileManagers" (
    "TenantProfileId" uuid NOT NULL,
    "ManagerId" uuid NOT NULL
);



--
-- Name: TenantProfiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TenantProfiles" (
    "Id" uuid NOT NULL,
    "ShortName" character varying(1000) NOT NULL,
    "LongName" character varying(2000) NOT NULL,
    "Address" character varying(2000),
    "CommentNotes" text,
    "Description" text,
    "DisplayName" text,
    "INNNumber" text,
    "IsActive" boolean DEFAULT false NOT NULL,
    "KPPNumber" text,
    "RegionId" uuid,
    "SiteUrl" text,
    "ResponsibleManagerId" uuid,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "CreationTime" timestamp without time zone DEFAULT '2021-01-01 03:00:00+03'::timestamp with time zone NOT NULL,
    "CreatorId" uuid,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "ServicePackagesData" text,
    "ContactUserProfileId" uuid,
    "Email" text,
    "PhoneNumber" text
);



--
-- Name: TicketAttachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketAttachments" (
    "UploadedFileId" uuid NOT NULL,
    "TicketId" bigint NOT NULL
);



--
-- Name: TicketClientFavorites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketClientFavorites" (
    "ClientId" uuid NOT NULL,
    "TicketId" bigint NOT NULL
);



--
-- Name: TicketHistory; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketHistory" (
    "Id" uuid NOT NULL,
    "Description" text,
    "TicketId" bigint NOT NULL,
    "CreationTime" timestamp with time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp with time zone,
    "LastModifierId" uuid,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "DeleterId" uuid,
    "DeletionTime" timestamp with time zone,
    "TicketStatusId" uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL,
    "ReadByClientDate" timestamp with time zone,
    "ReadBySpecialistDate" timestamp with time zone,
    "TicketHoursSpentHistoryId" uuid,
    "Type" integer DEFAULT 0 NOT NULL,
    "IsInternal" boolean DEFAULT false NOT NULL
);



--
-- Name: TicketHistoryAttachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketHistoryAttachments" (
    "UploadedFileId" uuid NOT NULL,
    "TicketHistoryId" uuid NOT NULL
);



--
-- Name: TicketHoursSpentHistories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketHoursSpentHistories" (
    "Id" uuid NOT NULL,
    "Spent" integer NOT NULL,
    "ConstraintTypeId" uuid CONSTRAINT "TicketHoursSpentHistories_TypeId_not_null" NOT NULL,
    "TicketHistoryId" uuid NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid
);



--
-- Name: TicketMessages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketMessages" (
    "Id" uuid NOT NULL,
    "Comment" text,
    "CreationTime" timestamp without time zone NOT NULL,
    "TicketId" bigint NOT NULL,
    "CreatorCustomerUserProfileId" uuid DEFAULT '00000000-0000-0000-0000-000000000000'::uuid NOT NULL
);



--
-- Name: TicketSections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketSections" (
    "Id" uuid NOT NULL,
    "Name" text
);



--
-- Name: TicketSpecialistFavorites; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketSpecialistFavorites" (
    "SpecialistId" uuid NOT NULL,
    "TicketId" bigint NOT NULL,
    "CustomerUserProfileId" uuid
);



--
-- Name: TicketStatuses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketStatuses" (
    "Id" uuid NOT NULL,
    "Name" text NOT NULL,
    "DisplayName" text,
    "IsPublic" boolean DEFAULT false NOT NULL,
    "DisplayNameMany" text,
    "Style" text,
    "Icon" text
);



--
-- Name: TicketTags; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketTags" (
    "TicketId" bigint NOT NULL,
    "TagId" uuid NOT NULL
);



--
-- Name: TicketTypes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."TicketTypes" (
    "Id" uuid NOT NULL,
    "Name" text NOT NULL,
    "SLATime" interval DEFAULT '00:00:00'::interval NOT NULL
);



--
-- Name: Tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."Tickets" (
    "Id" bigint NOT NULL,
    "Subject" text NOT NULL,
    "Description" text NOT NULL,
    "AttachmentsCount" integer NOT NULL,
    "ResponsibleId" uuid,
    "TicketTypeId" uuid NOT NULL,
    "TicketStatusId" uuid NOT NULL,
    "TenantId" uuid,
    "ExtraProperties" text DEFAULT ''::text NOT NULL,
    "ConcurrencyStamp" character varying(40) DEFAULT ''::character varying NOT NULL,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "IsDeleted" boolean DEFAULT false NOT NULL,
    "DeleterId" uuid,
    "DeletionTime" timestamp without time zone,
    "DueDate" timestamp without time zone DEFAULT '-infinity'::timestamp with time zone NOT NULL,
    "Rating" double precision DEFAULT 0.0 NOT NULL,
    "ContractId" uuid,
    "ReadByClientDate" timestamp without time zone,
    "ReadBySpecialistDate" timestamp without time zone,
    "TicketSectionId" uuid,
    "ServicePackages" text,
    "CustomerUserProfileId" uuid
);



--
-- Name: Tickets_Id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public."Tickets" ALTER COLUMN "Id" ADD GENERATED BY DEFAULT AS IDENTITY (
    SEQUENCE NAME public."Tickets_Id_seq"
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);



--
-- Name: UploadedFiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."UploadedFiles" (
    "Id" uuid NOT NULL,
    "Title" text,
    "FileName" character varying(1024),
    "ContentType" character varying(1024),
    "SizeInBytes" bigint NOT NULL,
    "CreationTime" timestamp without time zone DEFAULT '-infinity'::timestamp with time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "StorageProvider" character varying(100),
    "OriginalFileName" character varying(1024)
);



--
-- Name: UserNotifications; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."UserNotifications" (
    "Id" uuid NOT NULL,
    "Title" text,
    "Seen" timestamp without time zone,
    "IdentityUserId" uuid CONSTRAINT "UserNotifications_CustomerUserProfileId_not_null" NOT NULL,
    "NotificationCategoryId" uuid,
    "CreationTime" timestamp without time zone NOT NULL,
    "CreatorId" uuid,
    "LastModificationTime" timestamp without time zone,
    "LastModifierId" uuid,
    "Url" text
);



--
-- Name: AbpAuditLogActions PK_AbpAuditLogActions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpAuditLogActions"
    ADD CONSTRAINT "PK_AbpAuditLogActions" PRIMARY KEY ("Id");



--
-- Name: AbpAuditLogs PK_AbpAuditLogs; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpAuditLogs"
    ADD CONSTRAINT "PK_AbpAuditLogs" PRIMARY KEY ("Id");



--
-- Name: AbpBackgroundJobs PK_AbpBackgroundJobs; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpBackgroundJobs"
    ADD CONSTRAINT "PK_AbpBackgroundJobs" PRIMARY KEY ("Id");



--
-- Name: AbpClaimTypes PK_AbpClaimTypes; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpClaimTypes"
    ADD CONSTRAINT "PK_AbpClaimTypes" PRIMARY KEY ("Id");



--
-- Name: AbpEntityChanges PK_AbpEntityChanges; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpEntityChanges"
    ADD CONSTRAINT "PK_AbpEntityChanges" PRIMARY KEY ("Id");



--
-- Name: AbpEntityPropertyChanges PK_AbpEntityPropertyChanges; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpEntityPropertyChanges"
    ADD CONSTRAINT "PK_AbpEntityPropertyChanges" PRIMARY KEY ("Id");



--
-- Name: AbpFeatureGroups PK_AbpFeatureGroups; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpFeatureGroups"
    ADD CONSTRAINT "PK_AbpFeatureGroups" PRIMARY KEY ("Id");



--
-- Name: AbpFeatureValues PK_AbpFeatureValues; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpFeatureValues"
    ADD CONSTRAINT "PK_AbpFeatureValues" PRIMARY KEY ("Id");



--
-- Name: AbpFeatures PK_AbpFeatures; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpFeatures"
    ADD CONSTRAINT "PK_AbpFeatures" PRIMARY KEY ("Id");



--
-- Name: AbpLinkUsers PK_AbpLinkUsers; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpLinkUsers"
    ADD CONSTRAINT "PK_AbpLinkUsers" PRIMARY KEY ("Id");



--
-- Name: AbpOrganizationUnitRoles PK_AbpOrganizationUnitRoles; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpOrganizationUnitRoles"
    ADD CONSTRAINT "PK_AbpOrganizationUnitRoles" PRIMARY KEY ("OrganizationUnitId", "RoleId");



--
-- Name: AbpOrganizationUnits PK_AbpOrganizationUnits; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpOrganizationUnits"
    ADD CONSTRAINT "PK_AbpOrganizationUnits" PRIMARY KEY ("Id");



--
-- Name: AbpPermissionGrants PK_AbpPermissionGrants; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpPermissionGrants"
    ADD CONSTRAINT "PK_AbpPermissionGrants" PRIMARY KEY ("Id");



--
-- Name: AbpPermissionGroups PK_AbpPermissionGroups; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpPermissionGroups"
    ADD CONSTRAINT "PK_AbpPermissionGroups" PRIMARY KEY ("Id");



--
-- Name: AbpPermissions PK_AbpPermissions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpPermissions"
    ADD CONSTRAINT "PK_AbpPermissions" PRIMARY KEY ("Id");



--
-- Name: AbpRoleClaims PK_AbpRoleClaims; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpRoleClaims"
    ADD CONSTRAINT "PK_AbpRoleClaims" PRIMARY KEY ("Id");



--
-- Name: AbpRoles PK_AbpRoles; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpRoles"
    ADD CONSTRAINT "PK_AbpRoles" PRIMARY KEY ("Id");



--
-- Name: AbpSecurityLogs PK_AbpSecurityLogs; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpSecurityLogs"
    ADD CONSTRAINT "PK_AbpSecurityLogs" PRIMARY KEY ("Id");



--
-- Name: AbpSettingDefinitions PK_AbpSettingDefinitions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpSettingDefinitions"
    ADD CONSTRAINT "PK_AbpSettingDefinitions" PRIMARY KEY ("Id");



--
-- Name: AbpSettings PK_AbpSettings; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpSettings"
    ADD CONSTRAINT "PK_AbpSettings" PRIMARY KEY ("Id");



--
-- Name: AbpTenantConnectionStrings PK_AbpTenantConnectionStrings; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpTenantConnectionStrings"
    ADD CONSTRAINT "PK_AbpTenantConnectionStrings" PRIMARY KEY ("TenantId", "Name");



--
-- Name: AbpTenants PK_AbpTenants; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpTenants"
    ADD CONSTRAINT "PK_AbpTenants" PRIMARY KEY ("Id");



--
-- Name: AbpUserClaims PK_AbpUserClaims; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserClaims"
    ADD CONSTRAINT "PK_AbpUserClaims" PRIMARY KEY ("Id");



--
-- Name: AbpUserDelegations PK_AbpUserDelegations; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserDelegations"
    ADD CONSTRAINT "PK_AbpUserDelegations" PRIMARY KEY ("Id");



--
-- Name: AbpUserLogins PK_AbpUserLogins; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserLogins"
    ADD CONSTRAINT "PK_AbpUserLogins" PRIMARY KEY ("UserId", "LoginProvider");



--
-- Name: AbpUserOrganizationUnits PK_AbpUserOrganizationUnits; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserOrganizationUnits"
    ADD CONSTRAINT "PK_AbpUserOrganizationUnits" PRIMARY KEY ("OrganizationUnitId", "UserId");



--
-- Name: AbpUserRoles PK_AbpUserRoles; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserRoles"
    ADD CONSTRAINT "PK_AbpUserRoles" PRIMARY KEY ("UserId", "RoleId");



--
-- Name: AbpUserTokens PK_AbpUserTokens; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserTokens"
    ADD CONSTRAINT "PK_AbpUserTokens" PRIMARY KEY ("UserId", "LoginProvider", "Name");



--
-- Name: AbpUsers PK_AbpUsers; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUsers"
    ADD CONSTRAINT "PK_AbpUsers" PRIMARY KEY ("Id");



--
-- Name: AnswerTemplates PK_AnswerTemplates; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AnswerTemplates"
    ADD CONSTRAINT "PK_AnswerTemplates" PRIMARY KEY ("Id");



--
-- Name: ConstraintTypes PK_ConstraintTypes; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ConstraintTypes"
    ADD CONSTRAINT "PK_ConstraintTypes" PRIMARY KEY ("Id");



--
-- Name: ContractConstraintsByMonths PK_ContractConstraintsByMonths; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractConstraintsByMonths"
    ADD CONSTRAINT "PK_ContractConstraintsByMonths" PRIMARY KEY ("Id");



--
-- Name: ContractServicePackages PK_ContractServicePackages; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractServicePackages"
    ADD CONSTRAINT "PK_ContractServicePackages" PRIMARY KEY ("ContractId", "ServicePackageId");



--
-- Name: ContractSettings PK_ContractSettings; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractSettings"
    ADD CONSTRAINT "PK_ContractSettings" PRIMARY KEY ("Id");



--
-- Name: ContractStatuses PK_ContractStatuses; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractStatuses"
    ADD CONSTRAINT "PK_ContractStatuses" PRIMARY KEY ("Id");



--
-- Name: ContractTags PK_ContractTags; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTags"
    ADD CONSTRAINT "PK_ContractTags" PRIMARY KEY ("ContractId", "TagId");



--
-- Name: ContractTicketsByTicketSectionByMonths PK_ContractTicketsByTicketSectionByMonths; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTicketsByTicketSectionByMonths"
    ADD CONSTRAINT "PK_ContractTicketsByTicketSectionByMonths" PRIMARY KEY ("Id");



--
-- Name: ContractTicketsByTicketTypeByMonths PK_ContractTicketsByTicketTypeByMonths; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTicketsByTicketTypeByMonths"
    ADD CONSTRAINT "PK_ContractTicketsByTicketTypeByMonths" PRIMARY KEY ("Id");



--
-- Name: Contracts PK_Contracts; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Contracts"
    ADD CONSTRAINT "PK_Contracts" PRIMARY KEY ("Id");



--
-- Name: CustomerUserProfiles PK_CustomerUserProfiles; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CustomerUserProfiles"
    ADD CONSTRAINT "PK_CustomerUserProfiles" PRIMARY KEY ("Id");



--
-- Name: EmployeeProfiles PK_EmployeeProfiles; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EmployeeProfiles"
    ADD CONSTRAINT "PK_EmployeeProfiles" PRIMARY KEY ("Id");



--
-- Name: Events PK_Events; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Events"
    ADD CONSTRAINT "PK_Events" PRIMARY KEY ("Id");



--
-- Name: NotificationCategories PK_NotificationCategories; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NotificationCategories"
    ADD CONSTRAINT "PK_NotificationCategories" PRIMARY KEY ("Id");



--
-- Name: NotificationStatuses PK_NotificationStatuses; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."NotificationStatuses"
    ADD CONSTRAINT "PK_NotificationStatuses" PRIMARY KEY ("Id");



--
-- Name: OpenIddictApplications PK_OpenIddictApplications; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OpenIddictApplications"
    ADD CONSTRAINT "PK_OpenIddictApplications" PRIMARY KEY ("Id");



--
-- Name: OpenIddictAuthorizations PK_OpenIddictAuthorizations; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OpenIddictAuthorizations"
    ADD CONSTRAINT "PK_OpenIddictAuthorizations" PRIMARY KEY ("Id");



--
-- Name: OpenIddictScopes PK_OpenIddictScopes; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OpenIddictScopes"
    ADD CONSTRAINT "PK_OpenIddictScopes" PRIMARY KEY ("Id");



--
-- Name: OpenIddictTokens PK_OpenIddictTokens; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OpenIddictTokens"
    ADD CONSTRAINT "PK_OpenIddictTokens" PRIMARY KEY ("Id");



--
-- Name: Regions PK_Regions; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Regions"
    ADD CONSTRAINT "PK_Regions" PRIMARY KEY ("Id");



--
-- Name: ServicePackages PK_ServicePackages; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ServicePackages"
    ADD CONSTRAINT "PK_ServicePackages" PRIMARY KEY ("Id");



--
-- Name: Slides PK_Slides; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Slides"
    ADD CONSTRAINT "PK_Slides" PRIMARY KEY ("Id");



--
-- Name: Stories PK_Stories; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Stories"
    ADD CONSTRAINT "PK_Stories" PRIMARY KEY ("Id");



--
-- Name: Tags PK_Tags; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tags"
    ADD CONSTRAINT "PK_Tags" PRIMARY KEY ("Id");



--
-- Name: TenantProfileManagers PK_TenantProfileManagers; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TenantProfileManagers"
    ADD CONSTRAINT "PK_TenantProfileManagers" PRIMARY KEY ("TenantProfileId", "ManagerId");



--
-- Name: TenantProfiles PK_TenantProfiles; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TenantProfiles"
    ADD CONSTRAINT "PK_TenantProfiles" PRIMARY KEY ("Id");



--
-- Name: TicketAttachments PK_TicketAttachments; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketAttachments"
    ADD CONSTRAINT "PK_TicketAttachments" PRIMARY KEY ("TicketId", "UploadedFileId");



--
-- Name: TicketClientFavorites PK_TicketClientFavorites; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketClientFavorites"
    ADD CONSTRAINT "PK_TicketClientFavorites" PRIMARY KEY ("ClientId", "TicketId");



--
-- Name: TicketHistory PK_TicketHistory; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketHistory"
    ADD CONSTRAINT "PK_TicketHistory" PRIMARY KEY ("Id");



--
-- Name: TicketHistoryAttachments PK_TicketHistoryAttachments; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketHistoryAttachments"
    ADD CONSTRAINT "PK_TicketHistoryAttachments" PRIMARY KEY ("TicketHistoryId", "UploadedFileId");



--
-- Name: TicketHoursSpentHistories PK_TicketHoursSpentHistories; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketHoursSpentHistories"
    ADD CONSTRAINT "PK_TicketHoursSpentHistories" PRIMARY KEY ("Id");



--
-- Name: TicketMessages PK_TicketMessages; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketMessages"
    ADD CONSTRAINT "PK_TicketMessages" PRIMARY KEY ("Id");



--
-- Name: TicketSections PK_TicketSections; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketSections"
    ADD CONSTRAINT "PK_TicketSections" PRIMARY KEY ("Id");



--
-- Name: TicketSpecialistFavorites PK_TicketSpecialistFavorites; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketSpecialistFavorites"
    ADD CONSTRAINT "PK_TicketSpecialistFavorites" PRIMARY KEY ("SpecialistId", "TicketId");



--
-- Name: TicketStatuses PK_TicketStatuses; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketStatuses"
    ADD CONSTRAINT "PK_TicketStatuses" PRIMARY KEY ("Id");



--
-- Name: TicketTags PK_TicketTags; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketTags"
    ADD CONSTRAINT "PK_TicketTags" PRIMARY KEY ("TicketId", "TagId");



--
-- Name: TicketTypes PK_TicketTypes; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketTypes"
    ADD CONSTRAINT "PK_TicketTypes" PRIMARY KEY ("Id");



--
-- Name: Tickets PK_Tickets; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "PK_Tickets" PRIMARY KEY ("Id");



--
-- Name: UploadedFiles PK_UploadedFiles; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UploadedFiles"
    ADD CONSTRAINT "PK_UploadedFiles" PRIMARY KEY ("Id");



--
-- Name: UserNotifications PK_UserNotifications; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UserNotifications"
    ADD CONSTRAINT "PK_UserNotifications" PRIMARY KEY ("Id");



--
-- Name: ContractConstraintsByMonths uc_year_month_constrainttypeid; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractConstraintsByMonths"
    ADD CONSTRAINT uc_year_month_constrainttypeid UNIQUE ("ContractId", "ConstraintTypeId", "Year", "Month");



--
-- Name: ContractTicketsByTicketSectionByMonths uc_year_month_ticketsectionid; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTicketsByTicketSectionByMonths"
    ADD CONSTRAINT uc_year_month_ticketsectionid UNIQUE ("ContractId", "TicketSectionId", "Year", "Month");



--
-- Name: ContractTicketsByTicketTypeByMonths uc_year_month_tickettypeid; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTicketsByTicketTypeByMonths"
    ADD CONSTRAINT uc_year_month_tickettypeid UNIQUE ("ContractId", "TicketTypeId", "Year", "Month");



--
-- Name: IX_AbpAuditLogActions_AuditLogId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpAuditLogActions_AuditLogId" ON public."AbpAuditLogActions" USING btree ("AuditLogId");



--
-- Name: IX_AbpAuditLogActions_TenantId_ServiceName_MethodName_Executio~; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpAuditLogActions_TenantId_ServiceName_MethodName_Executio~" ON public."AbpAuditLogActions" USING btree ("TenantId", "ServiceName", "MethodName", "ExecutionTime");



--
-- Name: IX_AbpAuditLogs_TenantId_ExecutionTime; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpAuditLogs_TenantId_ExecutionTime" ON public."AbpAuditLogs" USING btree ("TenantId", "ExecutionTime");



--
-- Name: IX_AbpAuditLogs_TenantId_UserId_ExecutionTime; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpAuditLogs_TenantId_UserId_ExecutionTime" ON public."AbpAuditLogs" USING btree ("TenantId", "UserId", "ExecutionTime");



--
-- Name: IX_AbpBackgroundJobs_IsAbandoned_NextTryTime; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpBackgroundJobs_IsAbandoned_NextTryTime" ON public."AbpBackgroundJobs" USING btree ("IsAbandoned", "NextTryTime");



--
-- Name: IX_AbpEntityChanges_AuditLogId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpEntityChanges_AuditLogId" ON public."AbpEntityChanges" USING btree ("AuditLogId");



--
-- Name: IX_AbpEntityChanges_TenantId_EntityTypeFullName_EntityId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpEntityChanges_TenantId_EntityTypeFullName_EntityId" ON public."AbpEntityChanges" USING btree ("TenantId", "EntityTypeFullName", "EntityId");



--
-- Name: IX_AbpEntityPropertyChanges_EntityChangeId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpEntityPropertyChanges_EntityChangeId" ON public."AbpEntityPropertyChanges" USING btree ("EntityChangeId");



--
-- Name: IX_AbpFeatureGroups_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AbpFeatureGroups_Name" ON public."AbpFeatureGroups" USING btree ("Name");



--
-- Name: IX_AbpFeatureValues_Name_ProviderName_ProviderKey; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AbpFeatureValues_Name_ProviderName_ProviderKey" ON public."AbpFeatureValues" USING btree ("Name", "ProviderName", "ProviderKey");



--
-- Name: IX_AbpFeatures_GroupName; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpFeatures_GroupName" ON public."AbpFeatures" USING btree ("GroupName");



--
-- Name: IX_AbpFeatures_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AbpFeatures_Name" ON public."AbpFeatures" USING btree ("Name");



--
-- Name: IX_AbpLinkUsers_SourceUserId_SourceTenantId_TargetUserId_Targe~; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AbpLinkUsers_SourceUserId_SourceTenantId_TargetUserId_Targe~" ON public."AbpLinkUsers" USING btree ("SourceUserId", "SourceTenantId", "TargetUserId", "TargetTenantId");



--
-- Name: IX_AbpOrganizationUnitRoles_RoleId_OrganizationUnitId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpOrganizationUnitRoles_RoleId_OrganizationUnitId" ON public."AbpOrganizationUnitRoles" USING btree ("RoleId", "OrganizationUnitId");



--
-- Name: IX_AbpOrganizationUnits_Code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpOrganizationUnits_Code" ON public."AbpOrganizationUnits" USING btree ("Code");



--
-- Name: IX_AbpOrganizationUnits_ParentId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpOrganizationUnits_ParentId" ON public."AbpOrganizationUnits" USING btree ("ParentId");



--
-- Name: IX_AbpPermissionGrants_TenantId_Name_ProviderName_ProviderKey; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AbpPermissionGrants_TenantId_Name_ProviderName_ProviderKey" ON public."AbpPermissionGrants" USING btree ("TenantId", "Name", "ProviderName", "ProviderKey");



--
-- Name: IX_AbpPermissionGroups_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AbpPermissionGroups_Name" ON public."AbpPermissionGroups" USING btree ("Name");



--
-- Name: IX_AbpPermissions_GroupName; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpPermissions_GroupName" ON public."AbpPermissions" USING btree ("GroupName");



--
-- Name: IX_AbpPermissions_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AbpPermissions_Name" ON public."AbpPermissions" USING btree ("Name");



--
-- Name: IX_AbpRoleClaims_RoleId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpRoleClaims_RoleId" ON public."AbpRoleClaims" USING btree ("RoleId");



--
-- Name: IX_AbpRoles_NormalizedName; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpRoles_NormalizedName" ON public."AbpRoles" USING btree ("NormalizedName");



--
-- Name: IX_AbpSecurityLogs_TenantId_Action; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpSecurityLogs_TenantId_Action" ON public."AbpSecurityLogs" USING btree ("TenantId", "Action");



--
-- Name: IX_AbpSecurityLogs_TenantId_ApplicationName; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpSecurityLogs_TenantId_ApplicationName" ON public."AbpSecurityLogs" USING btree ("TenantId", "ApplicationName");



--
-- Name: IX_AbpSecurityLogs_TenantId_Identity; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpSecurityLogs_TenantId_Identity" ON public."AbpSecurityLogs" USING btree ("TenantId", "Identity");



--
-- Name: IX_AbpSecurityLogs_TenantId_UserId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpSecurityLogs_TenantId_UserId" ON public."AbpSecurityLogs" USING btree ("TenantId", "UserId");



--
-- Name: IX_AbpSettingDefinitions_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AbpSettingDefinitions_Name" ON public."AbpSettingDefinitions" USING btree ("Name");



--
-- Name: IX_AbpSettings_Name_ProviderName_ProviderKey; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_AbpSettings_Name_ProviderName_ProviderKey" ON public."AbpSettings" USING btree ("Name", "ProviderName", "ProviderKey");



--
-- Name: IX_AbpTenants_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpTenants_Name" ON public."AbpTenants" USING btree ("Name");



--
-- Name: IX_AbpUserClaims_UserId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpUserClaims_UserId" ON public."AbpUserClaims" USING btree ("UserId");



--
-- Name: IX_AbpUserLogins_LoginProvider_ProviderKey; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpUserLogins_LoginProvider_ProviderKey" ON public."AbpUserLogins" USING btree ("LoginProvider", "ProviderKey");



--
-- Name: IX_AbpUserOrganizationUnits_UserId_OrganizationUnitId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpUserOrganizationUnits_UserId_OrganizationUnitId" ON public."AbpUserOrganizationUnits" USING btree ("UserId", "OrganizationUnitId");



--
-- Name: IX_AbpUserRoles_RoleId_UserId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpUserRoles_RoleId_UserId" ON public."AbpUserRoles" USING btree ("RoleId", "UserId");



--
-- Name: IX_AbpUsers_Email; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpUsers_Email" ON public."AbpUsers" USING btree ("Email");



--
-- Name: IX_AbpUsers_NormalizedEmail; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpUsers_NormalizedEmail" ON public."AbpUsers" USING btree ("NormalizedEmail");



--
-- Name: IX_AbpUsers_NormalizedUserName; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpUsers_NormalizedUserName" ON public."AbpUsers" USING btree ("NormalizedUserName");



--
-- Name: IX_AbpUsers_UserName; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_AbpUsers_UserName" ON public."AbpUsers" USING btree ("UserName");



--
-- Name: IX_ContractConstraintsByMonths_ConstraintTypeId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractConstraintsByMonths_ConstraintTypeId" ON public."ContractConstraintsByMonths" USING btree ("ConstraintTypeId");



--
-- Name: IX_ContractConstraintsByMonths_ContractId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractConstraintsByMonths_ContractId" ON public."ContractConstraintsByMonths" USING btree ("ContractId");



--
-- Name: IX_ContractConstraintsByMonths_Year_Month_ConstraintTypeId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_ContractConstraintsByMonths_Year_Month_ConstraintTypeId" ON public."ContractConstraintsByMonths" USING btree ("Year", "Month", "ConstraintTypeId", "ContractId");



--
-- Name: IX_ContractServicePackages_ServicePackageId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractServicePackages_ServicePackageId" ON public."ContractServicePackages" USING btree ("ServicePackageId");



--
-- Name: IX_ContractSettings_ConstraintTypeId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractSettings_ConstraintTypeId" ON public."ContractSettings" USING btree ("ConstraintTypeId");



--
-- Name: IX_ContractSettings_ContractId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractSettings_ContractId" ON public."ContractSettings" USING btree ("ContractId");



--
-- Name: IX_ContractStatuses_Code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractStatuses_Code" ON public."ContractStatuses" USING btree ("Code");



--
-- Name: IX_ContractStatuses_Title; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractStatuses_Title" ON public."ContractStatuses" USING btree ("Title");



--
-- Name: IX_ContractTags_TagId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractTags_TagId" ON public."ContractTags" USING btree ("TagId");



--
-- Name: IX_ContractTicketsByTicketSectionByMonths_ContractId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractTicketsByTicketSectionByMonths_ContractId" ON public."ContractTicketsByTicketSectionByMonths" USING btree ("ContractId");



--
-- Name: IX_ContractTicketsByTicketSectionByMonths_TicketSectionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractTicketsByTicketSectionByMonths_TicketSectionId" ON public."ContractTicketsByTicketSectionByMonths" USING btree ("TicketSectionId");



--
-- Name: IX_ContractTicketsByTicketTypeByMonths_ContractId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractTicketsByTicketTypeByMonths_ContractId" ON public."ContractTicketsByTicketTypeByMonths" USING btree ("ContractId");



--
-- Name: IX_ContractTicketsByTicketTypeByMonths_TicketTypeId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_ContractTicketsByTicketTypeByMonths_TicketTypeId" ON public."ContractTicketsByTicketTypeByMonths" USING btree ("TicketTypeId");



--
-- Name: IX_Contracts_StatusId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Contracts_StatusId" ON public."Contracts" USING btree ("StatusId");



--
-- Name: IX_Contracts_TenantId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Contracts_TenantId" ON public."Contracts" USING btree ("TenantId");



--
-- Name: IX_CustomerUserProfiles_IdentityUserId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_CustomerUserProfiles_IdentityUserId" ON public."CustomerUserProfiles" USING btree ("IdentityUserId");



--
-- Name: IX_CustomerUserProfiles_TenantId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_CustomerUserProfiles_TenantId" ON public."CustomerUserProfiles" USING btree ("TenantId");



--
-- Name: IX_CustomerUserProfiles_UserAvatarFileId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_CustomerUserProfiles_UserAvatarFileId" ON public."CustomerUserProfiles" USING btree ("UserAvatarFileId");



--
-- Name: IX_EmployeeProfiles_IdentityUserId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_EmployeeProfiles_IdentityUserId" ON public."EmployeeProfiles" USING btree ("IdentityUserId");



--
-- Name: IX_EmployeeProfiles_UserAvatarFileId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_EmployeeProfiles_UserAvatarFileId" ON public."EmployeeProfiles" USING btree ("UserAvatarFileId");



--
-- Name: IX_Events_CreatorId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Events_CreatorId" ON public."Events" USING btree ("CreatorId");



--
-- Name: IX_Events_DeleterId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Events_DeleterId" ON public."Events" USING btree ("DeleterId");



--
-- Name: IX_Events_LastModifierId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Events_LastModifierId" ON public."Events" USING btree ("LastModifierId");



--
-- Name: IX_Events_TicketId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Events_TicketId" ON public."Events" USING btree ("TicketId");



--
-- Name: IX_OpenIddictApplications_ClientId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_OpenIddictApplications_ClientId" ON public."OpenIddictApplications" USING btree ("ClientId");



--
-- Name: IX_OpenIddictAuthorizations_ApplicationId_Status_Subject_Type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_OpenIddictAuthorizations_ApplicationId_Status_Subject_Type" ON public."OpenIddictAuthorizations" USING btree ("ApplicationId", "Status", "Subject", "Type");



--
-- Name: IX_OpenIddictScopes_Name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_OpenIddictScopes_Name" ON public."OpenIddictScopes" USING btree ("Name");



--
-- Name: IX_OpenIddictTokens_ApplicationId_Status_Subject_Type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_OpenIddictTokens_ApplicationId_Status_Subject_Type" ON public."OpenIddictTokens" USING btree ("ApplicationId", "Status", "Subject", "Type");



--
-- Name: IX_OpenIddictTokens_AuthorizationId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_OpenIddictTokens_AuthorizationId" ON public."OpenIddictTokens" USING btree ("AuthorizationId");



--
-- Name: IX_OpenIddictTokens_ReferenceId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_OpenIddictTokens_ReferenceId" ON public."OpenIddictTokens" USING btree ("ReferenceId");



--
-- Name: IX_Slides_StoryId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Slides_StoryId" ON public."Slides" USING btree ("StoryId");



--
-- Name: IX_TenantProfileManagers_ManagerId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TenantProfileManagers_ManagerId" ON public."TenantProfileManagers" USING btree ("ManagerId");



--
-- Name: IX_TenantProfiles_ContactUserProfileId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TenantProfiles_ContactUserProfileId" ON public."TenantProfiles" USING btree ("ContactUserProfileId");



--
-- Name: IX_TenantProfiles_RegionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TenantProfiles_RegionId" ON public."TenantProfiles" USING btree ("RegionId");



--
-- Name: IX_TenantProfiles_ResponsibleManagerId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TenantProfiles_ResponsibleManagerId" ON public."TenantProfiles" USING btree ("ResponsibleManagerId");



--
-- Name: IX_TicketAttachments_UploadedFileId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketAttachments_UploadedFileId" ON public."TicketAttachments" USING btree ("UploadedFileId");



--
-- Name: IX_TicketClientFavorites_TicketId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketClientFavorites_TicketId" ON public."TicketClientFavorites" USING btree ("TicketId");



--
-- Name: IX_TicketHistoryAttachments_UploadedFileId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketHistoryAttachments_UploadedFileId" ON public."TicketHistoryAttachments" USING btree ("UploadedFileId");



--
-- Name: IX_TicketHistory_CreatorId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketHistory_CreatorId" ON public."TicketHistory" USING btree ("CreatorId");



--
-- Name: IX_TicketHistory_TicketId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketHistory_TicketId" ON public."TicketHistory" USING btree ("TicketId");



--
-- Name: IX_TicketHistory_TicketStatusId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketHistory_TicketStatusId" ON public."TicketHistory" USING btree ("TicketStatusId");



--
-- Name: IX_TicketHoursSpentHistories_ConstraintTypeId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketHoursSpentHistories_ConstraintTypeId" ON public."TicketHoursSpentHistories" USING btree ("ConstraintTypeId");



--
-- Name: IX_TicketHoursSpentHistories_TicketHistoryId; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IX_TicketHoursSpentHistories_TicketHistoryId" ON public."TicketHoursSpentHistories" USING btree ("TicketHistoryId");



--
-- Name: IX_TicketMessages_CreatorCustomerUserProfileId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketMessages_CreatorCustomerUserProfileId" ON public."TicketMessages" USING btree ("CreatorCustomerUserProfileId");



--
-- Name: IX_TicketMessages_TicketId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketMessages_TicketId" ON public."TicketMessages" USING btree ("TicketId");



--
-- Name: IX_TicketSpecialistFavorites_CustomerUserProfileId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketSpecialistFavorites_CustomerUserProfileId" ON public."TicketSpecialistFavorites" USING btree ("CustomerUserProfileId");



--
-- Name: IX_TicketSpecialistFavorites_TicketId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketSpecialistFavorites_TicketId" ON public."TicketSpecialistFavorites" USING btree ("TicketId");



--
-- Name: IX_TicketTags_TagId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_TicketTags_TagId" ON public."TicketTags" USING btree ("TagId");



--
-- Name: IX_Tickets_ContractId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Tickets_ContractId" ON public."Tickets" USING btree ("ContractId");



--
-- Name: IX_Tickets_CreatorId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Tickets_CreatorId" ON public."Tickets" USING btree ("CreatorId");



--
-- Name: IX_Tickets_CustomerUserProfileId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Tickets_CustomerUserProfileId" ON public."Tickets" USING btree ("CustomerUserProfileId");



--
-- Name: IX_Tickets_ResponsibleId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Tickets_ResponsibleId" ON public."Tickets" USING btree ("ResponsibleId");



--
-- Name: IX_Tickets_TenantId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Tickets_TenantId" ON public."Tickets" USING btree ("TenantId");



--
-- Name: IX_Tickets_TicketSectionId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Tickets_TicketSectionId" ON public."Tickets" USING btree ("TicketSectionId");



--
-- Name: IX_Tickets_TicketStatusId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Tickets_TicketStatusId" ON public."Tickets" USING btree ("TicketStatusId");



--
-- Name: IX_Tickets_TicketTypeId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_Tickets_TicketTypeId" ON public."Tickets" USING btree ("TicketTypeId");



--
-- Name: IX_UserNotifications_CreatorId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_UserNotifications_CreatorId" ON public."UserNotifications" USING btree ("CreatorId");



--
-- Name: IX_UserNotifications_IdentityUserId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_UserNotifications_IdentityUserId" ON public."UserNotifications" USING btree ("IdentityUserId");



--
-- Name: IX_UserNotifications_NotificationCategoryId; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IX_UserNotifications_NotificationCategoryId" ON public."UserNotifications" USING btree ("NotificationCategoryId");



--
-- Name: AbpAuditLogActions FK_AbpAuditLogActions_AbpAuditLogs_AuditLogId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpAuditLogActions"
    ADD CONSTRAINT "FK_AbpAuditLogActions_AbpAuditLogs_AuditLogId" FOREIGN KEY ("AuditLogId") REFERENCES public."AbpAuditLogs"("Id") ON DELETE CASCADE;



--
-- Name: AbpEntityChanges FK_AbpEntityChanges_AbpAuditLogs_AuditLogId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpEntityChanges"
    ADD CONSTRAINT "FK_AbpEntityChanges_AbpAuditLogs_AuditLogId" FOREIGN KEY ("AuditLogId") REFERENCES public."AbpAuditLogs"("Id") ON DELETE CASCADE;



--
-- Name: AbpEntityPropertyChanges FK_AbpEntityPropertyChanges_AbpEntityChanges_EntityChangeId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpEntityPropertyChanges"
    ADD CONSTRAINT "FK_AbpEntityPropertyChanges_AbpEntityChanges_EntityChangeId" FOREIGN KEY ("EntityChangeId") REFERENCES public."AbpEntityChanges"("Id") ON DELETE CASCADE;



--
-- Name: AbpOrganizationUnitRoles FK_AbpOrganizationUnitRoles_AbpOrganizationUnits_OrganizationU~; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpOrganizationUnitRoles"
    ADD CONSTRAINT "FK_AbpOrganizationUnitRoles_AbpOrganizationUnits_OrganizationU~" FOREIGN KEY ("OrganizationUnitId") REFERENCES public."AbpOrganizationUnits"("Id") ON DELETE CASCADE;



--
-- Name: AbpOrganizationUnitRoles FK_AbpOrganizationUnitRoles_AbpRoles_RoleId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpOrganizationUnitRoles"
    ADD CONSTRAINT "FK_AbpOrganizationUnitRoles_AbpRoles_RoleId" FOREIGN KEY ("RoleId") REFERENCES public."AbpRoles"("Id") ON DELETE CASCADE;



--
-- Name: AbpOrganizationUnits FK_AbpOrganizationUnits_AbpOrganizationUnits_ParentId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpOrganizationUnits"
    ADD CONSTRAINT "FK_AbpOrganizationUnits_AbpOrganizationUnits_ParentId" FOREIGN KEY ("ParentId") REFERENCES public."AbpOrganizationUnits"("Id") ON DELETE RESTRICT;



--
-- Name: AbpRoleClaims FK_AbpRoleClaims_AbpRoles_RoleId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpRoleClaims"
    ADD CONSTRAINT "FK_AbpRoleClaims_AbpRoles_RoleId" FOREIGN KEY ("RoleId") REFERENCES public."AbpRoles"("Id") ON DELETE CASCADE;



--
-- Name: AbpTenantConnectionStrings FK_AbpTenantConnectionStrings_AbpTenants_TenantId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpTenantConnectionStrings"
    ADD CONSTRAINT "FK_AbpTenantConnectionStrings_AbpTenants_TenantId" FOREIGN KEY ("TenantId") REFERENCES public."AbpTenants"("Id") ON DELETE CASCADE;



--
-- Name: AbpUserClaims FK_AbpUserClaims_AbpUsers_UserId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserClaims"
    ADD CONSTRAINT "FK_AbpUserClaims_AbpUsers_UserId" FOREIGN KEY ("UserId") REFERENCES public."AbpUsers"("Id") ON DELETE CASCADE;



--
-- Name: AbpUserLogins FK_AbpUserLogins_AbpUsers_UserId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserLogins"
    ADD CONSTRAINT "FK_AbpUserLogins_AbpUsers_UserId" FOREIGN KEY ("UserId") REFERENCES public."AbpUsers"("Id") ON DELETE CASCADE;



--
-- Name: AbpUserOrganizationUnits FK_AbpUserOrganizationUnits_AbpOrganizationUnits_OrganizationU~; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserOrganizationUnits"
    ADD CONSTRAINT "FK_AbpUserOrganizationUnits_AbpOrganizationUnits_OrganizationU~" FOREIGN KEY ("OrganizationUnitId") REFERENCES public."AbpOrganizationUnits"("Id") ON DELETE CASCADE;



--
-- Name: AbpUserOrganizationUnits FK_AbpUserOrganizationUnits_AbpUsers_UserId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserOrganizationUnits"
    ADD CONSTRAINT "FK_AbpUserOrganizationUnits_AbpUsers_UserId" FOREIGN KEY ("UserId") REFERENCES public."AbpUsers"("Id") ON DELETE CASCADE;



--
-- Name: AbpUserRoles FK_AbpUserRoles_AbpRoles_RoleId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserRoles"
    ADD CONSTRAINT "FK_AbpUserRoles_AbpRoles_RoleId" FOREIGN KEY ("RoleId") REFERENCES public."AbpRoles"("Id") ON DELETE CASCADE;



--
-- Name: AbpUserRoles FK_AbpUserRoles_AbpUsers_UserId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserRoles"
    ADD CONSTRAINT "FK_AbpUserRoles_AbpUsers_UserId" FOREIGN KEY ("UserId") REFERENCES public."AbpUsers"("Id") ON DELETE CASCADE;



--
-- Name: AbpUserTokens FK_AbpUserTokens_AbpUsers_UserId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."AbpUserTokens"
    ADD CONSTRAINT "FK_AbpUserTokens_AbpUsers_UserId" FOREIGN KEY ("UserId") REFERENCES public."AbpUsers"("Id") ON DELETE CASCADE;



--
-- Name: ContractConstraintsByMonths FK_ContractConstraintsByMonths_ConstraintTypes_ConstraintTypeId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractConstraintsByMonths"
    ADD CONSTRAINT "FK_ContractConstraintsByMonths_ConstraintTypes_ConstraintTypeId" FOREIGN KEY ("ConstraintTypeId") REFERENCES public."ConstraintTypes"("Id") ON DELETE CASCADE;



--
-- Name: ContractConstraintsByMonths FK_ContractConstraintsByMonths_Contracts_ContractId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractConstraintsByMonths"
    ADD CONSTRAINT "FK_ContractConstraintsByMonths_Contracts_ContractId" FOREIGN KEY ("ContractId") REFERENCES public."Contracts"("Id") ON DELETE CASCADE;



--
-- Name: ContractServicePackages FK_ContractServicePackages_Contracts_ContractId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractServicePackages"
    ADD CONSTRAINT "FK_ContractServicePackages_Contracts_ContractId" FOREIGN KEY ("ContractId") REFERENCES public."Contracts"("Id") ON DELETE CASCADE;



--
-- Name: ContractServicePackages FK_ContractServicePackages_ServicePackages_ServicePackageId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractServicePackages"
    ADD CONSTRAINT "FK_ContractServicePackages_ServicePackages_ServicePackageId" FOREIGN KEY ("ServicePackageId") REFERENCES public."ServicePackages"("Id") ON DELETE CASCADE;



--
-- Name: ContractSettings FK_ContractSettings_ConstraintTypes_ConstraintTypeId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractSettings"
    ADD CONSTRAINT "FK_ContractSettings_ConstraintTypes_ConstraintTypeId" FOREIGN KEY ("ConstraintTypeId") REFERENCES public."ConstraintTypes"("Id") ON DELETE CASCADE;



--
-- Name: ContractSettings FK_ContractSettings_Contracts_ContractId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractSettings"
    ADD CONSTRAINT "FK_ContractSettings_Contracts_ContractId" FOREIGN KEY ("ContractId") REFERENCES public."Contracts"("Id") ON DELETE CASCADE;



--
-- Name: ContractTags FK_ContractTags_Contracts_ContractId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTags"
    ADD CONSTRAINT "FK_ContractTags_Contracts_ContractId" FOREIGN KEY ("ContractId") REFERENCES public."Contracts"("Id") ON DELETE CASCADE;



--
-- Name: ContractTags FK_ContractTags_Tags_TagId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTags"
    ADD CONSTRAINT "FK_ContractTags_Tags_TagId" FOREIGN KEY ("TagId") REFERENCES public."Tags"("Id") ON DELETE CASCADE;



--
-- Name: ContractTicketsByTicketSectionByMonths FK_ContractTicketsByTicketSectionByMonths_Contracts_ContractId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTicketsByTicketSectionByMonths"
    ADD CONSTRAINT "FK_ContractTicketsByTicketSectionByMonths_Contracts_ContractId" FOREIGN KEY ("ContractId") REFERENCES public."Contracts"("Id") ON DELETE CASCADE;



--
-- Name: ContractTicketsByTicketSectionByMonths FK_ContractTicketsByTicketSectionByMonths_TicketSections_Ticke~; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTicketsByTicketSectionByMonths"
    ADD CONSTRAINT "FK_ContractTicketsByTicketSectionByMonths_TicketSections_Ticke~" FOREIGN KEY ("TicketSectionId") REFERENCES public."TicketSections"("Id") ON DELETE CASCADE;



--
-- Name: ContractTicketsByTicketTypeByMonths FK_ContractTicketsByTicketTypeByMonths_Contracts_ContractId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTicketsByTicketTypeByMonths"
    ADD CONSTRAINT "FK_ContractTicketsByTicketTypeByMonths_Contracts_ContractId" FOREIGN KEY ("ContractId") REFERENCES public."Contracts"("Id") ON DELETE CASCADE;



--
-- Name: ContractTicketsByTicketTypeByMonths FK_ContractTicketsByTicketTypeByMonths_TicketTypes_TicketTypeId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."ContractTicketsByTicketTypeByMonths"
    ADD CONSTRAINT "FK_ContractTicketsByTicketTypeByMonths_TicketTypes_TicketTypeId" FOREIGN KEY ("TicketTypeId") REFERENCES public."TicketTypes"("Id") ON DELETE CASCADE;



--
-- Name: Contracts FK_Contracts_ContractStatuses_StatusId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Contracts"
    ADD CONSTRAINT "FK_Contracts_ContractStatuses_StatusId" FOREIGN KEY ("StatusId") REFERENCES public."ContractStatuses"("Id") ON DELETE CASCADE;



--
-- Name: Contracts FK_Contracts_TenantProfiles_TenantId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Contracts"
    ADD CONSTRAINT "FK_Contracts_TenantProfiles_TenantId" FOREIGN KEY ("TenantId") REFERENCES public."TenantProfiles"("Id");



--
-- Name: CustomerUserProfiles FK_CustomerUserProfiles_AbpUsers_IdentityUserId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CustomerUserProfiles"
    ADD CONSTRAINT "FK_CustomerUserProfiles_AbpUsers_IdentityUserId" FOREIGN KEY ("IdentityUserId") REFERENCES public."AbpUsers"("Id") ON DELETE CASCADE;



--
-- Name: CustomerUserProfiles FK_CustomerUserProfiles_TenantProfiles_TenantId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CustomerUserProfiles"
    ADD CONSTRAINT "FK_CustomerUserProfiles_TenantProfiles_TenantId" FOREIGN KEY ("TenantId") REFERENCES public."TenantProfiles"("Id");



--
-- Name: CustomerUserProfiles FK_CustomerUserProfiles_UploadedFiles_UserAvatarFileId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."CustomerUserProfiles"
    ADD CONSTRAINT "FK_CustomerUserProfiles_UploadedFiles_UserAvatarFileId" FOREIGN KEY ("UserAvatarFileId") REFERENCES public."UploadedFiles"("Id");



--
-- Name: EmployeeProfiles FK_EmployeeProfiles_AbpUsers_IdentityUserId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EmployeeProfiles"
    ADD CONSTRAINT "FK_EmployeeProfiles_AbpUsers_IdentityUserId" FOREIGN KEY ("IdentityUserId") REFERENCES public."AbpUsers"("Id") ON DELETE CASCADE;



--
-- Name: EmployeeProfiles FK_EmployeeProfiles_UploadedFiles_UserAvatarFileId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."EmployeeProfiles"
    ADD CONSTRAINT "FK_EmployeeProfiles_UploadedFiles_UserAvatarFileId" FOREIGN KEY ("UserAvatarFileId") REFERENCES public."UploadedFiles"("Id");



--
-- Name: Events FK_Events_AbpUsers_CreatorId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Events"
    ADD CONSTRAINT "FK_Events_AbpUsers_CreatorId" FOREIGN KEY ("CreatorId") REFERENCES public."AbpUsers"("Id");



--
-- Name: Events FK_Events_AbpUsers_DeleterId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Events"
    ADD CONSTRAINT "FK_Events_AbpUsers_DeleterId" FOREIGN KEY ("DeleterId") REFERENCES public."AbpUsers"("Id");



--
-- Name: Events FK_Events_AbpUsers_LastModifierId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Events"
    ADD CONSTRAINT "FK_Events_AbpUsers_LastModifierId" FOREIGN KEY ("LastModifierId") REFERENCES public."AbpUsers"("Id");



--
-- Name: Events FK_Events_Tickets_TicketId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Events"
    ADD CONSTRAINT "FK_Events_Tickets_TicketId" FOREIGN KEY ("TicketId") REFERENCES public."Tickets"("Id") ON DELETE CASCADE;



--
-- Name: OpenIddictAuthorizations FK_OpenIddictAuthorizations_OpenIddictApplications_Application~; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OpenIddictAuthorizations"
    ADD CONSTRAINT "FK_OpenIddictAuthorizations_OpenIddictApplications_Application~" FOREIGN KEY ("ApplicationId") REFERENCES public."OpenIddictApplications"("Id");



--
-- Name: OpenIddictTokens FK_OpenIddictTokens_OpenIddictApplications_ApplicationId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OpenIddictTokens"
    ADD CONSTRAINT "FK_OpenIddictTokens_OpenIddictApplications_ApplicationId" FOREIGN KEY ("ApplicationId") REFERENCES public."OpenIddictApplications"("Id");



--
-- Name: OpenIddictTokens FK_OpenIddictTokens_OpenIddictAuthorizations_AuthorizationId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."OpenIddictTokens"
    ADD CONSTRAINT "FK_OpenIddictTokens_OpenIddictAuthorizations_AuthorizationId" FOREIGN KEY ("AuthorizationId") REFERENCES public."OpenIddictAuthorizations"("Id");



--
-- Name: Slides FK_Slides_Stories_StoryId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Slides"
    ADD CONSTRAINT "FK_Slides_Stories_StoryId" FOREIGN KEY ("StoryId") REFERENCES public."Stories"("Id") ON DELETE CASCADE;



--
-- Name: TenantProfileManagers FK_TenantProfileManagers_CustomerUserProfiles_ManagerId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TenantProfileManagers"
    ADD CONSTRAINT "FK_TenantProfileManagers_CustomerUserProfiles_ManagerId" FOREIGN KEY ("ManagerId") REFERENCES public."CustomerUserProfiles"("Id") ON DELETE CASCADE;



--
-- Name: TenantProfileManagers FK_TenantProfileManagers_TenantProfiles_TenantProfileId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TenantProfileManagers"
    ADD CONSTRAINT "FK_TenantProfileManagers_TenantProfiles_TenantProfileId" FOREIGN KEY ("TenantProfileId") REFERENCES public."TenantProfiles"("Id") ON DELETE CASCADE;



--
-- Name: TenantProfiles FK_TenantProfiles_CustomerUserProfiles_ContactUserProfileId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TenantProfiles"
    ADD CONSTRAINT "FK_TenantProfiles_CustomerUserProfiles_ContactUserProfileId" FOREIGN KEY ("ContactUserProfileId") REFERENCES public."CustomerUserProfiles"("Id");



--
-- Name: TenantProfiles FK_TenantProfiles_EmployeeProfiles_ResponsibleManagerId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TenantProfiles"
    ADD CONSTRAINT "FK_TenantProfiles_EmployeeProfiles_ResponsibleManagerId" FOREIGN KEY ("ResponsibleManagerId") REFERENCES public."EmployeeProfiles"("Id");



--
-- Name: TenantProfiles FK_TenantProfiles_Regions_RegionId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TenantProfiles"
    ADD CONSTRAINT "FK_TenantProfiles_Regions_RegionId" FOREIGN KEY ("RegionId") REFERENCES public."Regions"("Id") ON DELETE CASCADE;



--
-- Name: TicketAttachments FK_TicketAttachments_Tickets_TicketId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketAttachments"
    ADD CONSTRAINT "FK_TicketAttachments_Tickets_TicketId" FOREIGN KEY ("TicketId") REFERENCES public."Tickets"("Id") ON DELETE CASCADE;



--
-- Name: TicketAttachments FK_TicketAttachments_UploadedFiles_UploadedFileId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketAttachments"
    ADD CONSTRAINT "FK_TicketAttachments_UploadedFiles_UploadedFileId" FOREIGN KEY ("UploadedFileId") REFERENCES public."UploadedFiles"("Id") ON DELETE CASCADE;



--
-- Name: TicketClientFavorites FK_TicketClientFavorites_CustomerUserProfiles_ClientId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketClientFavorites"
    ADD CONSTRAINT "FK_TicketClientFavorites_CustomerUserProfiles_ClientId" FOREIGN KEY ("ClientId") REFERENCES public."CustomerUserProfiles"("Id") ON DELETE CASCADE;



--
-- Name: TicketClientFavorites FK_TicketClientFavorites_Tickets_TicketId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketClientFavorites"
    ADD CONSTRAINT "FK_TicketClientFavorites_Tickets_TicketId" FOREIGN KEY ("TicketId") REFERENCES public."Tickets"("Id") ON DELETE CASCADE;



--
-- Name: TicketHistoryAttachments FK_TicketHistoryAttachments_TicketHistory_TicketHistoryId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketHistoryAttachments"
    ADD CONSTRAINT "FK_TicketHistoryAttachments_TicketHistory_TicketHistoryId" FOREIGN KEY ("TicketHistoryId") REFERENCES public."TicketHistory"("Id") ON DELETE CASCADE;



--
-- Name: TicketHistoryAttachments FK_TicketHistoryAttachments_UploadedFiles_UploadedFileId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketHistoryAttachments"
    ADD CONSTRAINT "FK_TicketHistoryAttachments_UploadedFiles_UploadedFileId" FOREIGN KEY ("UploadedFileId") REFERENCES public."UploadedFiles"("Id") ON DELETE CASCADE;



--
-- Name: TicketHistory FK_TicketHistory_AbpUsers_CreatorId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketHistory"
    ADD CONSTRAINT "FK_TicketHistory_AbpUsers_CreatorId" FOREIGN KEY ("CreatorId") REFERENCES public."AbpUsers"("Id");



--
-- Name: TicketHistory FK_TicketHistory_TicketStatuses_TicketStatusId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketHistory"
    ADD CONSTRAINT "FK_TicketHistory_TicketStatuses_TicketStatusId" FOREIGN KEY ("TicketStatusId") REFERENCES public."TicketStatuses"("Id") ON DELETE CASCADE;



--
-- Name: TicketHistory FK_TicketHistory_Tickets_TicketId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketHistory"
    ADD CONSTRAINT "FK_TicketHistory_Tickets_TicketId" FOREIGN KEY ("TicketId") REFERENCES public."Tickets"("Id") ON DELETE CASCADE;



--
-- Name: TicketHoursSpentHistories FK_TicketHoursSpentHistories_ConstraintTypes_ConstraintTypeId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketHoursSpentHistories"
    ADD CONSTRAINT "FK_TicketHoursSpentHistories_ConstraintTypes_ConstraintTypeId" FOREIGN KEY ("ConstraintTypeId") REFERENCES public."ConstraintTypes"("Id") ON DELETE CASCADE;



--
-- Name: TicketHoursSpentHistories FK_TicketHoursSpentHistories_TicketHistory_TicketHistoryId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketHoursSpentHistories"
    ADD CONSTRAINT "FK_TicketHoursSpentHistories_TicketHistory_TicketHistoryId" FOREIGN KEY ("TicketHistoryId") REFERENCES public."TicketHistory"("Id") ON DELETE CASCADE;



--
-- Name: TicketMessages FK_TicketMessages_CustomerUserProfiles_CreatorCustomerUserProf~; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketMessages"
    ADD CONSTRAINT "FK_TicketMessages_CustomerUserProfiles_CreatorCustomerUserProf~" FOREIGN KEY ("CreatorCustomerUserProfileId") REFERENCES public."CustomerUserProfiles"("Id") ON DELETE CASCADE;



--
-- Name: TicketMessages FK_TicketMessages_Tickets_TicketId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketMessages"
    ADD CONSTRAINT "FK_TicketMessages_Tickets_TicketId" FOREIGN KEY ("TicketId") REFERENCES public."Tickets"("Id") ON DELETE CASCADE;



--
-- Name: TicketSpecialistFavorites FK_TicketSpecialistFavorites_AbpUsers_SpecialistId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketSpecialistFavorites"
    ADD CONSTRAINT "FK_TicketSpecialistFavorites_AbpUsers_SpecialistId" FOREIGN KEY ("SpecialistId") REFERENCES public."AbpUsers"("Id") ON DELETE CASCADE;



--
-- Name: TicketSpecialistFavorites FK_TicketSpecialistFavorites_CustomerUserProfiles_CustomerUser~; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketSpecialistFavorites"
    ADD CONSTRAINT "FK_TicketSpecialistFavorites_CustomerUserProfiles_CustomerUser~" FOREIGN KEY ("CustomerUserProfileId") REFERENCES public."CustomerUserProfiles"("Id");



--
-- Name: TicketSpecialistFavorites FK_TicketSpecialistFavorites_Tickets_TicketId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketSpecialistFavorites"
    ADD CONSTRAINT "FK_TicketSpecialistFavorites_Tickets_TicketId" FOREIGN KEY ("TicketId") REFERENCES public."Tickets"("Id") ON DELETE CASCADE;



--
-- Name: TicketTags FK_TicketTags_Tags_TagId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketTags"
    ADD CONSTRAINT "FK_TicketTags_Tags_TagId" FOREIGN KEY ("TagId") REFERENCES public."Tags"("Id") ON DELETE CASCADE;



--
-- Name: TicketTags FK_TicketTags_Tickets_TicketId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."TicketTags"
    ADD CONSTRAINT "FK_TicketTags_Tickets_TicketId" FOREIGN KEY ("TicketId") REFERENCES public."Tickets"("Id") ON DELETE CASCADE;



--
-- Name: Tickets FK_Tickets_AbpUsers_CreatorId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "FK_Tickets_AbpUsers_CreatorId" FOREIGN KEY ("CreatorId") REFERENCES public."AbpUsers"("Id");



--
-- Name: Tickets FK_Tickets_Contracts_ContractId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "FK_Tickets_Contracts_ContractId" FOREIGN KEY ("ContractId") REFERENCES public."Contracts"("Id");



--
-- Name: Tickets FK_Tickets_CustomerUserProfiles_CustomerUserProfileId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "FK_Tickets_CustomerUserProfiles_CustomerUserProfileId" FOREIGN KEY ("CustomerUserProfileId") REFERENCES public."CustomerUserProfiles"("Id");



--
-- Name: Tickets FK_Tickets_EmployeeProfiles_ResponsibleId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "FK_Tickets_EmployeeProfiles_ResponsibleId" FOREIGN KEY ("ResponsibleId") REFERENCES public."EmployeeProfiles"("Id");



--
-- Name: Tickets FK_Tickets_TenantProfiles_TenantId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "FK_Tickets_TenantProfiles_TenantId" FOREIGN KEY ("TenantId") REFERENCES public."TenantProfiles"("Id");



--
-- Name: Tickets FK_Tickets_TicketSections_TicketSectionId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "FK_Tickets_TicketSections_TicketSectionId" FOREIGN KEY ("TicketSectionId") REFERENCES public."TicketSections"("Id");



--
-- Name: Tickets FK_Tickets_TicketStatuses_TicketStatusId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "FK_Tickets_TicketStatuses_TicketStatusId" FOREIGN KEY ("TicketStatusId") REFERENCES public."TicketStatuses"("Id") ON DELETE CASCADE;



--
-- Name: Tickets FK_Tickets_TicketTypes_TicketTypeId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."Tickets"
    ADD CONSTRAINT "FK_Tickets_TicketTypes_TicketTypeId" FOREIGN KEY ("TicketTypeId") REFERENCES public."TicketTypes"("Id") ON DELETE CASCADE;



--
-- Name: UserNotifications FK_UserNotifications_AbpUsers_CreatorId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UserNotifications"
    ADD CONSTRAINT "FK_UserNotifications_AbpUsers_CreatorId" FOREIGN KEY ("CreatorId") REFERENCES public."AbpUsers"("Id");



--
-- Name: UserNotifications FK_UserNotifications_AbpUsers_IdentityUserId; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UserNotifications"
    ADD CONSTRAINT "FK_UserNotifications_AbpUsers_IdentityUserId" FOREIGN KEY ("IdentityUserId") REFERENCES public."AbpUsers"("Id") ON DELETE CASCADE;



--
-- Name: UserNotifications FK_UserNotifications_NotificationCategories_NotificationCatego~; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."UserNotifications"
    ADD CONSTRAINT "FK_UserNotifications_NotificationCategories_NotificationCatego~" FOREIGN KEY ("NotificationCategoryId") REFERENCES public."NotificationCategories"("Id");


--
--

-- Last original definition of each PostgreSQL function. Bodies are unchanged apart from line endings.

-- upsert_constraint_monthly_stats_trigger_fn
-- Source: KV.Server/.../Migrations/20231225072529_Updated_ConstraintsTriggers.cs (Up)
create or replace
function upsert_constraint_monthly_stats_trigger_fn()
  returns trigger as
$$
begin
 insert
	into
	public."ContractConstraintsByMonths"
("ContractId",
	"ConstraintTypeId",
	"Year",
	"Month",
	"MaxCount",
	"Sum")
select
	c."Id" as "ContractId",
	new."ConstraintTypeId",
	date_part('year', new."CreationTime") as "Year",
	date_part('month', new."CreationTime") as "Month",
	coalesce(s."Max", 0) as "MaxCount",
	sum(thsp."Spent") as "Sum"
from
	"TicketHoursSpentHistories" as thsp
join "TicketHistory" h on
	h."Id" = thsp."TicketHistoryId"
join "Tickets" t on
	t."Id" = h."TicketId"
join "Contracts" c on
	c."Id" = t."ContractId"
left outer join "ContractSettings" s on
	s."ContractId" = c."Id"
	and s."ConstraintTypeId" = new."ConstraintTypeId"
where
	thsp."ConstraintTypeId" = new."ConstraintTypeId"
	and c."Id" = 
(
	select
		tc."ContractId"
	from
		"TicketHistory" as thc
	join "Tickets" tc on
		tc."Id" = thc."TicketId"
	where
		thc."Id" = new."TicketHistoryId") and date_part('year', thsp."CreationTime") = date_part('year', new."CreationTime") and date_part('month', thsp."CreationTime") = date_part('month', new."CreationTime")
group by c."Id", s."Max"
	on
	conflict on
	constraint "uc_year_month_constrainttypeid"
do
update
set
	"MaxCount" = EXCLUDED."MaxCount",
	"Sum" = EXCLUDED."Sum";

return new;
end;

$$
language 'plpgsql';

-- upsert_monthly_stats_section_counters_trigger_fn
-- Source: KV.Server/.../Migrations/20231225072529_Updated_ConstraintsTriggers.cs (Up)
create or replace
function upsert_monthly_stats_section_counters_trigger_fn()
  returns trigger as
$$
begin
 insert
	into
	public."ContractTicketsByTicketSectionByMonths"
("ContractId",
	"TicketSectionId",
	"Year",
	"Month",
	"Count")
select
	new."ContractId",
	new."TicketSectionId",
	date_part('year', new."CreationTime") as "Year",
	date_part('month', new."CreationTime") as "Month",
	count(t."Id") as "Count"
from
	"Tickets" as t
where
	t."TicketSectionId" = new."TicketSectionId"
	and t."ContractId" = new."ContractId"
	and date_part('year', t."CreationTime") = date_part('year', new."CreationTime") and date_part('month', t."CreationTime") = date_part('month', new."CreationTime")
group by t."TicketSectionId", t."ContractId"
	on
	conflict on
	constraint "uc_year_month_ticketsectionid"
do
update
set
	"Count" = EXCLUDED."Count";

return new;
end;

$$
language 'plpgsql';

-- upsert_monthly_stats_types_counters_trigger_fn
-- Source: KV.Server/.../Migrations/20231225072529_Updated_ConstraintsTriggers.cs (Up)
create or replace
function upsert_monthly_stats_types_counters_trigger_fn()
  returns trigger as
$$
begin
 insert
	into
	public."ContractTicketsByTicketTypeByMonths"
("ContractId",
	"TicketTypeId",
	"Year",
	"Month",
	"Count")
select
	new."ContractId",
	new."TicketTypeId",
	date_part('year', new."CreationTime") as "Year",
	date_part('month', new."CreationTime") as "Month",
	count(t."Id") as "Count"
from
	"Tickets" as t
where
	t."TicketTypeId" = new."TicketTypeId"
	and t."ContractId" = new."ContractId"
	and date_part('year', t."CreationTime") = date_part('year', new."CreationTime") and date_part('month', t."CreationTime") = date_part('month', new."CreationTime")
group by t."TicketTypeId", t."ContractId"
	on
	conflict on
	constraint "uc_year_month_tickettypeid"
do
update
set
	"Count" = EXCLUDED."Count";

return new;
end;

$$
language 'plpgsql';

-- update_ticket_service_packages_trigger_fn
-- Source: KV.Server/.../Migrations/20240119103333_UpgradeToV8.cs (Up)
create or replace
function update_ticket_service_packages_trigger_fn()
  returns trigger as
$$
begin
	new."ServicePackages" = (
	select
		json_agg(res)
	from
		(
		select
			sp."Name",
			sp."Style",
			c."ContractStartDate",
			c."ContractFinishDate"
		from
			"Contracts" c
		join "ContractServicePackages" csp on
			csp."ContractId" = c."Id"
		join "ServicePackages" sp on
			sp."Id" = csp."ServicePackageId"
		where
			c."Id" = new."ContractId"
			and c."IsDeleted" = false
			and c."IsDraft" = false) as res);
return new;
end;

$$
language 'plpgsql';

-- update_contract_service_packages_trigger_fn
-- Source: KV.Server/.../Migrations/20240826092427_TenantProfileContractsServicePackagesTrigger.cs (Up)
CREATE OR REPLACE FUNCTION public.update_contract_service_packages_trigger_fn()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
	update "Contracts" 
	set "ServicePackagesData" = (
	select
		json_agg(res)
	from
		(
		select distinct 
			sp."Name",
			sp."Style",
			csp."ContractStartDate",
			csp."ContractFinishDate"
		from
			"Contracts" c
		join "ContractServicePackages" csp  on
			csp."ContractId" = c."Id"
		join "ServicePackages" sp on
			sp."Id" = csp."ServicePackageId"
		where
			c."Id" = new."ContractId"
			and c."IsDeleted" = false
			and c."IsDraft" = false) as res)
		where "Id" = new."ContractId";
	
	update "TenantProfiles"  
	set "ServicePackagesData" = (
	select
		json_agg(res)
	from
		(
		select distinct 
			sp."Name",
			sp."Style",
			csp."ContractStartDate",
			csp."ContractFinishDate"
		from
			"Contracts" c
		join "ContractServicePackages" csp on
			csp."ContractId" = c."Id"
		join "ServicePackages" sp on
			sp."Id" = csp."ServicePackageId"
		where
			c."TenantId" = (select "TenantId" from "Contracts" where "Id" = new."ContractId")
			and c."IsDeleted" = false
			and c."IsDraft" = false) as res);
return new;
end;

$function$
;

-- update_contract_service_packages_trigger_delete_fn
-- Source: KV.Server/.../Migrations/20240826092427_TenantProfileContractsServicePackagesTrigger.cs (Up)
CREATE OR REPLACE FUNCTION public.update_contract_service_packages_trigger_delete_fn()
 RETURNS trigger
 LANGUAGE plpgsql
AS $function$
begin
	update "Contracts" 
	set "ServicePackagesData" = (
	select
		json_agg(res)
	from
		(
		select distinct 
			sp."Name",
			sp."Style",
			csp."ContractStartDate",
			csp."ContractFinishDate"
		from
			"Contracts" c
		join "ContractServicePackages" csp on
			csp."ContractId" = c."Id"
		join "ServicePackages" sp on
			sp."Id" = csp."ServicePackageId"
		where
			c."Id" = old."ContractId"
			and c."IsDeleted" = false
			and c."IsDraft" = false) as res)
		where "Id" = old."ContractId";
	
	update "TenantProfiles"  
	set "ServicePackagesData" = (
	select
		json_agg(res)
	from
		(
		select distinct 
			sp."Name",
			sp."Style",
			csp."ContractStartDate",
			csp."ContractFinishDate"
		from
			"Contracts" c
		join "ContractServicePackages" csp on
			csp."ContractId" = c."Id"
		join "ServicePackages" sp on
			sp."Id" = csp."ServicePackageId"
		where
			c."TenantId" = (select "TenantId" from "Contracts" where "Id" = old."ContractId")
			and c."IsDeleted" = false
			and c."IsDraft" = false) as res);
return old;
end;

$function$
;

-- Final active triggers, after applying original CREATE/DROP operations in migration order.

-- TicketHoursSpentHistories.upsert_constraint_monthly_stats_trigger
-- Source: KV.Server/.../Migrations/20231225072529_Updated_ConstraintsTriggers.cs (Up)
create trigger upsert_constraint_monthly_stats_trigger
  after
insert or update or delete
	on
	"TicketHoursSpentHistories"
  for each row
  execute procedure upsert_constraint_monthly_stats_trigger_fn();

-- Tickets.upsert_sections_monthly_stats_trigger
-- Source: KV.Server/.../Migrations/20231225072529_Updated_ConstraintsTriggers.cs (Up)
create trigger upsert_sections_monthly_stats_trigger
  after
insert or update or delete
	on
	"Tickets"
  for each row
  execute procedure upsert_monthly_stats_section_counters_trigger_fn();

-- Tickets.upsert_types_monthly_stats_trigger
-- Source: KV.Server/.../Migrations/20231225072529_Updated_ConstraintsTriggers.cs (Up)
create trigger upsert_types_monthly_stats_trigger
  after
insert or update or delete
	on
	"Tickets"
  for each row
  execute procedure upsert_monthly_stats_types_counters_trigger_fn();

-- Tickets.update_ticket_service_packages_trigger
-- Source: KV.Server/.../Migrations/20240119103333_UpgradeToV8.cs (Up)
create trigger update_ticket_service_packages_trigger
  before
insert or update
	on
	"Tickets"
  for each row
  execute procedure 
 update_ticket_service_packages_trigger_fn();

-- ContractServicePackages.update_contract_service_packages_trigger
-- Source: KV.Server/.../Migrations/20240826092427_TenantProfileContractsServicePackagesTrigger.cs (Up)
create trigger update_contract_service_packages_trigger
  after
insert or update
	on
	"ContractServicePackages"
  for each row
  execute procedure 
 update_contract_service_packages_trigger_fn();

-- ContractServicePackages.delete_contract_service_packages_trigger
-- Source: KV.Server/.../Migrations/20240826092427_TenantProfileContractsServicePackagesTrigger.cs (Up)
create trigger delete_contract_service_packages_trigger
  after
delete
	on
	"ContractServicePackages"
  for each row
  execute procedure 
 update_contract_service_packages_trigger_delete_fn();

-- Explicit HasData reference rows from the latest saved model. No customer data or generated account IDs.

INSERT INTO "ConstraintTypes" ("Id", "Name")
VALUES ('5575ad4c-45c3-4bfb-88c1-8d0e3ff6ae65', 'НПА');

INSERT INTO "ConstraintTypes" ("Id", "Name")
VALUES ('5ef7dd65-e63f-4d94-a270-4a2d4c74728e', 'Закупки');

INSERT INTO "ConstraintTypes" ("Id", "Name")
VALUES ('63aa36f1-5185-4d77-9fd8-02f78c062808', 'Торги');

INSERT INTO "ConstraintTypes" ("Id", "Name")
VALUES ('6d562221-4437-48d7-b17c-ba4c21328a86', 'БУХУЧЕТ');

INSERT INTO "ConstraintTypes" ("Id", "Name")
VALUES ('8b1fe2cb-165c-449d-a005-71870f37085b', 'Претензии');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('1736e1b2-3ad6-471f-971f-d2a27f86a417', 'Бухгалтерский учет');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('2736e1b2-3ad6-471f-971f-d2a27f86a417', 'Гражданское законодательство');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('3736e1b2-3ad6-471f-971f-d2a27f86a417', 'Административное законодательство');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('4736e1b2-3ad6-471f-971f-d2a27f86a417', 'Бюджетное законодательство');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('5736e1b2-3ad6-471f-971f-d2a27f86a417', 'Полномочия органов власти(ОМСУ)');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('6736e1b2-3ad6-471f-971f-d2a27f86a417', 'Трудовое законодательство');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('7736e1b2-3ad6-471f-971f-d2a27f86a417', 'Земельное законодательство');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('8736e1b2-3ad6-471f-971f-d2a27f86a417', 'Муниципальное имущество');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('9736e1b2-3ad6-471f-971f-d2a27f86a417', 'Закупки(44 - ФЗ, 223 - ФЗ)');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('a036e1b2-3ad6-471f-971f-d2a27f86a417', 'Налоговое законодательство');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('b136e1b2-3ad6-471f-971f-d2a27f86a417', 'Противодействие коррупции');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('c236e1b2-3ad6-471f-971f-d2a27f86a417', 'Гражданский / Арбитражный процесс, КАС');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('d336e1b2-3ad6-471f-971f-d2a27f86a417', 'Торги(Аренда, Продажа, Отбор УК)');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('e736e1b2-3ad6-471f-971f-d2a27f86a417', 'Антимонопольное законодательство');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('f736e1b2-3ad6-471f-971f-d2a27f86a417', 'Гражданская / Муниципальная служба');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('fa36e1b2-3ad6-471f-971f-d2a27f86a417', 'НТО');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('fb36e1b2-3ad6-471f-971f-d2a27f86a417', 'Корпоративное право');

INSERT INTO "TicketSections" ("Id", "Name")
VALUES ('fc36e1b2-3ad6-471f-971f-d2a27f86a417', 'Иное');

INSERT INTO "TicketTypes" ("Id", "Name", "SLATime")
VALUES ('1736e1b2-3ad6-471f-971f-d2a27f86a416', 'Размещение', INTERVAL '7 00:00:00');

INSERT INTO "TicketTypes" ("Id", "Name", "SLATime")
VALUES ('2736e1b2-3ad6-471f-971f-d2a27f86a416', 'Разработка', INTERVAL '7 00:00:00');

INSERT INTO "TicketTypes" ("Id", "Name", "SLATime")
VALUES ('3736e1b2-3ad6-471f-971f-d2a27f86a416', 'Сайт', INTERVAL '2 00:00:00');

INSERT INTO "TicketTypes" ("Id", "Name", "SLATime")
VALUES ('4736e1b2-3ad6-471f-971f-d2a27f86a416', 'ИТ', INTERVAL '2 00:00:00');

INSERT INTO "TicketTypes" ("Id", "Name", "SLATime")
VALUES ('a736e1b2-3ad6-471f-971f-d2a27f86a416', 'Устная', INTERVAL '2 00:00:00');

INSERT INTO "TicketTypes" ("Id", "Name", "SLATime")
VALUES ('a736e1b2-3ad6-471f-971f-d2a27f86a417', 'Письменная', INTERVAL '2 00:00:00');

-- Additive infrastructure only. The public legacy schema remains unchanged.
SELECT pg_advisory_xact_lock(740051, 1);
DO $$ BEGIN
  IF to_regclass('public."AbpUsers"') IS NULL THEN
    RAISE EXCEPTION 'Apply database/init.sql first';
  END IF;
END $$;
CREATE SCHEMA IF NOT EXISTS backend;
CREATE TABLE IF NOT EXISTS backend.schema_migrations (
  name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS backend.auth_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public."AbpUsers" ("Id") ON DELETE CASCADE,
  tenant_id uuid,
  security_stamp text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz
);
CREATE INDEX IF NOT EXISTS auth_sessions_user_id_idx ON backend.auth_sessions (user_id);
CREATE INDEX IF NOT EXISTS auth_sessions_expires_at_idx ON backend.auth_sessions (expires_at);
CREATE TABLE IF NOT EXISTS backend.login_limits (
  key_hash text PRIMARY KEY, window_start timestamptz NOT NULL, attempts integer NOT NULL
);

INSERT INTO backend.schema_migrations (name, sha256) VALUES ('001_auth.sql', '8a1ac3bde9f5d3c6ed06d46da6eb3e1fbbb6c88d035bd9bd60dfc2192545105b');
COMMIT;
