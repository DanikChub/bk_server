import type { NotificationCategory, UserNotification } from "./notifications";

// The deployed categories are database records; these are review fixtures only.
export const notificationCategories: NotificationCategory[] = [
  { id: "employee-message", name: "Сообщения от сотрудника", color: "#1ab394" },
  { id: "client-message", name: "Сообщения от клиента", color: "#23c6c8" },
  { id: "answer-rating", name: "Оценка ответа", color: "#f8ac59" },
];
const ids = [128569, 128548, 128527, 1842, 1841, 1838, 128541, 128520, 128513, 128506, 128499, 1829];
export const demoNotifications: UserNotification[] = ["demo-morozov", "demo-makarovsky"].flatMap(identityUserId =>
  ids.map((ticketId, index) => ({
    id: `${identityUserId}-${index + 1}`, identityUserId,
    title: index === 0 ? `написал вам сообщение в заявке ${ticketId}` : index === 1 ? `добавил комментарий в заявке ${ticketId}` : index === 4 ? `оценила ответ по заявке ${ticketId}` : index % 3 === 0 ? `Напоминание по заявке ${ticketId}` : index % 3 === 1 ? `Заявка ${ticketId} назначена специалисту` : "Обновлена библиотека консультаций",
    url: index % 3 === 2 ? null : `/tickets/${index === 1 ? "detailsMessage/" : "details/"}${ticketId}`,
    categoryId: index === 0 ? "employee-message" : index === 1 ? "client-message" : index === 4 ? "answer-rating" : notificationCategories[index % 3].id,
    categoryName: notificationCategories.find(category => category.id === (index === 0 ? "employee-message" : index === 1 ? "client-message" : index === 4 ? "answer-rating" : notificationCategories[index % 3].id))?.name,
    creatorName: index === 1 || index === 4 ? "Линькова Евгения" : "Макаровский Вадим",
    ...(index === 4 ? { rating: 5, ratingComment: "Очень приятно с вами работать, тогда" } : {}),
    createdAt: `2026-10-${String(6 - Math.floor(index / 3)).padStart(2, "0")}T${String(10 - index % 3).padStart(2, "0")}:30:00+03:00`,
    seen: index < 2 ? null : "2026-10-06T00:00:00Z",
  }))
) .concat([165593, 165591, 165565, 165564].map((ticketId, index) => ({
  id: `demo-client-graf-${index + 1}`,
  identityUserId: "demo-client-graf",
  title: index === 0 ? `Ответ по заявке ${ticketId}` : `Обновление по заявке ${ticketId}`,
  url: `/client/ticket?id=${ticketId}${index === 0 ? "#messages" : ""}`,
  categoryId: "employee-message",
  categoryName: "Сообщения от сотрудника",
  creatorName: "Макаровский Вадим",
  createdAt: `2026-10-${String(6 - index).padStart(2, "0")}T10:30:00+03:00`,
  seen: index < 2 ? null : "2026-10-06T00:00:00Z",
})));
