"use client";
/* eslint-disable @next/next/no-img-element */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { PortalProvider, usePortal } from "@/entities/client-portal/model/portal-provider";
import { PortalDesignContext, PortalLink, useDesignParam } from "@/shared/lib/client-design";
import {NewDesignIcon} from '@/shared/ui/design-icon/new-design-icon';
import { portalGlobalNavigationCounts } from '@/entities/client-portal/model/ticket-counts';
const asset = "/design/client/";
function subscribeMobile(callback: () => void) { const media = window.matchMedia("(max-width:700px)"); media.addEventListener("change", callback); return () => media.removeEventListener("change", callback); }
function mobileSnapshot() { return window.matchMedia("(max-width:700px)").matches; }
function serverSnapshot() { return false; }
const links = [["Главная", "/client", "457bc.svg", "new"], ["Задать вопрос", "/client/question", "318c4.svg", "client"], ["Мои заявки", "/client/tickets", "d15da.svg", "client"], ["Мой календарь", "/client/calendar", "28c7d.svg", "new"], ["Профиль", "/client/profile", "b5b13.svg", "client"], ["Библиотека консультаций", "/client/library", "0de97.svg", "new"], ["О программе", "/client/about", "845d1.svg", "new"]] as const;
export function ClientShell({ children }: { children: ReactNode }) { const design = useDesignParam(),path=usePathname(); return <PortalDesignContext.Provider value={design}><PortalProvider loadContent={path==='/client'||path==='/client/library'}><ClientFrame key={path}>{children}</ClientFrame></PortalProvider></PortalDesignContext.Provider>; }
function ClientFrame({ children }: { children: ReactNode }) {
  const router=useRouter(); const path = usePathname(); const design = useDesignParam(); const { data, clear } = usePortal(); const [collapsed, setCollapsed] = useState(false); const [mobileOpen, setMobileOpen] = useState(false); const mobile = useSyncExternalStore(subscribeMobile, mobileSnapshot, serverSnapshot);
  const navigationCounts = portalGlobalNavigationCounts(data?.tickets ?? [], data?.events.length ?? 0, data?.ticketNavigationCounts);
  const publicAuthPage = ["/client/login","/client/forgot-password","/client/reset-password"].includes(path);
  const demo = process.env.NEXT_PUBLIC_DATA_MODE === "demo";
  const [authPath, setAuthPath] = useState<string | null>(null);
  useEffect(() => {
    if (publicAuthPage || demo) return;
    let active = true;
    fetch("/api/auth/session", { cache: "no-store" }).then(response => {
      if (!active) return;
      if (response.status === 401) {
        const returnTo = `${path}${window.location.search}`;
        router.replace(`/client/login?returnTo=${encodeURIComponent(returnTo)}`);
        return;
      }
      setAuthPath(path);
    }).catch(() => { if (active) setAuthPath(path); });
    return () => { active = false; };
  }, [demo, path, publicAuthPage, router]);
  if (publicAuthPage) return <div className={`portal portal--${design}`}>{children}</div>;
  if (!demo && authPath !== path) return <div className={`portal portal--${design}`}><main className="portal-content"><div className="panel" role="status">Проверка входа…</div></main></div>;
  return <div className={`portal portal--${design} ${collapsed ? "portal--collapsed" : ""} ${mobileOpen ? "portal--mobile-open" : ""}`}>
    <aside id="client-sidebar" className="portal-sidebar" aria-label="Кабинет клиента" inert={mobile && !mobileOpen}><PortalLink href="/client/profile" className="portal-identity"><span className="portal-avatar has-photo"><img src={data?.profile.avatarUrl ?? `${asset}33eed.png`} width={36} height={46} alt="" /></span><strong>{data?.profile.name ?? "Пользователь"}</strong></PortalLink><nav>{links.map(([title, href, icon, directory]) => { const count=href==='/client/tickets'?navigationCounts.tickets:href==='/client/calendar'?navigationCounts.calendar:0; return <PortalLink key={href} href={href} onClick={() => setMobileOpen(false)} className={`portal-nav-link ${path === href ? "is-active" : ""}`} aria-current={path === href ? "page" : undefined} title={title}><NewDesignIcon file={icon} directory={directory}/><span>{title}</span>{count>0&&<span className={`portal-nav-badge ${href==='/client/calendar'?'portal-nav-badge--calendar':''}`}>{count}</span>}</PortalLink>;})}{process.env.NEXT_PUBLIC_DATA_MODE !== 'demo' && <PortalLink href="/client/security" onClick={() => setMobileOpen(false)} className={`portal-nav-link ${path === '/client/security' ? 'is-active' : ''}`} aria-current={path === '/client/security' ? 'page' : undefined} title="Безопасность"><ShieldCheck size={18}/><span>Безопасность</span></PortalLink>}</nav><footer><a href="tel:88005505690" className="portal-hotline"><img src={`${asset}cc5b5.png`} width={29} height={29} alt="" /><span>Горячая линия<br />8 800 550 5690</span></a><a href="https://консалтинг-волга.рф" target="_blank" rel="noreferrer">консалтинг-волга.рф</a></footer></aside>
    <button className="portal-backdrop" aria-label="Закрыть меню" onClick={() => setMobileOpen(false)} />
    <div className="portal-main"><header className="portal-topbar"><button className="portal-menu-toggle" onClick={() => { setCollapsed(v => !v); setMobileOpen(v => !v); }} aria-label="Переключить меню" aria-controls="client-sidebar" aria-expanded={mobile ? mobileOpen : !collapsed}><NewDesignIcon file="5d127.svg"/></button>{process.env.NEXT_PUBLIC_DATA_MODE==='demo'&&<div className="portal-review-tools"><Link href="/screens">Все экраны</Link><label><span className="sr-only">Версия дизайна</span><select aria-label="Версия дизайна" value={design} onChange={e => { const url = new URL(window.location.href); url.searchParams.set("design", e.target.value); window.location.assign(url.pathname + url.search); }}><option value="original">Наша версия</option><option value="adapted">Адаптированная</option><option value="new">NEW Figma</option></select></label><Link href="/tickets">Кабинет сотрудника</Link></div>}{data&&<span className="portal-greeting">Здравствуйте, {data.profile.name}!</span>}<PortalLink className="portal-logout" href="/client/login" onClick={async e => { if(process.env.NEXT_PUBLIC_DATA_MODE !== "demo"){ e.preventDefault(); clear(); const response=await fetch("/api/auth/logout",{method:"POST"}); const result=await response.json(); window.location.assign(result.logoutUrl||"/client/login"); } }}><NewDesignIcon file="d8478.svg"/>Выйти</PortalLink></header><main className="portal-content">{children}</main>{process.env.NEXT_PUBLIC_DATA_MODE === "demo" && <p className="portal-demo-caption">Демонстрационные данные</p>}</div>
  </div>;
}
