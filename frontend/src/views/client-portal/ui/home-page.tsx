"use client";
/* eslint-disable @next/next/no-img-element */
import { PortalState, usePortal } from "@/entities/client-portal/model/portal-provider";
import { PortalLink, usePortalDesign } from "@/shared/lib/client-design";
import { NewsStories, ServiceStories } from './story-carousels';

export function ClientHomePage() {
  const { data } = usePortal();
  const design = usePortalDesign();
  const adapted = design === "adapted";
  return <PortalState>{data && <div className={`portal-home${design === "new" ? " new-dashboard" : ""}`} data-figma-node={adapted ? "2:6167" : "106:15389"}>
    <div className="portal-home-left"><NewsStories/>
      <div className="portal-app-tiles"><PortalLink href="/client/library?category=calculators">Калькуляторы</PortalLink>{design !== "new" && <PortalLink href="/client/library?category=classifiers">Классификаторы</PortalLink>}{design !== "original" && <PortalLink href="/client/library?category=references">Справки</PortalLink>}<PortalLink href="/client/calendar">Мой календарь</PortalLink></div>
      <section className="portal-news">
        <h2>Главное:</h2>
        <div>
          {data.contentError && data.content.news.length === 0 && (
            <p className="portal-empty" role="status">Новости временно недоступны.</p>
          )}
          <ul>{data.content.news.map(news => <li key={news.id}><a href={news.url??"https://bk.kv34.ru/news"} target="_blank" rel="noreferrer">{news.title}</a></li>)}</ul>
          <a href="https://bk.kv34.ru/news" target="_blank" rel="noreferrer" className="portal-muted-link">Читать все новости</a>
        </div>
      </section>
    </div>
    <div className="portal-home-right">
      <ServiceStories/>
      <section className="portal-library-preview">
        <h2>Библиотека консультаций:</h2>
        {data.contentError && data.content.articles.length === 0 && (
          <div className="portal-empty">
            <p role="status">{data.contentError}</p>
            <PortalLink href="/client/library" className="portal-accent-link">Открыть библиотеку консультаций</PortalLink>
          </div>
        )}
        <ul>{data.content.articles.map(article => <li key={article.id}><img src={`/design/client/${article.icon}`} width={57} height={59} alt="" /><a href={article.url??"https://bk.kv34.ru/"} target="_blank" rel="noreferrer">{article.title}</a></li>)}</ul>
      </section>
    </div>
  </div>}</PortalState>;
}
