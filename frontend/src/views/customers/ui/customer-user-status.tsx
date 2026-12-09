/* eslint-disable @next/next/no-img-element */
import "./customer-user-status.css";

export function CustomerUserStatus({ active, userName }: { active: unknown; userName?: unknown }) {
  if (active === false) {
    return <img src="/design/new/customer-user-inactive.svg" alt="Заблокирован" width={17} height={17} />;
  }
  if (active === true && typeof userName === "string" && userName.trim()) {
    return <img src="/design/new/customer-user-active.svg" alt="Активен" width={17} height={17} />;
  }
  return <span className="customer-user-status-unconfigured" role="img" aria-label="Личный кабинет не настроен" />;
}
