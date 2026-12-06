import "server-only";
import { one, transaction } from "../db";
import { scopeTicket, type Session } from "../auth/session";
import { notificationRedirectDestination } from "@/entities/notification/model/notifications";

export async function openNotification(session: Session, id: string) {
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
    return session.tenantId ? "/client/notifications" : "/notifications";

  return transaction(async (db) => {
    const notification = await one(
      `SELECT "Url","Seen" FROM "UserNotifications" WHERE "Id"=$1 AND "IdentityUserId"=$2 FOR UPDATE`,
      [id, session.userId],
      db,
    );
    if (!notification) return session.tenantId ? "/client/notifications" : "/notifications";
    const rawUrl = String(notification.Url ?? "");
    let destination = notificationRedirectDestination(rawUrl, Boolean(session.tenantId));
    const clientTicket = session.tenantId
      ? /^\/client\/ticket\?[^#]*\bid=([1-9]\d*)(?:&[^#]*)?(?:#messages)?$/i.exec(rawUrl)
      : null;
    if (clientTicket?.[1]) {
      try {
        await scopeTicket(session, clientTicket[1], db);
      } catch {
        destination = "/client/notifications";
      }
    }
    if (!notification.Seen) {
      await db.query(
        `UPDATE "UserNotifications" SET "Seen"=now(),"LastModificationTime"=now(),"LastModifierId"=$2 WHERE "Id"=$1 AND "IdentityUserId"=$2 AND "Seen" IS NULL`,
        [id, session.userId],
      );
    }
    return destination;
  });
}
