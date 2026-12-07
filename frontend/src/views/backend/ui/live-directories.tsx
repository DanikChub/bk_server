"use client";
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { nestBackend, nestBackendForm, useApi } from './live-staff';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { customerDirectoryExportHref, customerDirectoryQuery, type CustomerDirectoryFilters } from '@/views/customers/model/customer-directory';
import { legacyFirstHundredReportHref, reportHref } from '@/shared/lib/report-export';
import { splitLegacyEmployeeFio } from '@/views/backend/model/employee-create-form';
import { contractActionPermissions } from '@/views/backend/model/contract-action-permissions';
import { employeeDirectoryQuery, employeeDirectoryPageNumbers, EMPLOYEE_DIRECTORY_PAGE_SIZES } from '@/views/backend/model/employee-directory-query';
import { generateCustomerPassword } from '@/views/customers/model/customer-password';
import { canOpenCompactCustomerCreate } from '@/views/customers/model/compact-customer-create-access';
import { saveContractLegacySequence, LegacyContractCreateError } from '@/entities/contract/model/create-contract';
import { CompactCustomerCreateDialog } from './compact-customer-create-dialog';
import './live-customer-directory.css';
import './live-employee-directory.css';

type Row=Record<string,unknown>;
type Page={items:Row[];totalCount:number};
const text=(v:unknown)=>String(v??'');
function ErrorBox({error}:{error:string}) {return <section className="panel" role="alert"><p>{error}</p><Link href="/client/login">Войти</Link></section>;}
function Table({items,fields,href}:{items:Row[];fields:[string,string][];href?:(r:Row)=>string}){
  return <div className="table-scroll"><table className="data-table"><thead><tr>{fields.map(([key,title])=><th key={key}>{title}</th>)}</tr></thead><tbody>{items.map((r,i)=><tr key={text(r.Id)||i}>{fields.map(([key],index)=><td key={key}>{index===0&&href?<Link href={href(r)}>{text(r[key])||'Открыть'}</Link>:typeof r[key]==='boolean'?r[key]?'Да':'Нет':text(r[key])}</td>)}</tr>)}</tbody></table>{!items.length&&<p>Записи не найдены.</p>}</div>;
}
export function LiveCustomers(){
  const [search,setSearch]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0),[pageSize,setPageSize]=useState(10);
  const [filterValues,setFilterValues]=useState<CustomerDirectoryFilters>({longName:'',shortName:'',address:'',region:'',servicePackageId:'',responsibleManager:''});
  const [filters,setFilters]=useState<CustomerDirectoryFilters>({longName:'',shortName:'',address:'',region:'',servicePackageId:'',responsibleManager:''});
  const [filtersOpen,setFiltersOpen]=useState(false),[myClients,setMyClients]=useState(false),[compactCreateOpen,setCompactCreateOpen]=useState(false),[createNotice,setCreateNotice]=useState('');
  const me=useApi<{id:string;tenantId:string|null;roles:string[];permissions:string[]}>('me');
  const regions=useApi<{items:{id:string;name:string}[]}>('catalogs/regions','nest');
  const packages=useApi<{items:{id:string;name:string|null;style:string|null}[]}>('catalogs/customer-service-packages','nest');
  const managerId=myClients?me.data?.id:undefined;
  const params=customerDirectoryQuery(query,filters,managerId,page,pageSize);
  const {data,error,reload}=useApi<Page>('customers?'+params,'nest');
  const activeFilterCount=Object.values(filters).filter(value=>value.trim()).length+(myClients?1:0);
  const pageCount=Math.max(1,Math.ceil((data?.totalCount??0)/pageSize));
  const visiblePages=[page, page+1].filter(value=>value<pageCount);
  const formattedCount=data?.totalCount.toLocaleString('ru-RU')??'…';
  const canCreateCustomer=canOpenCompactCustomerCreate(me.data?.permissions);
  const regionNames=new Map((regions.data?.items??[]).map(region=>[region.id,region.name]));
  const displayPackages=(value:unknown)=>{
    try{
      const entries=JSON.parse(text(value)||'[]') as {Name?:string;name?:string;Style?:string;style?:string;ContractFinishDate?:string;contractFinishDate?:string}[];
      return entries.filter(item=>new Date(item.ContractFinishDate??item.contractFinishDate??0).getTime()>Date.now());
    }catch{return [];}
  };
  if(error)return <ErrorBox error={error}/>;
  return <div>
      <PageHeading title={`Клиенты (${formattedCount})`} breadcrumbs={[{label:'Клиенты'}]}/>
    <section className="panel customer-directory customer-list-screen">
      <div className="customer-directory-toolbar">
        <div className="customer-directory-actions">
          <a className="secondary-button customer-excel-button" download href={customerDirectoryExportHref(query,filters,managerId)}><span className="customer-directory-asset customer-excel-asset" aria-hidden="true"/>Открыть в Excel</a>
          <Link className="primary-button customer-create-button" href="/customers/new">Добавить нового клиента</Link>
          {canCreateCustomer&&<button type="button" className="secondary-button customer-compact-create-button" onClick={()=>{setCreateNotice('');setCompactCreateOpen(true);}}>Быстрое создание</button>}
        </div>
        <div className="customer-directory-search-actions">
          <button className="icon-button customer-filter-button" aria-label={`Фильтры${activeFilterCount?`: активно ${activeFilterCount}`:''}`} aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(value=>!value)}><span className="customer-directory-asset customer-filter-asset" aria-hidden="true"/></button>
          <form className="customer-search-box" onSubmit={event=>{event.preventDefault();setQuery(search.trim());setPage(0);}}>
            <label className="customer-search-input"><span className="customer-directory-asset customer-search-asset" aria-hidden="true"/><input aria-label="Поиск клиентов" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Поиск"/></label>
            <button type="submit">Найти</button>
          </form>
        </div>
      </div>
      {createNotice&&<p className="customer-create-notice" role="status">{createNotice}</p>}
      {filtersOpen&&<form className="customer-filter-panel" onSubmit={event=>{event.preventDefault();setFilters(filterValues);setPage(0);}}>
        <label>Полное название<input value={filterValues.longName} onChange={event=>setFilterValues(value=>({...value,longName:event.target.value}))}/></label>
        <label>Короткое название<input value={filterValues.shortName} onChange={event=>setFilterValues(value=>({...value,shortName:event.target.value}))}/></label>
        <label>Адрес<input value={filterValues.address} onChange={event=>setFilterValues(value=>({...value,address:event.target.value}))}/></label>
        <label>Регион<input value={filterValues.region} onChange={event=>setFilterValues(value=>({...value,region:event.target.value}))}/></label>
        <label>Пакет услуг<select value={filterValues.servicePackageId} onChange={event=>setFilterValues(value=>({...value,servicePackageId:event.target.value}))}><option value=""></option>{(packages.data?.items??[]).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Ответственный<input value={filterValues.responsibleManager} onChange={event=>setFilterValues(value=>({...value,responsibleManager:event.target.value}))}/></label>
        <label className="customer-my-clients-filter"><input type="checkbox" checked={myClients} disabled={!me.data?.id} onChange={event=>{setMyClients(event.target.checked);setPage(0);}}/>Мои клиенты</label>
        <button className="primary-button">Применить фильтры</button>
        <button type="button" className="secondary-button" onClick={()=>{const empty={longName:'',shortName:'',address:'',region:'',servicePackageId:'',responsibleManager:''};setFilterValues(empty);setFilters(empty);setMyClients(false);setSearch('');setQuery('');setPage(0);}}>Сбросить</button>
      </form>}
      <div className="table-scroll"><table className="data-table customer-directory-table"><thead><tr><th className="customer-status-column">Статус</th><th className="customer-name-column">Название клиента</th><th className="customer-region-column">Регион</th><th className="customer-packages-column">Пакет услуг</th><th className="customer-manager-column">Ответственный</th></tr></thead><tbody>{data?.items.map(customer=>{const packagesForCustomer=displayPackages(customer.servicePackagesData);return <tr key={text(customer.id)}><td className="customer-status-column"><span className="customer-status" role="img" aria-label={customer.isActive?'Активен':'Неактивен'}>{customer.isActive?<span className="customer-directory-asset customer-status-active" aria-hidden="true"/>:<span className="customer-status-disabled" aria-hidden="true"/>}</span></td><td className="customer-name-column"><Link className="customer-name" href={'/customers/'+customer.id}>{text(customer.shortName)||text(customer.longName)||'Открыть'}</Link></td><td className="customer-region-column">{regionNames.get(text(customer.regionId))??''}</td><td className="customer-packages-column"><div className="customer-package-list">{packagesForCustomer.length?packagesForCustomer.map((item,index)=><span key={`${text(item.Name??item.name)}-${index}`} className="customer-package-badge">{item.Name??item.name}</span>):'Отсутствует'}</div></td><td className="customer-manager-column">{text(customer.responsibleManager)}</td></tr>})}</tbody></table>{!data?.items.length&&<p>Записи не найдены.</p>}</div>
      <div className="table-footer customer-directory-footer"><div className="customer-page-size"><span>Показать</span><select aria-label="Строк на странице" value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(0);}}>{[10,25,50,75,100].map(size=><option key={size} value={size}>{size}</option>)}</select><span>записей</span></div><nav className="customer-pagination" aria-label="Страницы клиентов"><button aria-label="Первая страница" disabled={!page} onClick={()=>setPage(0)}>«</button><button aria-label="Предыдущая страница" disabled={!page} onClick={()=>setPage(value=>Math.max(0,value-1))}>‹</button>{visiblePages.map(pageNumber=><button key={pageNumber} className={pageNumber===page?'active':''} aria-current={pageNumber===page?'page':undefined} onClick={()=>setPage(pageNumber)}>{pageNumber+1}</button>)}<button aria-label="Следующая страница" disabled={!data||(page+1)*pageSize>=data.totalCount} onClick={()=>setPage(value=>Math.min(pageCount-1,value+1))}>›</button><button aria-label="Последняя страница" disabled={!data||(page+1)*pageSize>=data.totalCount} onClick={()=>setPage(pageCount-1)}>»</button></nav></div>
    </section>
    <CompactCustomerCreateDialog open={compactCreateOpen} onClose={()=>setCompactCreateOpen(false)} onCreated={()=>{setCompactCreateOpen(false);setCreateNotice('Клиент создан.');reload();}}/>
  </div>;
}
export { LiveCustomerDetails } from '@/views/customers/ui/live-customer-details';
export function LiveUsers({employees=false}:{employees?:boolean}){
  const endpoint=employees?'employees':'users';
  const [search,setSearch]=useState(''),[query,setQuery]=useState(''),[page,setPage]=useState(0),[pageSize,setPageSize]=useState(10),[status,setStatus]=useState(''),[filterOpen,setFilterOpen]=useState(false),[onlyMyUsers,setOnlyMyUsers]=useState(false),[creating,setCreating]=useState(false),[notice,setNotice]=useState(''),[password,setPassword]=useState(''),[passwordVisible,setPasswordVisible]=useState(false);
  const [userFilters,setUserFilters]=useState({fullName:'',jobPost:'',tenantShortName:'',actualizationTime:''});
  const params=employees?employeeDirectoryQuery(page,pageSize,query,status):new URLSearchParams({skipCount:String(page*pageSize),maxResultCount:String(pageSize)});
  if(!employees)params.set('sorting','fullName asc');
  if(!employees&&query.trim())params.set('searchStr',query.trim());
  if(!employees&&status)params.set('searchByActive',status);
  if(!employees){if(userFilters.fullName)params.set('searchFullName',userFilters.fullName);if(userFilters.jobPost)params.set('searchJobPost',userFilters.jobPost);if(userFilters.tenantShortName)params.set('searchTenantShortName',userFilters.tenantShortName);if(userFilters.actualizationTime)params.set('searchActualizationTime',userFilters.actualizationTime);}
  const auth=useApi<{id:string;tenantId:string|null;permissions:string[]}>('me');
  if(!employees&&onlyMyUsers&&auth.data?.id)params.set('searchResponsibleManagerId',auth.data.id);
  const {data,error,reload}=useApi<Page>(`${endpoint}?${params}`,'nest');
  const customers=useApi<Page>('customers?skipCount=0&maxResultCount=200','nest',!employees);
  const availableRoles=useApi<{id:string;name:string}[]>('access/roles','nest',employees&&creating);
  const canCreate=employees?Boolean(auth.data?.permissions.includes('EmployeeProfileManagement.Create')):Boolean(auth.data?.permissions.includes('AbpIdentity.Users.Create'));
  const canViewBirthdays=!employees&&Boolean(auth.data?.permissions.includes('CustomerManagement.Get'));
  const canManage=employees?false:Boolean(auth.data?.permissions.includes('UserManagement.Delete'));
  async function create(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();const form=new FormData(e.currentTarget);
    const fio=String(form.get('fio')??'');
    const body=employees?{
      login:form.get('login'),password:form.get('password'),email:String(form.get('email')??'').trim()||undefined,...splitLegacyEmployeeFio(fio),jobPost:String(form.get('jobPost')??'')||undefined,department:String(form.get('department')??''),personalPhone:String(form.get('personalPhone')??'')||undefined,workPhone:String(form.get('workPhone')??'')||undefined,birthday:form.get('birthday')?new Date(String(form.get('birthday'))+'T00:00:00.000Z').toISOString():undefined,employmentStartDate:form.get('employmentStartDate')?new Date(String(form.get('employmentStartDate'))+'T00:00:00.000Z').toISOString():undefined,employmentEndDate:form.get('employmentEndDate')?new Date(String(form.get('employmentEndDate'))+'T00:00:00.000Z').toISOString():undefined,roleNames:form.getAll('roleNames').map(String).filter(Boolean),
    }:{userName:form.get('login'),password:form.get('password'),email:form.get('email'),firstName:form.get('firstName'),lastName:form.get('lastName'),middleName:form.get('middleName'),jobPost:form.get('jobPost'),phoneNumber:form.get('phoneNumber'),dateOfBirth:form.get('dateOfBirth'),tenantId:form.get('tenantId')||null};
    try{
      const created=await nestBackend<{id:string}>(endpoint,'POST',body);
      const avatar=form.get('avatar');
      if(employees&&avatar instanceof File&&avatar.size){const image=new FormData();image.set('file',avatar);await nestBackendForm(`employees/${encodeURIComponent(created.id)}/avatar`,image);}
      setCreating(false);setPassword('');setPasswordVisible(false);reload();setNotice(employees?'Сотрудник создан':'Пользователь создан');
    }
    catch(error){setNotice((error as Error).message);}
  }
  async function setActive(user:Row){
    const active=!Boolean(user.isActive);const action=active?'разблокировать':'заблокировать';
    if(!window.confirm(`Вы действительно хотите ${action} пользователя «${text(user.userName)}»?`))return;
    try{await nestBackend(`users/customer-profiles/${encodeURIComponent(text(user.id))}/active`,'PUT',{active});reload();setNotice(active?'Пользователь разблокирован':'Пользователь заблокирован');}
    catch(error){setNotice((error as Error).message);}
  }
  async function remove(user:Row){
    if(!window.confirm(`Удалить профиль пользователя «${[user.lastName,user.firstName].map(text).filter(Boolean).join(' ')}»?`))return;
    try{await nestBackend(`users/${encodeURIComponent(text(user.id))}`,'DELETE');reload();setNotice('Профиль пользователя удалён');}
    catch(error){setNotice((error as Error).message);}
  }
  const fields:[string,string][]=employees?[['status','Статус'],['fullName','ФИО сотрудника'],['jobPost','Подпись'],['department','Отдел'],['phone','Телефон'],['birthday','Дата рождения']]:[['lastName','Фамилия'],['firstName','Имя'],['userName','Логин'],['email','Email'],['tenantShortName','Организация'],['jobPost','Должность'],['isActive','Активен']];
  if(error)return <ErrorBox error={error}/>;
  return <div>
    <PageHeading title={employees?'Сотрудники КВ':`Пользователи (${data?.totalCount??'…'})`} breadcrumbs={[{label:employees?'Администрирование':'Пользователи'},{label:employees?'Сотрудники КВ':'Пользователи'}]}/>
    <section className={`panel ${employees?'employee-directory-panel':''}`}>
      <div className={`toolbar ${employees?'employee-directory-toolbar':''}`}>{employees?<a href={legacyFirstHundredReportHref('/api/v1/reports/employees',params)} className="employee-directory-excel"><span className="employee-directory-icon excel"/>Открыть в Excel</a>:<a href={legacyFirstHundredReportHref('/api/v1/reports/'+endpoint,params)} className="secondary-button">Открыть в Excel</a>}{canViewBirthdays&&<Link className="secondary-button" href="/users/birthdays">Дни рождения</Link>}{canCreate&&(employees?<Link className="primary-button" href="/employees/new">Добавить сотрудника</Link>:<button className="primary-button" onClick={()=>setCreating(v=>!v)}>{creating?'Скрыть форму':'Добавить'}</button>)}
        {employees&&<div className="employee-directory-search-tools"><div className="employee-directory-filter-wrap"><button className="employee-directory-filter" aria-label="Фильтры сотрудников" aria-expanded={filterOpen} onClick={()=>setFilterOpen(value=>!value)}><span className="employee-directory-icon filter"/></button>{filterOpen&&<div className="employee-directory-filter-menu" role="group" aria-label="Статус сотрудников"><button aria-pressed={!status} onClick={()=>{setStatus('');setPage(0);setFilterOpen(false);}}>Все статусы</button><button aria-pressed={status==='active'} onClick={()=>{setStatus('active');setPage(0);setFilterOpen(false);}}>Активные</button><button aria-pressed={status==='inactive'} onClick={()=>{setStatus('inactive');setPage(0);setFilterOpen(false);}}>Неактивные</button></div>}</div><form className="employee-directory-search" onSubmit={e=>{e.preventDefault();setQuery(search);setPage(0);}}><label><span className="employee-directory-icon search"/><input aria-label="Поиск сотрудников" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Поиск"/></label><button>Найти</button></form></div>}
        {!employees&&<form className="search-box" onSubmit={e=>{e.preventDefault();setQuery(search);setPage(0);}}><input aria-label="Поиск пользователей" value={search} onChange={e=>setSearch(e.target.value)} placeholder="ФИО, должность или организация"/><button className="primary-button">Найти</button></form>}
        {!employees&&<button className="secondary-button" aria-pressed={onlyMyUsers} onClick={()=>{setOnlyMyUsers(value=>!value);setPage(0);}}>{onlyMyUsers?'Все пользователи':'Мои пользователи'}</button>}
      </div>
      {!employees&&<details className="panel"><summary>Фильтры списка</summary><form className="details-grid" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);setUserFilters({fullName:String(form.get('fullName')??'').trim(),jobPost:String(form.get('jobPost')??'').trim(),tenantShortName:String(form.get('tenantShortName')??'').trim(),actualizationTime:String(form.get('actualizationTime')??'')});setPage(0);}}><label>ФИО<input name="fullName" defaultValue={userFilters.fullName}/></label><label>Должность<input name="jobPost" defaultValue={userFilters.jobPost}/></label><label>Наименование клиента<input name="tenantShortName" defaultValue={userFilters.tenantShortName}/></label><label>Актуализация<input name="actualizationTime" type="date" defaultValue={userFilters.actualizationTime}/></label><button className="primary-button">Применить фильтры</button><button type="button" className="secondary-button" onClick={event=>{event.currentTarget.form?.reset();setUserFilters({fullName:'',jobPost:'',tenantShortName:'',actualizationTime:''});setPage(0);}}>Сбросить</button></form></details>}
      {creating&&<form method="post" onSubmit={create} className={`details-grid ${employees?'employee-create-form':''}`}>
        {employees?<>
          <label>ФИО сотрудника<input name="fio" required/></label>
          <label>Email<input name="email" type="email" maxLength={256}/></label>
          <label>Отдел<input name="department" maxLength={256}/></label>
          <label>Подпись<input name="jobPost" maxLength={2000}/></label>
          <label>Личный телефон<input name="personalPhone" type="tel" maxLength={16}/></label>
          <label>Рабочий телефон *<input name="workPhone" type="tel" required maxLength={16}/></label>
          <label>Дата рождения<input name="birthday" type="date"/></label>
          <label>Дата начала работы<input name="employmentStartDate" type="date"/></label>
          <label>Дата окончания работы<input name="employmentEndDate" type="date"/></label>
          <label>Логин *<input name="login" required autoComplete="off" maxLength={256}/></label>
          <label>Пароль *<input name="password" type={passwordVisible?'text':'password'} value={password} onChange={event=>setPassword(event.target.value)} required minLength={8} maxLength={128} autoComplete="new-password"/><button type="button" className="secondary-button" onClick={()=>setPasswordVisible(value=>!value)}>{passwordVisible?'Скрыть пароль':'Показать пароль'}</button><button type="button" className="secondary-button" onClick={()=>setPassword(generateCustomerPassword())}>Сгенерировать пароль</button></label>
          <label>Роль *<select name="roleNames" required defaultValue=""><option value="" disabled>Выберите роль</option>{availableRoles.data?.map(role=><option key={role.id} value={role.name}>{role.name}</option>)}</select>{availableRoles.error&&<span role="alert">{availableRoles.error}</span>}</label>
          <label>Фото сотрудника<input name="avatar" type="file" accept="image/png,image/jpeg,image/webp"/></label>
        </>:<>
          <label>Логин<input name="login" required autoComplete="off"/></label><label>Начальный пароль<input name="password" type="password" required minLength={1} maxLength={32} autoComplete="new-password"/></label><label>Email<input name="email" type="email" required/></label><label>Имя<input name="firstName" required maxLength={64}/></label><label>Фамилия<input name="lastName" required maxLength={64}/></label><label>Отчество<input name="middleName" required maxLength={64}/></label><label>Должность<input name="jobPost" required/></label>
          <label>Телефон<input name="phoneNumber" type="tel" required maxLength={12}/></label><label>Дата рождения<input name="dateOfBirth" type="date" required/></label><label>Организация<select name="tenantId" aria-label="Организация" required><option value="">Выберите организацию</option>{customers.data?.items.map(c=><option key={text(c.id)} value={text(c.id)}>{text(c.shortName)}</option>)}</select></label>
        </>}
        {employees&&<button type="button" className="secondary-button" onClick={()=>{setCreating(false);setPassword('');}}>Отмена</button>}
        <button className="primary-button">Создать</button>
      </form>}
      {!employees&&<nav className="tabs"><button className={!status?'active':''} onClick={()=>{setStatus('');setPage(0);}}>Все</button><button className={status==='active'?'active':''} onClick={()=>{setStatus('active');setPage(0);}}>С договором</button><button className={status==='block'?'active':''} onClick={()=>{setStatus('block');setPage(0);}}>Заблокированы</button><button className={status==='none'?'active':''} onClick={()=>{setStatus('none');setPage(0);}}>Без договора</button></nav>}
      <div className="table-scroll"><table className={`data-table ${employees?'employee-directory-table':''}`}><thead><tr>{fields.map(([,title])=><th key={title}>{title}</th>)}{canManage&&<th>Действия</th>}</tr></thead><tbody>{data?.items.map((user,index)=><tr key={text(user.id)||index}>{fields.map(([key],fieldIndex)=><td key={key}>{employees&&key==='status'?<span className={`employee-directory-status ${user.isActive===false?'inactive':'active'}`} role="img" aria-label={user.isActive===false?'Неактивен':'Активен'}/>:employees&&key==='fullName'?<Link href={`/employees/${encodeURIComponent(text(user.id))}`}>{[user.lastName,user.firstName,user.middleName].map(text).filter(Boolean).join(' ')||'Открыть'}</Link>:employees&&key==='department'?text(user.department)||'—':employees&&key==='birthday'?dateOnly(user.birthday):typeof user[key]==='boolean'?user[key]?'Да':'Нет':employees&&fieldIndex===0?<Link href={`/employees/${encodeURIComponent(text(user.id))}`}>{text(user[key])||'Открыть'}</Link>:!employees&&fieldIndex===0?<Link href={`/customers/${encodeURIComponent(text(user.tenantId))}/users/${encodeURIComponent(text(user.id))}`}>{text(user[key])||'Открыть'}</Link>:text(user[key])}</td>)}{canManage&&<td><button className="secondary-button" onClick={()=>void setActive(user)}>{user.isActive?'Заблокировать':'Разблокировать'}</button> <button className="secondary-button" onClick={()=>void remove(user)}>Удалить профиль</button></td>}</tr>)}</tbody></table>{!data?.items.length&&<p>Записи не найдены.</p>}</div>
      <p role="status">{notice}</p><div className={`table-footer ${employees?'employee-directory-footer':''}`}>{employees?<label>Показать <select aria-label="Количество записей на странице" value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(0);}}>{EMPLOYEE_DIRECTORY_PAGE_SIZES.map(size=><option key={size} value={size}>{size}</option>)}</select> записей</label>:<label>На странице <select aria-label="Количество пользователей на странице" value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setPage(0);}}>{[10,25,50,75,100].map(size=><option key={size} value={size}>{size}</option>)}</select></label>}<div className="employee-directory-pagination"><button aria-label="Первая страница" disabled={!page} onClick={()=>setPage(0)}>«</button><button aria-label="Предыдущая страница" disabled={!page} onClick={()=>setPage(value=>value-1)}>‹</button>{employeeDirectoryPageNumbers(page,Math.ceil((data?.totalCount??0)/pageSize)).map(pageNumber=><button key={pageNumber} aria-current={pageNumber===page?'page':undefined} onClick={()=>setPage(pageNumber)}>{pageNumber+1}</button>)}<button aria-label="Следующая страница" disabled={!data||(page+1)*pageSize>=data.totalCount} onClick={()=>setPage(value=>value+1)}>›</button><button aria-label="Последняя страница" disabled={!data||(page+1)*pageSize>=data.totalCount} onClick={()=>setPage(Math.max(0,Math.ceil((data?.totalCount??0)/pageSize)-1))}>»</button></div></div>
    </section>
  </div>;
}
const localDateInput=(value:unknown)=>{
  if(!value)return '';
  const date=new Date(text(value));
  if(Number.isNaN(date.getTime()))return '';
  return new Date(date.getTime()-date.getTimezoneOffset()*60_000).toISOString().slice(0,10);
};
const dateOnly=(value:unknown)=>value?new Date(text(value)).toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'}):'—';
const dateToIso=(value:FormDataEntryValue|null)=>new Date(String(value??'')).toISOString();
const limitNames=new Map([['нпа','НПА'],['закупки','Закупки'],['торги','Торги'],['бухучет','Бухучёт'],['претензии','Претензии']]);

