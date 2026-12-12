"use client";
/* eslint-disable @next/next/no-img-element */
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { useRouter,usePathname } from 'next/navigation';
import { useApi } from './live-staff';
import { NewDesignIcon } from '@/shared/ui/design-icon/new-design-icon';
import { NewsStories, ServiceStories } from '@/views/client-portal/ui/story-carousels';
type Identity={userName:string;tenantId:string|null;roles:string[];permissions:string[]};
type Profile={user:Record<string,unknown>;profile:Record<string,unknown>|null};
const displayName=(value:Profile|null)=>[value?.profile?.FirstName??value?.user.Name,value?.profile?.LastName??value?.user.Surname].filter(Boolean).join(' ');
export function LiveHeader({collapsed,onToggleMenu}:{collapsed:boolean;onToggleMenu:()=>void}){
  const me=useApi<Identity>('me'),profile=useApi<Profile>('profile'),count=useApi<{totalCount:number}>('notifications/count'),router=useRouter(),employee=usePathname().startsWith('/employee/');
  return <header className="topbar"><button type="button" className="sidebar-toggle live-sidebar-toggle" onClick={onToggleMenu} aria-controls="app-sidebar" aria-expanded={!collapsed} aria-label={collapsed?'Открыть меню':'Свернуть меню'}><NewDesignIcon file="5d127.svg"/></button><div className="topbar-actions"><span className="topbar-greeting">{me.data?`Здравствуйте, ${displayName(profile.data)||me.data.userName}!`:''}</span><Link href={employee?"/employee/notifications":"/notifications"} className="notification" aria-label="Уведомления"><NewDesignIcon file="810cb.svg"/>{Boolean(count.data?.totalCount)&&<span>{count.data!.totalCount}</span>}</Link>{me.data?<button className="logout-button" onClick={async()=>{await fetch('/api/auth/logout',{method:'POST'});router.replace('/client/login');router.refresh();}}><NewDesignIcon file="d8478.svg"/>Выйти</button>:<Link href="/client/login">Войти</Link>}</div></header>;
}
export function LiveSidebar({collapsed,hidden,onNavigate,onExpand}:{collapsed:boolean;hidden:boolean;onNavigate:()=>void;onExpand?:()=>void}){
  const me=useApi<Identity>('me'),profile=useApi<Profile>('profile'),pathname=usePathname(),admin=me.data?.roles.includes('admin')&&!me.data?.tenantId;
  const can=(permission:string)=>!permission||Boolean(admin)||Boolean(me.data?.permissions.includes(permission));
  const employee=pathname.startsWith('/employee/');
  const links=[['Главная','/','457bc.svg',''],['Заявки',employee?'/employee/tickets':'/tickets','e3376.svg','Ticket.Get'],['Клиенты','/customers','a238a.svg','CustomerManagement.Get'],['Договоры','/contracts','8a8d1.svg','Contract.Get']];
  const administration=[['Пользователи','/users','UserManagement.Get'],['Сотрудники','/employees','EmployeeProfileManagement.Get'],['Профили тенантов','/tenants','TenantProfileManagement.Get'],['Роли и права','/roles','AbpIdentity.Roles'],['Календарь','/calendar','Calendar.Create'],['Шаблоны ответов','/answer-templates','AnswerTemplate.Get'],['Разделы заявок','/ticket-sections','TicketSection.Get'],['Статусы договоров','/contract-statuses','ContractStatus.Get'],['Пакеты услуг','/service-packages','ContractStatus.Get'],['Истории','/stories','StoriesManagement.Get']].filter(([title, ,permission])=>title==='Календарь'?can('Calendar.Create')||can('Event.Get'):can(permission));
  const active=(path:string)=>path==='/'?pathname==='/':pathname===path||pathname.startsWith(path+'/');
  const administrationActive=administration.some(([,path])=>active(path));
  const person=profile.data?.profile,full=person?[person.LastName,person.FirstName,person.MiddleName].filter(Boolean).join(' '):me.data?.userName??'Личный кабинет';
  return <aside className="sidebar live-staff-sidebar" aria-label="Основная навигация" id="app-sidebar" inert={hidden}><div className="sidebar-profile"><span className="live-sidebar-avatar">{person?.UserAvatarFileId?<img src="/api/v1/profile/avatar" alt="" width={48} height={48}/>:<span>{full.slice(0,1).toUpperCase()}</span>}</span><strong>{full}</strong></div><nav className="sidebar-nav">{links.filter(([, , ,permission])=>can(permission)).map(([title,path,icon])=><Link href={path} key={path} onClick={onNavigate} title={collapsed?title:undefined} aria-label={title} aria-current={active(path)?'page':undefined} className={`sidebar-link ${active(path)?'sidebar-link--active':''}`}><NewDesignIcon className="design-icon" file={icon}/><span>{title}</span></Link>)}<Link href="/security" onClick={onNavigate} title={collapsed?"Безопасность":undefined} aria-label="Безопасность" aria-current={active('/security')?'page':undefined} className={`sidebar-link ${active('/security')?'sidebar-link--active':''}`}><ShieldCheck className="design-icon"/><span>Безопасность</span></Link>{administration.length>0&&<details className={`sidebar-administration ${administrationActive?'sidebar-administration--active':''}`} open={administrationActive || undefined}><summary className="sidebar-link" aria-label="Администрирование" onClick={event=>{if(collapsed&&onExpand){event.preventDefault();const details=event.currentTarget.closest('details');if(details)details.open=true;onExpand();}}}><NewDesignIcon className="design-icon" file="89db5.svg"/><span>Администрирование</span><span className="sidebar-chevron" aria-hidden="true"><NewDesignIcon file="51e1e.svg"/></span></summary><div className="sidebar-submenu">{administration.map(([title,path])=><Link href={path} key={path} onClick={onNavigate} aria-current={active(path)?'page':undefined}>{title}</Link>)}</div></details>}<a className="sidebar-link" href="https://bk.kv34.ru/" aria-label="Библиотека консультаций" target="_blank" rel="noreferrer"><NewDesignIcon className="design-icon" file="0de97.svg"/><span>Библиотека консультаций</span></a><Link href="/about" aria-label="О программе" className="sidebar-link" onClick={onNavigate}><NewDesignIcon className="design-icon" file="845d1.svg"/><span>О программе</span></Link></nav><footer className="sidebar-footer"><a href="tel:88005505690" className="sidebar-hotline"><img src="/design/client/cc5b5.png" alt="" width={29} height={29}/><span>Горячая линия<br/>8 800 550 5690</span></a><a className="sidebar-website" href="https://консалтинг-волга.рф" target="_blank" rel="noreferrer">консалтинг-волга.рф</a></footer></aside>;
}
const libraryUrl = 'https://bk.kv34.ru/';
const articleIcons = ['a9517.png', '6fc9d.png', 'a9517.png', '7952f.png', '62246.png'];

