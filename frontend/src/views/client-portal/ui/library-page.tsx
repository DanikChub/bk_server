"use client";
import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { PortalState, usePortal } from "@/entities/client-portal/model/portal-provider";
import { PortalLink } from "@/shared/lib/client-design";
export function ClientLibraryPage() {
  const { data } = usePortal(); const params = useSearchParams(); const [query, setQuery] = useState(""); const id = params.get("article");
  const rows = [...(params.get("category") === "news" ? [] : data?.content.articles ?? []), ...(data?.content.news ?? [])].filter(item => (!id || item.id === id) && item.title.toLowerCase().includes(query.toLowerCase()));
  const category=params.get("category"); const libraryUrl=category==="news"?"https://bk.kv34.ru/news":process.env.NEXT_PUBLIC_DATA_MODE==="demo"?"https://bk.kv34.ru/":"/api/library";
  const contentError = data?.contentErrors?.[category === "news" ? "news" : "articles"];
  return <PortalState><section className="portal-library-page"><h1>{category === "news" ? "Новости" : "Библиотека консультаций"}</h1><p><a className="portal-accent-link" href={libraryUrl} target="_blank" rel="noreferrer">Открыть {category === "news" ? "все новости" : "библиотеку консультаций"}</a></p>{contentError && <p role="status">{contentError}</p>}{id ? <PortalLink href="/client/library" className="portal-accent-link">← Все материалы</PortalLink> : <label className="portal-search"><span className="sr-only">Поиск материалов</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="Поиск материалов" /></label>}{rows.map(item => <article key={item.id}><h2><a href={item.url??libraryUrl} target="_blank" rel="noreferrer">{item.title}</a></h2>{id && item.body && <p>{item.body}</p>}</article>)}{!contentError && !rows.length && <p className="portal-empty">Материалы не найдены.</p>}</section></PortalState>;
}
