"use client";
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Download, Filter, Search, SlidersHorizontal } from 'lucide-react';
import { backend } from '@/entities/client-portal/api/http-repository';
import { NewDesignIcon } from '@/shared/ui/design-icon/new-design-icon';
import '@/widgets/tickets-list/ui/tickets-list.css';
import '@/widgets/ticket-details/ui/ticket-details.css';
import '@/widgets/notifications/ui/notifications.css';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { legacyFirstHundredReportHref } from '@/shared/lib/report-export';
import { SpecialistsList } from '@/widgets/tickets-list/ui/specialists-list';
import { TicketFiltersPanel } from '@/widgets/tickets-list/ui/ticket-filters';
import { ColumnSettings } from '@/widgets/tickets-list/ui/column-settings';
import { Pagination } from '@/shared/ui/pagination/pagination';
import { defaultTicketColumnIds, emptyFilters, employeeTicketTabs, employeeTicketTabQuery, favoriteTicketColumnIds, favoriteTicketColumns, formatTicketCreationDate, isStaffTicketOverdue, ticketColumns, ticketColumnsForView, ticketPageHeading, ticketStatusIconFile, type TicketColumn, type TicketFilters } from '@/widgets/tickets-list/model/query';
import { useStoredValue } from '@/shared/lib/use-stored-value';

