export type PortalProfile = {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  middleName: string;
  position: string;
  phone: string;
  email: string;
  birthDate: string;
  avatarUrl?: string;
  organization: {
    name: string;
    address: string;
    inn: string;
    kpp: string;
    active: boolean;
  };
  colleagues: { id: string; name: string; lastSeenAt?: string | null }[];
};
export type PortalAttachment = {
  id: string;
  name: string;
  size: number;
  type: string;
};
export type PortalMessage = {
  id: string;
  author: string;
  text: string;
  createdAt: string;
  attachments: PortalAttachment[];
  kind?: "client" | "reply" | "event";
  creatorId?: string;
  read?: boolean;
  readByClient?: boolean;
};
export type PortalTicket = {
  id: string;
  readByClient?: boolean;
  ticketStatusId?: string;
  subject: string;
  description: string;
  status:
    | "Черновик"
    | "Новая"
    | "В работе"
    | "Требует уточнения"
    | "Закрыта"
    | "Возобновленная"
    | "Ожидание ответа";
  section: string;
  createdAt: string;
  specialist: string;
  favorite: boolean;
  rating: number | null;
  ratingComment?: string | null;
  attachments: PortalAttachment[];
  messages: PortalMessage[];
  ticketTypeId?: string;
  ticketSectionId?: string | null;
  contractId?: string | null;
  updatedAt?: string;
  dueDate?: string;
  type?: string;
  authorName?: string;
  specialistJob?: string;
  specialistPhone?: string;
  specialistAvatarUrl?: string;
  packages?: string[];
  packageIds?: string[];
};
export type PortalTicketConversation = Pick<
  PortalTicket,
  "attachments" | "messages"
>;
// The legacy RatingModal preselects 1.0 when the ticket has never been rated.
export const initialTicketRatingDraft = (rating: number | null): number =>
  rating ?? 1;
export type PortalContract = {
  id: string;
  number: string;
  statusTitle: string;
  package: string;
  startsAt: string;
  endsAt: string;
  progress: number;
  active: boolean;
  packages?: string[];
  months: {
    month: string;
    limits: { title: string; total: number; used: number }[];
  }[];
};
export type PortalEvent = {
  ticketId?: string;
  id: string;
  date: string;
  title: string;
  completed: boolean;
  important: boolean;
};
export type CreatePortalEvent = {
  title: string;
  description: string;
  eventDate: string;
};
export type PortalCalendarSummary = {
  countDays: number;
  countWorkdays: number;
  countWeekends: number;
  countHolidays: number;
};
export type PortalCalendarData = {
  events: PortalEvent[];
  summary: PortalCalendarSummary;
};
export type PortalContent = {
  news: { id: string; title: string; body: string; url?: string }[];
  articles: {
    id: string;
    title: string;
    body: string;
    icon: string;
    url?: string;
  }[];
};
export type PortalCatalogItem = { id: string; name: string };
export type PortalServicePackage = {
  id: string;
  name: string;
  active: boolean;
};
export type PortalTicketContract = {
  id: string;
  number: string;
  startsAt: string;
  endsAt: string;
  packages?: string[];
};
export type PortalSnapshot = {
  profile: PortalProfile;
  tickets: PortalTicket[];
  servicePackages: PortalServicePackage[];
  ticketNavigationCounts?: {
    my: number;
    favorites: number;
    byStatus: Record<string, number>;
  };
  contracts: PortalContract[];
  ticketTypes: PortalCatalogItem[];
  ticketSections: PortalCatalogItem[];
  ticketContracts: PortalTicketContract[];
  ticketEditContractId?: string | null;
  draftContractsExpired?: boolean;
  events: PortalEvent[];
  content: PortalContent;
  contentErrors?: Partial<Record<"articles" | "news", string>>;
};
export type SaveQuestion = {
  id?: string;
  subject: string;
  description: string;
  ticketTypeId: string;
  ticketSectionId: string | null;
  contractId: string | null;
  draft: boolean;
  files: File[];
  existingAttachments: PortalAttachment[];
};

// UI contract. A Nest HTTP adapter can implement this without changing the views.
// The server must derive identity, organization and permissions from its session.
export interface PortalRepository {
  load(
    signal?: AbortSignal,
    options?: { includeContent?: boolean },
  ): Promise<PortalSnapshot>;
  loadCalendar(
    month: string,
    signal?: AbortSignal,
  ): Promise<PortalCalendarData>;
  loadTicketConversation(
    ticketId: string,
    signal?: AbortSignal,
  ): Promise<PortalTicketConversation>;
  saveQuestion(input: SaveQuestion): Promise<PortalTicket>;
  reply(ticketId: string, text: string, files: File[]): Promise<PortalTicket>;
  setFavorite(ticketId: string, favorite: boolean): Promise<PortalTicket>;
  rate(
    ticketId: string,
    rating: number,
    comment?: string,
  ): Promise<PortalTicket>;
  updateProfile(
    input: Pick<
      PortalProfile,
      | "firstName"
      | "lastName"
      | "middleName"
      | "position"
      | "phone"
      | "email"
      | "birthDate"
    >,
  ): Promise<PortalProfile>;
  updateAvatar(file: File): Promise<PortalProfile>;
  createEvent(input: CreatePortalEvent): Promise<PortalEvent>;
  setEventCompleted(id: string, completed: boolean): Promise<PortalEvent>;
  requestRenewal(
    contractId: string,
    comment: string,
    files: File[],
  ): Promise<void>;
  downloadAttachment(id: string): Promise<Blob>;
}
