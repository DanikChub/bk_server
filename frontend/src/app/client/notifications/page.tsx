import { ClientNotificationsPage } from "@/views/notifications/ui/notifications-page";
import { notificationInitialStateFromSearchParams } from "@/entities/notification/model/notifications";
type SearchParams = Record<string, string | string[] | undefined>;

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <ClientNotificationsPage initialState={notificationInitialStateFromSearchParams(await searchParams)} />;
}