type Row=Record<string,unknown>;
type Page={items:Row[];totalCount:number};
const allTicketColumns = ticketColumns.map(column => column.id);
function isTicketColumnList(value: unknown): value is TicketColumn[] {
  return Array.isArray(value) && value.includes('id') && new Set(value).size === value.length && value.every(column => allTicketColumns.includes(column));
}
type TicketTableState = { columns: TicketColumn[]; sortBy: TicketColumn; direction: 'asc'|'desc'; pageSize: 10|25|50|75|100 };
const initialTicketTableState: TicketTableState = { columns: defaultTicketColumnIds, sortBy: 'id', direction: 'asc', pageSize: 10 };
function isTicketTableState(value: unknown): value is TicketTableState {
  if(typeof value!=='object'||value===null)return false;
  const state=value as Partial<TicketTableState>;
  return isTicketColumnList(state.columns)&&allTicketColumns.includes(state.sortBy as TicketColumn)&&['asc','desc'].includes(String(state.direction))&&[10,25,50,75,100].includes(Number(state.pageSize));
}
const text=(value:unknown)=>String(value??'');
function ticketSearchValue(value: string) {
  const search = value.trim();
  return /^\d{1,3}(?:\s+\d{3})+$/.test(search) ? search.replace(/\s+/g, '') : search;
}
const date=(value:unknown)=>value?new Date(text(value)).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'short'}):'—';
export function useApi<T>(path:string,target:'legacy'|'nest'='legacy',enabled=true) {
  const [data,setData]=useState<T|null>(null),[error,setError]=useState(''),[revision,setRevision]=useState(0);
  useEffect(()=>{if(!enabled)return;const controller=new AbortController();const load=target==='nest'?fetch('/api/nest/'+path,{credentials:'same-origin',cache:'no-store',signal:controller.signal}).then(async response=>{const value=await response.json().catch(()=>null);if(!response.ok)throw new Error(value?.message??value?.error?.message??'Не удалось загрузить данные');return value as T;}):backend<T>(path,'GET',undefined,controller.signal);load.then(value=>{setData(value);setError('');}).catch(e=>{if(!controller.signal.aborted){setData(null);setError(e instanceof Error?e.message:'Не удалось загрузить данные');}});return()=>controller.abort();},[path,revision,target,enabled]);
  const reload=useCallback(()=>setRevision(v=>v+1),[]);return {data:enabled?data:null,error:enabled?error:'',reload};
}
export async function nestBackend<T>(path:string,method='GET',body?:unknown,signal?:AbortSignal):Promise<T>{
  const response=await fetch('/api/nest/'+path,{method,credentials:'same-origin',cache:'no-store',signal,headers:body===undefined?undefined:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
  const result=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(result?.message??result?.error?.message??'Сервер недоступен');
  return result as T;
}
export async function nestBackendForm<T>(path:string,form:FormData):Promise<T>{
  const response=await fetch('/api/nest/'+path,{method:'POST',credentials:'same-origin',cache:'no-store',body:form});
  const result=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(result?.message??result?.error?.message??'Сервер недоступен');
  return result as T;
}
function Failure({error}:{error:string}){return <section className="panel" role="alert"><p>{error}</p><Link href="/client/login">Войти в систему</Link></section>;}

export function LiveTicketsPage({employeeView=false}:{employeeView?:boolean}){
  type WorkloadRow = {
    Id: string;
    FirstName?: string | null;
    LastName?: string | null;
    MiddleName?: string | null;
    CountTicketTake: number;
  };
  const [searchInput,setSearchInput]=useState(''),[filter,setFilter]=useState(employeeView?'mine-active':''),[page,setPage]=useState(1),[query,setQuery]=useState(''),[specialistId,setSpecialistId]=useState('');
  const [filters,setFilters]=useState<TicketFilters>(emptyFilters),[panel,setPanel]=useState<'filters'|'columns'|null>(null),[tableFallback,setTableFallback]=useState(initialTicketTableState),[storageWarning,setStorageWarning]=useState(false);
  const [period] = useState(() => {
    const end = new Date();
    return {
      start: new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString(),
      end: end.toISOString(),
    };
  });
  const me = useApi<{
    userId: string;
    specialistId?: string;
    roles: string[];
    profile: { id: string } | null;
  }>('me');
  const favoriteView = filter === 'favorites';
  const fallbackTableState = favoriteView ? { ...tableFallback, columns: favoriteTicketColumnIds } : tableFallback;
  const [tableState,writeTableState]=useStoredValue(`consulting.ticket-table.${me.data?.userId??'loading'}${favoriteView?'.favorites':''}`,fallbackTableState,isTicketTableState);
  const {columns:visibleColumns,sortBy,direction,pageSize}=tableState;
  function updateTableState(patch:Partial<TicketTableState>){const next={...tableState,...patch};setTableFallback(next);if(!writeTableState(next))setStorageWarning(true);}
  const sortFields: Record<TicketColumn,string> = {status:'ticketStatusDisplayName',id:'id',customer:'customerShortName',subject:'subject',tag:'lastTagName',type:'ticketTypeName',section:'ticketSectionName',createdAt:'creationTime',responsible:'responsibleFullName'};
  const q=new URLSearchParams({search:ticketSearchValue(query),skipCount:String((page-1)*pageSize),maxResultCount:String(pageSize),sorting:`${sortFields[sortBy]} ${direction}`});
  if(employeeView){for(const [key,value] of Object.entries(employeeTicketTabQuery(filter,me.data?.specialistId ?? '00000000-0000-0000-0000-000000000000')))q.set(key,value);}
  else if(filter==='mine')q.set('responsibleId',me.data?.specialistId ?? '00000000-0000-0000-0000-000000000000');
  else if(filter&&filter!=='favorites')q.set('status',filter);
  if(!employeeView&&filter==='favorites')q.set('favoritesOnly','true');
  if(specialistId&&filter!=='mine'&&filter!=='mine-active')q.set('responsibleId',specialistId);
  if(filters.number.trim())q.set('searchTicketId',ticketSearchValue(filters.number));
  if(filters.customer.trim())q.set('searchCustomerLongName',filters.customer.trim());
  if(filters.tag)q.set('searchTagId',filters.tag);
  if(filters.type)q.set('searchTicketTypeId',filters.type);
  if(filters.section)q.set('searchTicketSectionId',filters.section);
  if(filters.responsible.trim())q.set('searchResponsibleFullName',filters.responsible.trim());
  if(filters.createdAt)q.set('searchCreationTime',filters.createdAt);
  const reportQuery=new URLSearchParams(q);
  if(me.data?.roles.includes('Менеджер Отдела Продаж')&&me.data.profile?.id)reportQuery.set('managerId',me.data.profile.id);
  const {data,error}=useApi<Page>('tickets?'+q,'nest',!['mine','mine-active'].includes(filter)||Boolean(me.data?.userId)),statuses=useApi<Page>('catalogs/ticket-statuses','nest'),tags=useApi<Row[]>('tags/popular-by-ticket-tag','nest'),types=useApi<Page>('catalogs/ticket-types','nest'),sections=useApi<Row[]>('ticket-sections','nest');
  const workloadQuery = new URLSearchParams(period);
  const {data: workload, error: workloadError} = useApi<WorkloadRow[]>(`specialists/workload?${workloadQuery}`,'nest');
  const statusByName = new Map((statuses.data?.items ?? []).map((status) => [text(status.Name), status]));
  const staffTabs = [
    { value: 'mine', label: 'Мои заявки' },
    ...['New', 'InProgress', 'Renewed', 'Answered']
      .map((name) => statusByName.get(name))
      .filter((status): status is Row => Boolean(status))
      .map((status) => ({ value: text(status.Name), label: text(status.DisplayNameMany) })),
    { value: '', label: 'Все' },
    { value: 'favorites', label: 'Избранное' },
  ];
  const tabs = employeeView ? employeeTicketTabs : staffTabs;
  const specialists = (workload ?? [])
    .filter((row) => row.CountTicketTake > 0)
    .slice(0, 27)
    .map((row) => ({
      id: row.Id,
      name: [row.LastName, row.FirstName, row.MiddleName].filter(Boolean).join(' '),
      count: row.CountTicketTake,
    }));
  const filterOptions = {
    tag:(tags.data??[]).map(tag=>({value:text(tag.id),label:text(tag.name)})),
    type:(types.data?.items??[]).map(type=>({value:text(type.Id),label:text(type.Name)})),
    section:(sections.data??[]).map(section=>({value:text(section.Id),label:text(section.Name)})),
  };
  const activeFilters=Object.values(filters).filter(value=>value.trim()).length;
  const hasSearch=Boolean(query||activeFilters||specialistId);
  const pageCount=Math.max(1,Math.ceil((data?.totalCount??0)/pageSize));
  function changeColumns(columns:TicketColumn[]){updateTableState({columns});}
  function resetSearch(){setSearchInput('');setQuery('');setFilters(emptyFilters);setSpecialistId('');setPage(1);}
  function sort(column:TicketColumn){if(column==='status')return;if(sortBy===column)updateTableState({direction:direction==='asc'?'desc':'asc'});else updateTableState({sortBy:column,direction:'asc'});setPage(1);}
  const displayedColumns = ticketColumnsForView(favoriteView, visibleColumns);
  const availableColumns = favoriteView ? favoriteTicketColumns : ticketColumns;
  function cell(column:TicketColumn,row:Row){
    if(column==='status'){const label=text(row.TicketStatusDisplayName??row.StatusDisplayName??row.TicketStatusName);return <span className="ticket-list-status" title={label}><NewDesignIcon file={ticketStatusIconFile(text(row.TicketStatusName))}/><span className="sr-only">{label}</span></span>;}
    if(column==='id'){
      const id = text(row.Id);
      const label = /^\d+$/.test(id) ? id.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0') : id;
      return <Link href={`${employeeView?'/employee/tickets':'/tickets'}/${encodeURIComponent(id)}`} className="table-link">{label}</Link>;
    }
    if(column==='customer')return text(row.CustomerShortName??row.CustomerName);
    if(column==='subject')return text(row.Subject);
    if(column==='tag')return text(row.LastTagName);
    if(column==='type')return text(row.TicketTypeName??row.TypeName);
    if(column==='section')return text(row.TicketSectionName);
    if(column==='createdAt')return formatTicketCreationDate(text(row.CreationTime));
    return text(row.ResponsibleFullName??[row.SpecialistLastName,row.SpecialistFirstName].filter(Boolean).join(' '));
  }
  if(error)return <Failure error={error}/>;
  const activeTabLabel = tabs.find((tab) => tab.value === filter)?.label ?? 'Заявки';
  return <div><PageHeading title={ticketPageHeading(activeTabLabel, data?.totalCount)} breadcrumbs={[{label:'Заявки'},{label:activeTabLabel}]}/><div className={`manager-tickets-layout${employeeView?' employee-tickets-layout':''}`}><section className="panel manager-tickets-panel">
    <div className="manager-ticket-toolbar"><div className="toolbar-group"><a className="secondary-button" href={legacyFirstHundredReportHref('/api/v1/reports/tickets',reportQuery)}><Download size={14}/>Открыть в Excel</a><button className="secondary-button" onClick={()=>setPanel(panel==='columns'?null:'columns')} aria-expanded={panel==='columns'} aria-controls="ticket-column-settings"><SlidersHorizontal size={14}/>Настройка колонок</button></div><form className="manager-ticket-search" onSubmit={event=>{event.preventDefault();setQuery(searchInput.trim());setPage(1);}}><button className={`icon-button ${activeFilters?'has-active-filters':''}`} type="button" aria-label={`Фильтры${activeFilters?`: активно ${activeFilters}`:''}`} aria-expanded={panel==='filters'} aria-controls="ticket-filters" onClick={()=>setPanel(panel==='filters'?null:'filters')}><Filter size={14}/></button><div className="ticket-search-input"><Search size={14} aria-hidden="true"/><input aria-label="Поиск по номеру заявки или названию клиента" placeholder="Поиск" value={searchInput} onChange={event=>setSearchInput(event.target.value)}/><button type="submit">Найти</button></div></form></div>
    {panel==='columns'&&<ColumnSettings visible={visibleColumns} onChange={changeColumns} availableColumns={availableColumns}/>}
    {panel==='filters'&&<TicketFiltersPanel filters={filters} options={filterOptions} onChange={value=>{setFilters(value);setPage(1);}}/>}
    <nav className="manager-ticket-tabs" aria-label="Категории заявок">{tabs.map(tab=><button key={tab.value||'all'} aria-pressed={filter===tab.value} onClick={()=>{setFilter(tab.value);if(tab.value==='mine'||tab.value==='mine-active')setSpecialistId('');setPage(1);}}>{tab.label}</button>)}</nav>
    {hasSearch&&<div className="ticket-active-search"><span>Найдено: {data?.totalCount??0}{query&&` · Поиск: «${query}»`}{specialistId&&` · ${specialists.find(item=>item.id===specialistId)?.name}`}{activeFilters>0&&` · Фильтров: ${activeFilters}`}</span><button onClick={resetSearch}>Сбросить поиск и фильтры</button></div>}
    {storageWarning&&<p className="ticket-storage-warning" role="status">Браузер не разрешает сохранять настройки. Изменения действуют до обновления страницы.</p>}
    <div className="table-scroll"><table className={`data-table${favoriteView?' favorite-ticket-table':''}`}><thead><tr>{displayedColumns.map(column=><th key={column.id} className={`ticket-column-${column.id}`}>{column.id==='status'?column.label:<button className="ticket-sort" onClick={()=>sort(column.id)}>{column.label}<span className="ticket-sort-indicator" aria-hidden="true">{sortBy===column.id?direction==='asc'?'↑':'↓':''}</span></button>}</th>)}</tr></thead><tbody>{data?.items.map(row=><tr key={text(row.Id)} className={isStaffTicketOverdue(text(row.TicketStatusName), text(row.DueDate), Date.parse(period.end)) ? 'ticket-overdue' : undefined}>{displayedColumns.map(column=>{const value=cell(column.id,row);const title=column.id==='status'?text(row.TicketStatusDisplayName??row.StatusDisplayName??row.TicketStatusName):column.id==='id'?text(row.Id):text(value);return <td key={column.id} className={`ticket-column-${column.id}`}><span className="ticket-cell-text" title={title}>{value}</span></td>})}</tr>)}</tbody></table></div>
    {data&&!data.items.length&&<p className="table-empty">Заявки не найдены. Измените вкладку или условия поиска.</p>}
    {data&&<Pagination page={page} pageCount={pageCount} pageSize={pageSize} total={data.totalCount} onPageChange={setPage} onPageSizeChange={size=>{updateTableState({pageSize:size as TicketTableState['pageSize']});setPage(1);}}/>}
  </section>{!employeeView&&<div>{workloadError ? <p role="alert">Не удалось загрузить список специалистов: {workloadError}</p> : null}<SpecialistsList specialists={specialists} selectedId={specialistId} onSelect={(id)=>{setSpecialistId(id);setFilter(id?'InProgress':'');setPage(1);}} /></div>}</div></div>;
}

export { LiveTicketDetails } from './live-ticket-details';

export function LiveNotifications(){
  const [read,setRead]=useState('false'),[page,setPage]=useState(0),[notice,setNotice]=useState('');const {data,error,reload}=useApi<Page>(`notifications?read=${read}&skip=${page*30}&take=30`);
  if(error)return <Failure error={error}/>;
  return <div><PageHeading title={`Уведомления (${data?.totalCount??'…'})`} breadcrumbs={[{label:'Уведомления'}]}/><section className="panel"><nav className="tabs">{[['false','Непрочитанные'],['true','Прочитанные'],['all','Все']].map(([value,title])=><button key={value} className={read===value?'active':''} onClick={()=>{setRead(value);setPage(0);}}>{title}</button>)}</nav><table className="data-table"><thead><tr><th>Заголовок</th><th>Дата</th><th>Действие</th></tr></thead><tbody>{data?.items.map(n=><tr key={text(n.Id)}><td>{text(n.Title)}</td><td>{date(n.CreationTime)}</td><td>{!n.Seen&&<button className="secondary-button" onClick={()=>{void backend(`notifications/${n.Id}/read`,'POST',{}).then(reload).catch(e=>setNotice(e.message));}}>Прочитано</button>}</td></tr>)}</tbody></table><p role="status">{notice}</p><div className="table-footer"><button disabled={!page} onClick={()=>setPage(v=>v-1)}>Назад</button><button disabled={!data||(page+1)*30>=data.totalCount} onClick={()=>setPage(v=>v+1)}>Далее</button></div></section></div>;
}
