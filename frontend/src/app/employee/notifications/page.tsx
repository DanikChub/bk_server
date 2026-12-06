import { NotificationsPage } from "@/views/notifications/ui/notifications-page";
import { notificationInitialStateFromSearchParams } from "@/entities/notification/model/notifications";
type SearchParams = Record<string, string | string[] | undefined>;
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  return <NotificationsPage initialState={notificationInitialStateFromSearchParams(await searchParams)} />;
}
