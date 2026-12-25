"use client";
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { nestBackend, useApi } from '@/views/backend/ui/live-staff';
import { PageHeading } from '@/shared/ui/page-heading/page-heading';
import { NewDesignIcon } from '@/shared/ui/design-icon/new-design-icon';
import { ConfirmDialog } from '@/shared/ui/confirm-dialog/confirm-dialog';
import { generateCustomerPassword } from '@/views/customers/model/customer-password';
import {
  customerSubordinateSearchPath,
} from '@/views/customers/model/customer-subordinate-search';
import '@fontsource-variable/inter';
import './customer-editor.css';

type Row=Record<string,unknown>;
type Contact={fullName:string;jobPost:string;phone:string;email:string;birthday:string|null;userName:string;password:string};
type Editor={company:{LongName:string;ShortName:string;DisplayName:string;INNNumber:string;KPPNumber:string;PhoneNumber:string;Email:string;SiteUrl:string;Description:string;RegionId:string|null;Address:string;CommentNotes:string};contact:Contact|null;responsibleManagerId:string|null;meta:{organizationType:string;networkEdition:string;subordinateIds:string[];bitrixUrl:string};subordinateOptions:Array<{id:string;shortName:string|null;longName:string|null}>};
const empty:Editor={company:{LongName:'',ShortName:'',DisplayName:'',INNNumber:'',KPPNumber:'',PhoneNumber:'',Email:'',SiteUrl:'',Description:'',RegionId:null,Address:'',CommentNotes:''},contact:null,responsibleManagerId:null,meta:{organizationType:'administration',networkEdition:'',subordinateIds:[],bitrixUrl:''},subordinateOptions:[]};
const blankContact:Contact={fullName:'',jobPost:'',phone:'',email:'',birthday:null,userName:'',password:''};
const name=(row:Row)=>[row.lastName,row.firstName,row.middleName].filter(Boolean).join(' ');
export function CustomerEditorPage({id}:{id?:string}){
  const {data,error,reload}=useApi<Editor>(id?`customers/${id}/edit-form`:'', 'nest',Boolean(id));
  if(id&&error)return <section className="panel" role="alert"><p>{error}</p><button type="button" className="secondary-button" onClick={reload}>Повторить загрузку</button></section>;
  if(id&&!data)return <section className="panel" role="status">Загрузка клиента…</section>;
  return <CustomerEditor key={id??'new'} id={id} initial={id?data!:empty}/>;
}
function CustomerEditor({id,initial}:{id?:string;initial:Editor}){
  const router=useRouter(),[value,setValue]=useState<Editor>(initial),[contact,setContact]=useState<Contact>(initial.contact??blankContact),[busy,setBusy]=useState(false),[deleting,setDeleting]=useState(false),[confirmDeleteOpen,setConfirmDeleteOpen]=useState(false),[contactPasswordVisible,setContactPasswordVisible]=useState(false),[error,setError]=useState(''),[subordinateQuery,setSubordinateQuery]=useState(''),[subordinateSearch,setSubordinateSearch]=useState(''),[subordinateLabels,setSubordinateLabels]=useState<Record<string,string>>(()=>Object.fromEntries(initial.subordinateOptions.map(item=>[item.id,item.shortName||item.longName||item.id])));
  const subordinateRequest=customerSubordinateSearchPath(subordinateSearch) ?? 'customers?skipCount=0&maxResultCount=1000';
  const auth=useApi<{permissions:string[]}>('auth/me','nest'),regions=useApi<{items:Row[]}>('catalogs/regions','nest'),managers=useApi<Row[]>('specialists','nest'),companies=useApi<{items:Row[];totalCount:number}>(subordinateRequest,'nest');
  useEffect(()=>{const timer=window.setTimeout(()=>setSubordinateSearch(subordinateQuery.trim()),250);return()=>window.clearTimeout(timer);},[subordinateQuery]);
  const canDelete=Boolean(id&&auth.data?.permissions.includes('CustomerManagement.Delete'));
  function company(key:keyof Editor['company'],next:string|null){setValue(v=>({...v,company:{...v.company,[key]:next}}));}
  function meta(key:keyof Editor['meta'],next:string|string[]){setValue(v=>({...v,meta:{...v.meta,[key]:next}}));}
  function contactField(key:keyof Contact,next:string|null){setContact(v=>({...v,[key]:next}));}
  async function save(event:React.FormEvent){
    event.preventDefault();
    if(busy)return;
    if(subordinateQuery.trim()){setError('Выберите подведомственную организацию из списка или очистите поиск.');return;}
    if(!id&&contact.email===contact.password){setError('E-mail и пароль не должны совпадать.');return;}
    setBusy(true);setError('');
    try{const hasContact=Object.values(contact).some(v=>Boolean(v));const companyPayload=id?value.company:Object.fromEntries(Object.entries(value.company).filter(([key])=>key!=='DisplayName'));const payload={company:companyPayload,responsibleManagerId:value.responsibleManagerId,meta:value.meta,contact:hasContact?contact:null};const result=await nestBackend<{id:string}>(id?`customers/${id}/edit-form`:'customers/editor',id?'PUT':'POST',payload);router.push('/customers/'+result.id);router.refresh();}
    catch(e){setError(e instanceof Error?e.message:'Не удалось сохранить клиента');setBusy(false);}
  }
  async function deleteCustomer(){
    if(busy||!id||!canDelete)return;
    setConfirmDeleteOpen(false);
    setBusy(true);setDeleting(true);setError('');
    try{await nestBackend(`customers/${id}`,'DELETE');router.push('/customers');router.refresh();}
    catch(e){setError(e instanceof Error?e.message:'Не удалось удалить клиента');setBusy(false);setDeleting(false);}
  }
  const contactEnabled=Object.values(contact).some(v=>Boolean(v));
  const availableSubordinates=companies.data?.items.filter(c=>c.id!==id&&!value.meta.subordinateIds.includes(String(c.id)))??[];
  function field(label:string,control:ReactNode,nested=false){return <div className={`customer-form-row${nested?' customer-form-row--nested':''}`}><label>{label}</label><div>{control}</div></div>;}
  const input=(key:keyof Editor['company'],placeholder:string,required=false,type='text')=><input aria-label={key==='Email'?'E-mail организации':key==='PhoneNumber'?'Телефон организации':placeholder} name={key} type={type} required={required} value={value.company[key]??''} onChange={e=>company(key,e.target.value)} placeholder={placeholder} maxLength={key==='ShortName'?1000:2000}/>;
  const contactInput=(key:keyof Contact,label:string,placeholder:string,type='text',required=false)=><input aria-label={label} type={type} required={required&&(contactEnabled||!id)} value={contact[key]??''} onChange={e=>contactField(key,key==='birthday'?e.target.value||null:e.target.value)} placeholder={placeholder} autoComplete={key==='password'?'new-password':'off'} minLength={key==='password'?8:undefined} maxLength={key==='phone'?16:key==='password'&&!id?128:key==='password'?1024:256}/>;
  return <div className="customer-editor"><PageHeading title={id?'Редактирование клиента':'Новый клиент'} breadcrumbs={[{label:'Клиенты',href:'/customers'},{label:id?'Редактирование клиента':'Добавить нового клиента'}]}/>
    <form method="post" className="panel customer-editor-panel" onSubmit={save}><h2>{id?'Редактирование клиента:':'Новый клиент:'}</h2>{(regions.error||managers.error)&&<div className="customer-form-error" role="alert"><p>{regions.error||managers.error}</p><button type="button" className="secondary-button" disabled={busy} onClick={()=>{regions.reload();managers.reload();}}>Повторить загрузку справочников</button></div>}<fieldset disabled={busy}>
      {field('Наименование',input('LongName','Введите наименование организации',true))}
      {field('Краткое наименование',input('ShortName','Введите краткое наименование организации',true))}
      {id&&field('Отображаемое имя',input('DisplayName','Введите отображаемое имя',true))}
      {field('Тип организации',<select aria-label="Тип организации" className="customer-form-select" value={value.meta.organizationType} onChange={e=>meta('organizationType',e.target.value)}>{[['administration','Администрация'],['institution','Учреждения (МУП, МКУ, МБУ)'],['education','Образовательные учреждения'],['commercial','Коммерческие организации (ООО, АО, ИП, ФЛ)']].map(([key,title])=><option key={key} value={key}>{title}</option>)}</select>)}
      {field('ИНН / КПП',<div className="customer-inn-pair">{input('INNNumber','Введите ИНН организации')}<span>/</span>{input('KPPNumber','Введите КПП организации')}</div>)}
      {field('Телефон',input('PhoneNumber','Введите телефон организации'))}
      {field('E-mail',input('Email','Введите e-mail организации'))}
      {field('Сайт',<div className="customer-site-pair">{input('SiteUrl','Введите адрес сайта организации')}<label htmlFor="network-edition">СИ:</label><input id="network-edition" value={value.meta.networkEdition} onChange={e=>meta('networkEdition',e.target.value)} placeholder="Введите данные сетевого издания"/></div>)}
      {field('Регион',<select aria-label="Регион" className="customer-form-select" value={value.company.RegionId??''} onChange={e=>company('RegionId',e.target.value||null)}><option value="">Выберите регион</option>{regions.data?.items.map(r=><option key={String(r.id)} value={String(r.id)}>{String(r.name)}</option>)}</select>)}
      {field('Адрес',input('Address','Введите адрес организации',true))}
      {field('Подведы',<div><div>
        <input type="search" aria-label="Поиск подведомственной организации" value={subordinateQuery}
          onChange={event=>setSubordinateQuery(event.target.value)} placeholder="Поиск среди клиентов по названию (от 2 букв)"/>
        <select className="customer-form-select" aria-label="Подведомственная организация" value=""
          onChange={event=>{
            const childId=event.target.value;
            const child=availableSubordinates.find(item=>item.id===childId);
            if(!child)return;
            meta('subordinateIds',[...value.meta.subordinateIds,childId]);
            setSubordinateLabels(labels=>({...labels,[childId]:String(child.shortName||child.longName||childId)}));
            setSubordinateQuery('');
            setSubordinateSearch('');
            setError('');
          }}>
          <option value="" disabled>{companies.error?'Список недоступен':!companies.data?'Загрузка списка…':availableSubordinates.length?'Выберите клиента для добавления':'Клиенты не найдены'}</option>
          {availableSubordinates.map(child=><option key={String(child.id)} value={String(child.id)}>{String(child.shortName||child.longName)} {child.innNumber ? ' · ИНН '+String(child.innNumber) : ''}</option>)}
        </select>
        {companies.error&&<small role="alert">{companies.error}</small>}
      </div>{value.meta.subordinateIds.length>0&&<ul className="customer-selected-companies">{value.meta.subordinateIds.map(child=><li key={child}>{String(subordinateLabels[child]??companies.data?.items.find(c=>c.id===child)?.shortName??child)}<button type="button" aria-label="Убрать подведомственную организацию" onClick={()=>meta('subordinateIds',value.meta.subordinateIds.filter(v=>v!==child))}>×</button></li>)}</ul>}</div>)}
      {field('Контактное лицо',contactInput('fullName','ФИО контактного лица','Введите ФИО контактного лица','text',true))}
      {field('Должность',contactInput('jobPost','Должность контактного лица','Введите должность контактного лица','text',true),true)}
      {field('Телефон',contactInput('phone','Телефон контактного лица','Введите телефон контактного лица'),true)}
      {field('E-mail',contactInput('email','E-mail контактного лица','Введите e-mail контактного лица','email',true),true)}
      {field('Дата рождения',contactInput('birthday','Дата рождения контактного лица','Введите дату рождения контактного лица','date'),true)}
      {field('Логин',contactInput('userName','Логин контактного лица','Введите логин контактного лица','text',true),true)}
      {field('Пароль',<div className="customer-contact-password"><div><input aria-label="Пароль контактного лица" type={contactPasswordVisible?'text':'password'} required={!initial.contact&&(!id||contactEnabled)} minLength={8} maxLength={!id?128:1024} autoComplete="new-password" value={contact.password} placeholder={id?'Оставьте пустым, чтобы сохранить пароль':'Введите пароль контактного лица'} onChange={e=>contactField('password',e.target.value)}/><button type="button" className="secondary-button" aria-label={contactPasswordVisible?'Скрыть пароль':'Показать пароль'} aria-pressed={contactPasswordVisible} onClick={()=>setContactPasswordVisible(visible=>!visible)}>{contactPasswordVisible?'Скрыть':'Показать'}</button></div><button type="button" className="customer-generate-password" onClick={()=>{contactField('password',generateCustomerPassword());setContactPasswordVisible(true);}}>Сгенерировать пароль</button></div>,true)}
      {field('Ответственный',<select aria-label="Ответственный" value={value.responsibleManagerId??''} onChange={e=>setValue(v=>({...v,responsibleManagerId:e.target.value||null}))}><option value="">Выберите ответственного сотрудника</option>{managers.data?.map(m=><option key={String(m.id)} value={String(m.id)}>{name(m)}</option>)}</select>)}
      {field('Примечание',input('CommentNotes','Примечания по текущему клиенту'))}
      {id&&field('Ссылка на Битрикс',<input aria-label="Ссылка на Битрикс" type="url" value={value.meta.bitrixUrl} onChange={e=>meta('bitrixUrl',e.target.value)} placeholder="https://…"/>)}
    </fieldset>{error&&<p className="customer-form-error" role="alert">{error}</p>}<footer><Link href={id?'/customers/'+id:'/customers'} className="secondary-button"><span className="customer-back-icon"><NewDesignIcon file="8adea.svg"/></span>Отменить</Link><button className="primary-button" disabled={busy}>{busy?(deleting?'Удаление…':'Сохранение…'):id?'Сохранить':'Создать'}</button>{canDelete&&<button type="button" className="danger-button" disabled={busy} onClick={()=>setConfirmDeleteOpen(true)}>{deleting?'Удаление…':'Удалить клиента'}</button>}</footer></form>
    <ConfirmDialog open={confirmDeleteOpen} title="Удалить клиента?" description="Вы действительно хотите удалить клиента?" onCancel={()=>setConfirmDeleteOpen(false)} onConfirm={()=>void deleteCustomer()}/>
  </div>;
}