export function LiveContracts(){
  const router=useRouter();
  const [creating,setCreating]=useState(false),[tenant,setTenant]=useState(''),[search,setSearch]=useState(''),[submittedSearch,setSubmittedSearch]=useState(''),[statusId,setStatusId]=useState(''),[createStatusId,setCreateStatusId]=useState(''),[createServicePackageId,setCreateServicePackageId]=useState(''),[packageId,setPackageId]=useState(''),[customerFilter,setCustomerFilter]=useState(''),[startsAfter,setStartsAfter]=useState(''),[finishesBefore,setFinishesBefore]=useState(''),[skip,setSkip]=useState(0),[pageSize,setPageSize]=useState(10),[filtersOpen,setFiltersOpen]=useState(false),[notice,setNotice]=useState('');
  const [now,setNow]=useState(0);
  const [saving,setSaving]=useState(false);
  useEffect(()=>{const timer=window.setTimeout(()=>setNow(Date.now()),0);return()=>window.clearTimeout(timer);},[]);
  const [startsAt]=useState(()=>localDateInput(new Date())),[finishesAt]=useState(()=>{const date=new Date();date.setFullYear(date.getFullYear()+1);return localDateInput(date);});
  const me=useApi<{roles:string[];specialistId:string|null}>('me');
  const tenantProfiles=useApi<Row[]>('tenant-profiles/tenant-profile-list','nest',creating);
  const statuses=useApi<Row[]>('catalogs/contract-statuses','nest',filtersOpen);
  const tenantStatuses=useApi<Row[]>(`catalogs/contract-statuses?tenantId=${encodeURIComponent(tenant)}`,'nest',creating&&Boolean(tenant));
  const packages=useApi<Row[]>('catalogs/service-packages','nest');
  const constraints=useApi<Row[]>('catalogs/constraint-types','nest');
  const tagCatalog=useApi<Row[]>('tags/popular-by-ticket-tag','nest',creating);
  const query=new URLSearchParams({skipCount:String(skip),maxResultCount:String(pageSize),sorting:'tenantProfileShortName asc'});
  const isSalesManager=me.data?.roles.includes('Менеджер Отдела Продаж')??false;
  const managerId=isSalesManager?me.data?.specialistId:undefined;
  const managerProfileMissing=isSalesManager&&!managerId;
  if(managerId)query.set('managerId',managerId);
  if(submittedSearch.trim())query.set('searchName',submittedSearch.trim());
  if(statusId)query.set('searchStatusId',statusId);
  if(packageId)query.set('searchServicePackageId',packageId);
  if(customerFilter)query.set('searchTenantProfileShortName',customerFilter);
  if(startsAfter)query.set('searchContractStartDate',startsAfter+'T00:00:00.000Z');
  if(finishesBefore)query.set('searchContractFinishDate',finishesBefore+'T23:59:59.999Z');
  const reportQuery=new URLSearchParams(query);
  const {data,error,reload}=useApi<Page>(`contracts?${query}`,'nest',Boolean(me.data)&&!managerProfileMissing);
  const createStatuses=(tenantStatuses.data??[]).filter(status=>text(status.tenantId)===tenant);
  const selectedStatusId=createStatusId||text(createStatuses.find(status=>text(status.code).toLowerCase()==='in progress')?.id);
  const statusPlaceholder=!tenant?'Сначала выберите клиента':tenantStatuses.error?'Не удалось загрузить статусы':!tenantStatuses.data?'Загрузка статусов…':!createStatuses.length?'Нет статусов для клиента':'Выберите статус';
  const canSubmit=Boolean(tenant&&selectedStatusId&&packages.data?.length&&constraints.data&&tagCatalog.data);
  const pageCount=Math.max(1,Math.ceil((data?.totalCount??0)/pageSize));
  const visiblePages=[skip/pageSize-1,skip/pageSize,skip/pageSize+1].filter(value=>value>=0&&value<pageCount);
  const activeFilterCount=Number(Boolean(submittedSearch))+Number(Boolean(statusId))+Number(Boolean(customerFilter))+Number(Boolean(packageId))+Number(Boolean(startsAfter))+Number(Boolean(finishesBefore));
  const formattedCount=data?.totalCount.toLocaleString('ru-RU')??'…';

  async function create(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(!canSubmit||saving)return;
    const form=new FormData(event.currentTarget);setNotice('');setSaving(true);
    try{
      const contract=await saveContractLegacySequence({
        name:String(form.get('name')??''),tenantId:tenant,statusId:String(form.get('statusId')??''),
        startsAt:String(form.get('startsAt')??''),endsAt:String(form.get('endsAt')??''),
        servicePackageId:String(form.get('servicePackageId')??'00000000-0000-0000-0000-000000000000'),
        tags:form.getAll('tags').map(String),
        limits:(constraints.data??[]).filter(constraint=>limitNames.has(text(constraint.name).toLowerCase())).map(constraint=>({
          name:text(constraint.name).toLowerCase(),constraintTypeId:text(constraint.id),max:Number(form.get('limit-'+text(constraint.id))??0),
        })),
      },(path,body)=>nestBackend(path,'POST',body));
      setCreating(false);router.push(`/contracts/${contract.id}`);
    }catch(error){setNotice(error instanceof LegacyContractCreateError?`Договор создан, но дополнительные данные сохранены не полностью: ${error.message}`:(error as Error).message);reload();}
    finally{setSaving(false);}
  }
  if(me.error)return <ErrorBox error={me.error}/>;
  if(!me.data)return <section className="panel" role="status">Загрузка договоров…</section>;
  if(managerProfileMissing)return <ErrorBox error="Для фильтрации договоров не найден профиль менеджера."/>;
  if(error)return <ErrorBox error={error}/>;
  return <div>
    <PageHeading title={`Договоры (${formattedCount})`} breadcrumbs={[{label:'Договоры'}]}/>
    <section className="panel customer-directory contract-directory">
      <div className="customer-directory-toolbar">
        <div className="customer-directory-actions">
          <a className="secondary-button customer-excel-button" download href={reportHref('/api/v1/reports/contracts',reportQuery)}><span className="customer-directory-asset customer-excel-asset" aria-hidden="true"/>Открыть в Excel</a>
          <button className="primary-button customer-create-button" onClick={()=>setCreating(value=>!value)}>{creating?'Скрыть форму':'Добавить новый контракт'}</button>
        </div>
        <div className="customer-directory-search-actions">
          <button type="button" className="icon-button customer-filter-button" aria-label={`Фильтры${activeFilterCount?`: активно ${activeFilterCount}`:''}`} aria-expanded={filtersOpen} onClick={()=>setFiltersOpen(value=>!value)}><span className="customer-directory-asset customer-filter-asset" aria-hidden="true"/></button>
          <form className="customer-search-box" onSubmit={event=>{event.preventDefault();setSubmittedSearch(search.trim());setSkip(0);}}>
            <label className="customer-search-input"><span className="customer-directory-asset customer-search-asset" aria-hidden="true"/><input aria-label="Поиск договоров" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Поиск"/></label>
            <button type="submit">Найти</button>
          </form>
        </div>
      </div>
      {filtersOpen&&<form className="contract-filter-panel" aria-label="Фильтры договоров" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);setStatusId(String(form.get('statusId')??''));setCustomerFilter(String(form.get('customer')??''));setPackageId(String(form.get('packageId')??''));setStartsAfter(String(form.get('startsAfter')??''));setFinishesBefore(String(form.get('finishesBefore')??''));setFiltersOpen(false);setSkip(0);}}>
        <label>Статус<select name="statusId" defaultValue={statusId}><option value="">Все статусы</option>{statuses.data?.map(status=><option key={text(status.id)} value={text(status.id)}>{text(status.title)}</option>)}</select></label>
        <label>Название клиента<input name="customer" defaultValue={customerFilter}/></label>
        <label>Пакет услуг<select name="packageId" defaultValue={packageId}><option value="">Все пакеты</option>{packages.data?.map(item=><option key={text(item.id)} value={text(item.id)}>{text(item.name)}</option>)}</select></label>
        <label>Дата начала<input name="startsAfter" type="date" defaultValue={startsAfter}/></label>
        <label>Дата окончания<input name="finishesBefore" type="date" defaultValue={finishesBefore}/></label>
        <div className="contract-filter-actions"><button className="primary-button">Применить фильтры</button><button type="button" className="secondary-button" onClick={()=>{setStatusId('');setCustomerFilter('');setPackageId('');setStartsAfter('');setFinishesBefore('');setSearch('');setSubmittedSearch('');setFiltersOpen(false);setSkip(0);}}>Сбросить</button></div>
      </form>}
      {creating&&<form className="contract-directory-create" aria-label="Новый договор" onSubmit={create}>
        <label>Наименование<input name="name" required maxLength={256}/></label>
        <label>Клиент<select required value={tenant} onChange={event=>{setTenant(event.target.value);setCreateStatusId('');}}><option value="">Выберите клиента</option>{[...(tenantProfiles.data??[])].sort((left,right)=>text(left.shortName).localeCompare(text(right.shortName),'ru')).map(customer=><option key={text(customer.id)} value={text(customer.id)}>{text(customer.shortName)}</option>)}</select></label>
        <label>Начало<input name="startsAt" type="date" required defaultValue={startsAt}/></label>
        <label>Окончание<input name="endsAt" type="date" required defaultValue={finishesAt}/></label>
        <label>Статус<select name="statusId" required disabled={!createStatuses.length} value={selectedStatusId} onChange={event=>setCreateStatusId(event.target.value)}><option value="">{statusPlaceholder}</option>{createStatuses.map(status=><option key={text(status.id)} value={text(status.id)}>{text(status.title)}</option>)}</select></label>
        <label>Пакет услуг<select name="servicePackageId" value={createServicePackageId||text(packages.data?.[0]?.id)} onChange={event=>setCreateServicePackageId(event.target.value)}>{packages.data?.map(servicePackage=><option key={text(servicePackage.id)} value={text(servicePackage.id)}>{text(servicePackage.name)}</option>)}</select></label>
        {Boolean(tagCatalog.data?.length)&&<label className="contract-directory-create-tags">Теги<select name="tags" multiple size={Math.min(5,Math.max(3,tagCatalog.data?.length??3))}>{tagCatalog.data?.map(tag=><option key={text(tag.id)} value={text(tag.name)}>{text(tag.name)}</option>)}</select></label>}
        <fieldset className="contract-directory-create-limits"><legend>Лимиты</legend>
          {(constraints.data??[]).filter(item=>limitNames.has(String(item.name).toLowerCase())).map(item=><label key={text(item.id)}>{limitNames.get(String(item.name).toLowerCase())}<input name={'limit-'+text(item.id)} type="number" min={0} defaultValue={0}/></label>)}
        </fieldset>
        {(tenantProfiles.error||tagCatalog.error||constraints.error||packages.error||tenantStatuses.error)&&<p role="alert">Не удалось загрузить справочники. Обновите страницу и повторите попытку.</p>}
        <div className="contract-directory-create-actions"><button className="primary-button" disabled={!canSubmit||saving}>{saving?'Сохранение…':'Создать договор'}</button></div>
      </form>}
      <div className="table-scroll"><table className="data-table contract-directory-table"><thead><tr><th className="contract-status-column">Статус</th><th className="contract-client-column">Название клиента</th><th className="contract-name-column">Номер договора</th><th className="contract-package-column">Пакет услуг</th><th className="contract-start-column">Дата начала</th><th className="contract-finish-column">Дата окончания</th></tr></thead><tbody>
        {data?.items.map(row=>{const current=now>0&&new Date(text(row.contractFinishDate)).getTime()>=now;const servicePackages=Array.isArray(row.servicePackages)?row.servicePackages as Row[]:[];return <tr key={text(row.id)}><td className="contract-status-column"><span className="customer-status" role="img" aria-label={current?'Договор действует':'Договор завершён'}>{current?<span className="customer-directory-asset customer-status-active" aria-hidden="true"/>:<span className="customer-status-disabled" aria-hidden="true"/>}</span></td><td className="contract-client-column"><Link className="customer-name" href={'/contracts/'+text(row.id)} title={text(row.tenantProfileShortName)}>{text(row.tenantProfileShortName)||'Без названия'}</Link></td><td className="contract-name-column"><span title={text(row.name)}>{text(row.name)||'Без номера'}</span></td><td className="contract-package-column"><div className="customer-package-list">{servicePackages.length?servicePackages.map((item,index)=>{const packageColor=text(item.style).match(/#[\da-f]{3,8}\b/i)?.[0];return <span key={`${text(item.id)}-${index}`} className="customer-package-badge" style={packageColor?{backgroundColor:packageColor}:undefined}>{text(item.name)}</span>}):'Отсутствует'}</div></td><td className="contract-start-column">{dateOnly(row.contractStartDate)}</td><td className="contract-finish-column">{dateOnly(row.contractFinishDate)}</td></tr>})}
        {!data?.items.length&&<tr><td colSpan={6}>Договоры не найдены.</td></tr>}
      </tbody></table></div>
      <div className="customer-directory-footer contract-directory-footer"><div className="customer-page-size"><span>Показать</span><select aria-label="Записей на странице" value={pageSize} onChange={event=>{setPageSize(Number(event.target.value));setSkip(0);}}>{[10,25,50,75,100].map(size=><option key={size} value={size}>{size}</option>)}</select><span>записей</span></div><nav className="customer-pagination" aria-label="Страницы договоров"><button aria-label="Первая страница" disabled={!skip} onClick={()=>setSkip(0)}>«</button><button aria-label="Предыдущая страница" disabled={!skip} onClick={()=>setSkip(value=>Math.max(0,value-pageSize))}>‹</button>{visiblePages.map(pageNumber=><button key={pageNumber} className={pageNumber===skip/pageSize?'active':''} aria-current={pageNumber===skip/pageSize?'page':undefined} onClick={()=>setSkip(pageNumber*pageSize)}>{pageNumber+1}</button>)}<button aria-label="Следующая страница" disabled={!data||(skip+pageSize)>=data.totalCount} onClick={()=>setSkip(value=>value+pageSize)}>›</button><button aria-label="Последняя страница" disabled={!data||(skip+pageSize)>=data.totalCount} onClick={()=>setSkip(Math.max(0,(pageCount-1)*pageSize))}>»</button></nav></div>
      <p role="status">{notice}</p>
    </section>
  </div>;
}

export function LiveContractDetails({id}:{id:string}){
  const router=useRouter();
  const auth=useApi<{permissions:string[]}>('auth/me','nest');
  const {data,error,reload}=useApi<Row&{servicePackages:Row[];settings:Row[];tags:Row[]}>(`contracts/${id}`,'nest');
  const statuses=useApi<Row[]>(`catalogs/contract-statuses${data?.tenantId?`?tenantId=${encodeURIComponent(text(data.tenantId))}`:''}`,'nest');
  const packages=useApi<Row[]>('catalogs/service-packages','nest');
  const settings=useApi<Row[]>(`contracts/${id}/settings`,'nest');
  const {canEdit,canCreatePackage,canDelete,canEditTags,canDeleteTags}=contractActionPermissions(auth.data?.permissions??[]);
  const [editing,setEditing]=useState(false),[tag,setTag]=useState(''),[packageId,setPackageId]=useState(''),[notice,setNotice]=useState('');
  if(error)return <section className="panel" role="alert">{error}</section>;
  if(!data)return <section className="panel" role="status">Загрузка договора…</section>;
  async function save(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(!canEdit)return;const form=new FormData(event.currentTarget);
    try{await nestBackend(`contracts/${id}`,'PUT',{
      name:form.get('name'),tenantId:data!.tenantId,statusId:form.get('statusId'),contractPayer:form.get('contractPayer'),
      creationTime:dateToIso(form.get('creationTime')),
      contractStartDate:dateToIso(form.get('startsAt')),contractFinishDate:dateToIso(form.get('endsAt')),
    });setEditing(false);reload();setNotice('Изменения сохранены');}catch(error){setNotice((error as Error).message);}
  }
  async function addPackage(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(!canCreatePackage)return;
    try{await nestBackend(`contracts/${id}/service-packages`,'POST',{servicePackageId:packageId});setPackageId('');reload();setNotice('Пакет добавлен');}catch(error){setNotice((error as Error).message);}
  }
  async function addTag(event:React.FormEvent<HTMLFormElement>){
    event.preventDefault();if(!canEditTags)return;try{await nestBackend(`contracts/${id}/tags`,'POST',{name:tag});setTag('');reload();setNotice('Тег добавлен');}catch(error){setNotice((error as Error).message);}
  }
  async function deleteContract(){
    if(!canDelete)return;
    if(!window.confirm('Удалить договор? Он будет помечен удалённым.'))return;
    try{await nestBackend(`contracts/${id}`,'DELETE');router.push('/contracts');}catch(error){setNotice((error as Error).message);}
  }
  return <div>
    <PageHeading title={text(data.name)} breadcrumbs={[{label:'Договоры',href:'/contracts'},{label:text(data.name)}]}/>
    <section className="panel">
      <div className="toolbar"><p>{dateOnly(data.contractStartDate)} — {dateOnly(data.contractFinishDate)} · {text(data.statusTitle)} · Регистрация в ЛК: {dateOnly(data.creationTime)}</p>{canEdit&&<button className="secondary-button" onClick={()=>setEditing(value=>!value)}>{editing?'Закрыть редактирование':'Редактировать'}</button>}{canDelete&&<button className="secondary-button" onClick={()=>void deleteContract()}>Удалить договор</button>}</div>
      {editing&&canEdit&&<form className="details-grid" onSubmit={save}>
        <label>Наименование<input name="name" required maxLength={256} defaultValue={text(data.name)}/></label>
        <label>Статус<select name="statusId" required defaultValue={text(data.statusId)}>{statuses.data?.map(status=><option key={text(status.id)} value={text(status.id)}>{text(status.title)}</option>)}</select></label>
        <label>Начало<input name="startsAt" type="date" required defaultValue={localDateInput(data.contractStartDate)}/></label>
        <label>Окончание<input name="endsAt" type="date" required defaultValue={localDateInput(data.contractFinishDate)}/></label>
        <label>Дата регистрации в ЛК<input name="creationTime" type="date" required defaultValue={localDateInput(data.creationTime)}/></label>
        <label>Плательщик<input name="contractPayer" maxLength={2000} defaultValue={text(data.contractPayer)}/></label>
        <button className="primary-button">Сохранить</button>
      </form>}
      <h2>Пакеты услуг</h2>
      <Table items={data.servicePackages} fields={[["name","Пакет"],["contractStartDate","Начало"],["contractFinishDate","Окончание"]]}/>
      {canCreatePackage&&<form className="toolbar" onSubmit={addPackage}>
        <label>Добавить пакет<select required value={packageId} onChange={event=>setPackageId(event.target.value)}><option value="">Выберите пакет</option>{packages.data?.map(item=><option key={text(item.id)} value={text(item.id)}>{text(item.name)}</option>)}</select></label>
        <button className="primary-button" disabled={!packageId}>Добавить</button>
      </form>}
      {canDelete&&data.servicePackages.map(item=><button key={text(item.id)} className="secondary-button" onClick={()=>void nestBackend(`contracts/${id}/service-packages/${text(item.id)}`,'DELETE').then(()=>{reload();setNotice('Пакет удалён');}).catch(error=>setNotice(error.message))}>Убрать пакет {text(item.name)}</button>)}
      <h2>Теги</h2>
      <div className="toolbar">{data.tags.map(item=><span key={text(item.id)}>{text(item.name)} {canDeleteTags&&<button aria-label={'Удалить тег '+text(item.name)} onClick={()=>void nestBackend(`contracts/${id}/tags/${text(item.id)}`,'DELETE').then(()=>{reload();setNotice('Тег удалён');}).catch(error=>setNotice(error.message))}>×</button>}</span>)}</div>
      {canEditTags&&<form className="toolbar" onSubmit={addTag}><label>Добавить тег<input value={tag} onChange={event=>setTag(event.target.value)}/></label><button className="primary-button">Добавить</button></form>}
      <h2>Лимиты</h2>
      {canEdit&&(settings.data??[]).map(item=><form key={text(item.constraintTypeId)} className="toolbar" onSubmit={event=>{event.preventDefault();const form=new FormData(event.currentTarget);void nestBackend(`contracts/${id}/limits`,'POST',{constraintTypeId:item.constraintTypeId,max:Number(form.get('max'))}).then(()=>{reload();setNotice('Лимит сохранён');}).catch(error=>setNotice(error.message));}}>
        <label>{text(item.constraintTypeName)}<input key={text(item.max)} name="max" type="number" min={0} required defaultValue={Number(item.max??0)}/></label><button className="primary-button">Сохранить</button>
      </form>)}
      <p role="status">{notice}</p>
    </section>
  </div>;
}
