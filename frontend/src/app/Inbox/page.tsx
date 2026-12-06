import { redirect } from "next/navigation";
import { loadSession } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { openNotification } from "@/server/modules/notification-redirect";

export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const query = await searchParams;
  let session;
  try {
    session = await loadSession();
  } catch (error) {
    if (!(error instanceof AppError) || error.status !== 401) throw error;
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (typeof value === "string") params.set(key, value);
    }
    const returnTo = `/Inbox${params.size ? `?${params}` : ""}`;
    redirect(`/client/login?returnTo=${encodeURIComponent(returnTo)}`);
  }

  const handler = query.handler;
  const id = query.id;
  if (
    typeof handler === "string" &&
    handler.toLowerCase() === "redirect" &&
    typeof id === "string"
  ) {
    redirect(await openNotification(session, id));
  }
  const destination = session.tenantId ? "/client/notifications" : "/notifications";
  const filters = new URLSearchParams();
  const statusId = typeof query.status === "string" ? query.status : "";
  if (/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(statusId)) filters.set("statusId", statusId);
  else filters.set("status", "unread");
  const categoryId = typeof query.category === "string" ? query.category : "";
  if (categoryId) filters.set("categoryId", categoryId);
  const title = typeof query.title === "string" ? query.title : "";
  if (title) filters.set("title", title);
  const skipPage = typeof query.skipPage === "string" ? Number(query.skipPage) : 0;
  if (Number.isSafeInteger(skipPage) && skipPage > 0) filters.set("skipPage", String(skipPage));
  redirect(`${destination}?${filters}`);
}
