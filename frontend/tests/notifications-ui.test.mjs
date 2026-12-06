import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { loadUI } from './helpers/load-ui.mjs';
const file=name=>fileURLToPath(new URL('../src/'+name,import.meta.url));
const {NotificationsPage}=loadUI(file('views/notifications/ui/notifications-page.tsx'));
const {NotificationsTable}=loadUI(file('widgets/notifications/ui/notifications-table.tsx'));
const {NotificationFeed}=loadUI(file('widgets/notifications/ui/notification-feed.tsx'));
const {DemoTicketSessionContext}=loadUI(file('shared/lib/access/demo-ticket-session.tsx'));
const {employeeTicketSession:session}=loadUI(file('shared/config/demo-ticket-sessions.ts'));
const {demoNotifications,notificationCategories}=loadUI(file('entities/notification/model/mock.ts'));
const {groupNotificationsByDate,notificationInitialStateFromSearchParams}=loadUI(file('entities/notification/model/notifications.ts'));

test('The employee notification page has personal unread links, categories, search and notification pagination labels',()=>{
 const html=renderToStaticMarkup(React.createElement(DemoTicketSessionContext.Provider,{value:{session,employee:true,ticketsHref:'/employee/tickets'}},React.createElement(NotificationsPage)));
 assert.ok(html.includes('href="/employee/tickets/128569"'));assert.ok(html.includes('href="/employee/tickets/128548#messages"'));
 assert.ok(!html.includes('href="/tickets/'));assert.ok(html.includes('Поиск по заголовку уведомления'));
 assert.ok(html.includes('Категории уведомлений'));assert.ok(html.includes('Страницы уведомлений'));
});
test('Unavailable notification destinations render no unsafe links and still offer marking read',()=>{
 const row={...demoNotifications[0],url:'javascript:alert(1)'};
 const html=renderToStaticMarkup(React.createElement(NotificationsTable,{rows:[row],categories:notificationCategories,selected:[],ticketsHref:'/tickets',ticketIds:[128569],onRead:()=>{},onSelect:()=>{}}));
 assert.ok(!html.includes('href='));assert.ok(!html.includes('javascript:'));assert.ok(html.includes('Прочитать'));assert.ok(html.includes('Связанная заявка недоступна'));
});
test('The client inbox uses the legacy authenticated redirect handler for each notification',()=>{
 const row={...demoNotifications.find(item=>item.identityUserId==='demo-client-graf'),identityUserId:'demo-client-graf'};
 const html=renderToStaticMarkup(React.createElement(NotificationsTable,{rows:[row],categories:notificationCategories,selected:[],ticketsHref:'/client/tickets',ticketIds:[165593],redirectThroughInbox:true,onRead:()=>{},onSelect:()=>{}}));
 assert.ok(html.includes('href="/Inbox?handler=Redirect&amp;id=demo-client-graf-1"'));
 assert.ok(!html.includes('/client/ticket?id=165593'));
});
test('Notification activity feed groups records by Moscow calendar day and keeps row order',()=>{
 const rows=[
  {...demoNotifications[0],createdAt:'2026-07-03T12:35:00+03:00'},
  {...demoNotifications[1],createdAt:'2026-07-03T09:10:00+03:00'},
  {...demoNotifications[2],createdAt:'2026-06-13T12:35:00+03:00'},
 ];
 const groups=groupNotificationsByDate(rows);
 assert.deepEqual(groups.map(group=>group.label),['3 июля 2026 г.','13 июня 2026 г.']);
 assert.deepEqual(groups.map(group=>group.rows.length),[2,1]);
 assert.equal(groups[0].rows[0].id,rows[0].id);
});
test('Rating notifications show the saved score and client comment in the activity feed',()=>{
 const row={...demoNotifications.find(item=>item.rating!==undefined),rating:4.5,ratingComment:'Комментарий клиента'};
 const html=renderToStaticMarkup(React.createElement(NotificationFeed,{rows:[row],categories:notificationCategories,categoryCounts:{},unreadCount:0,activeCategoryId:'',search:'',ticketsHref:'/employee/tickets',onCategory:()=>{},onSearchChange:()=>{},onSearch:()=>{},onOpen:()=>{}}));
 assert.ok(html.includes('Оценка 4.5 из 5'));
 assert.ok(html.includes('Комментарий клиента'));
 assert.ok(html.includes('notification-feed-message has-rating'));
 assert.ok(html.includes('notification-rating-comment'));
 assert.ok(html.indexOf('notification-rating-stars')<html.indexOf('notification-rating-comment'));
});
test('Legacy Inbox filters and zero-based pages survive redirect into the new notifications route',()=>{
 const state=notificationInitialStateFromSearchParams({status:'read',category:'cat-1',title:'договора',skipPage:'2'});
 assert.deepEqual(state,{status:'read',categoryId:'cat-1',title:'договора',page:3});
 const legacyStatus=notificationInitialStateFromSearchParams({statusId:'11111111-1111-4111-8111-111111111111'});
 assert.equal(legacyStatus.statusId,'11111111-1111-4111-8111-111111111111');
 assert.equal(legacyStatus.status,'unread');
 assert.equal(notificationInitialStateFromSearchParams({design:'original'}),undefined);
});
