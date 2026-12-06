"use client";
/* eslint-disable @next/next/no-img-element */
import { PortalLink, usePortalDesign } from "@/shared/lib/client-design";

export function ClientLoginPage({ error, returnTo }: { error: string | null; returnTo: string | null }) {
  const adapted = usePortalDesign() === "adapted";
  const loginUrl = `/api/auth/oidc/start${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ""}`;

  return <main className="portal-login"><form action={loginUrl} method="get">
    <h1><img src={`/design/client/${adapted ? "0252a.png" : "52de5.png"}`} width={30} height={30} alt="" />ИПС Консалтинг</h1>
    <p>Войдите в личный кабинет через защищённую учётную запись.</p>
    <button className="primary-button" type="submit">Войти</button>
    <PortalLink href="/client/forgot-password">Забыли пароль?</PortalLink>
    <p>Для регистрации свяжитесь с нами по телефону <a href="tel:88005505690">8 800 550 5690</a></p>
    {error === "oidc" && <p role="alert" className="portal-error">Не удалось выполнить вход. Попробуйте ещё раз или обратитесь в поддержку.</p>}
    {process.env.NEXT_PUBLIC_DATA_MODE === "demo" && <PortalLink className="portal-login-demo" href="/client">Открыть демонстрационный кабинет</PortalLink>}
  </form></main>;
}