function contentFields(item: Record<string, unknown>) {
  const fields = item.attributes && typeof item.attributes === 'object'
    ? item.attributes as Record<string, unknown>
    : item;
  const slug = fields.slug ?? fields.Slug;
  const path = typeof slug === 'string' ? slug.split('/').filter(Boolean).map(encodeURIComponent).join('/') : '';
  return { title: String(fields.title ?? fields.Title ?? ''), path };
}

export function LiveHome() {
  const tickets = useApi<{ items: Record<string, unknown>[]; totalCount: number }>('tickets?take=5');
  const news = useApi<{ items: Record<string, unknown>[] }>('content/news?page=0&take=5', 'nest');
  const articles = useApi<{ items: Record<string, unknown>[] }>('content/articles?page=0&take=5', 'nest');

  return (
    <div className="staff-home">
      <h1 className="sr-only">Главная</h1>
      <div className="portal-home new-dashboard">
        <div className="portal-home-left">
          <NewsStories />
          <nav className="portal-app-tiles" aria-label="Сервисы">
            <span>Калькуляторы</span>
            <span>Справки</span>
            <Link href="/calendar">Мой календарь</Link>
          </nav>
          <section className="portal-news">
            <h2>Главное:</h2>
            <div>
              {news.error && <p role="status">Новости временно недоступны.</p>}
              <ul>{news.data?.items.map((item, index) => {
                const { title, path } = contentFields(item);
                return <li key={String(item.id ?? item.Id ?? index)}><a href={`${libraryUrl}news${path ? '/' + path : ''}`} target="_blank" rel="noreferrer">{title}</a></li>;
              })}</ul>
              <a className="portal-muted-link" href={`${libraryUrl}news`} target="_blank" rel="noreferrer">Читать все новости</a>
            </div>
          </section>
        </div>
        <div className="portal-home-right">
          <ServiceStories />
          <section className="portal-library-preview">
            <h2><a href={libraryUrl} target="_blank" rel="noreferrer">Библиотека консультаций:</a></h2>
            {articles.error && <p role="status">Материалы временно недоступны.</p>}
            <ul>{articles.data?.items.map((item, index) => {
              const { title, path } = contentFields(item);
              return <li key={String(item.id ?? item.Id ?? index)}>
                <img src={`/design/client/${articleIcons[index % articleIcons.length]}`} width={57} height={59} alt="" />
                <a href={path ? `${libraryUrl}posts/${path}` : libraryUrl} target="_blank" rel="noreferrer">{title}</a>
              </li>;
            })}</ul>
          </section>
        </div>
      </div>
      <section className="panel staff-home-section staff-home-recent-tickets">
        <h2>Последние заявки {tickets.data ? `(${tickets.data.totalCount})` : ''}</h2>
        {tickets.error ? <p role="alert">{tickets.error} <Link href="/client/login">Войти</Link></p> : (
          <ul>{tickets.data?.items.map(ticket => (
            <li key={String(ticket.Id)}><Link href={`/tickets/${ticket.Id}`}>№ {String(ticket.Id)} — {String(ticket.Subject)}</Link></li>
          ))}</ul>
        )}
      </section>
    </div>
  );
}
