import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
const database=process.env.BACKEND_TEST_DATABASE_URL;
assert.ok(database?.includes('/backend_test'),'Set BACKEND_TEST_DATABASE_URL to the isolated verification database');
async function availablePort() {
  const probe = createServer();
  probe.listen(0, '127.0.0.1');
  await once(probe, 'listening');
  const { port } = probe.address();
  await new Promise(resolve => probe.close(resolve));
  return port;
}
const port = await availablePort();
let nestPort = await availablePort();
while (nestPort === port) nestPort = await availablePort();
const origin=`http://127.0.0.1:${port}`;let log='';
const nestApi = `http://127.0.0.1:${nestPort}/api`;
const nest = spawn(process.execPath, ['dist/main.js'], {
  cwd: fileURLToPath(new URL('../../backend/', import.meta.url)),
  windowsHide: true,
  env: { ...process.env, DATABASE_URL: database, APP_URL: origin, NODE_ENV: 'production', HOST: '127.0.0.1', PORT: String(nestPort) },
});
let nestLog = '';
nest.stdout.on('data', data => { nestLog = (nestLog + data).slice(-6000); });
nest.stderr.on('data', data => { nestLog = (nestLog + data).slice(-6000); });
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{cwd:process.cwd(),windowsHide:true,env:{...process.env,DATABASE_URL:database,APP_URL:origin,NODE_ENV:'production',NEST_API_BASE_URL:nestApi}});
child.stdout.on('data',data=>{log=(log+data).slice(-6000);});child.stderr.on('data',data=>{log=(log+data).slice(-6000);});
const request=(path,{method='GET',body,cookie,source=origin}={})=>fetch(origin+path,{method,headers:{...(cookie?{Cookie:cookie}:{}),...(method!=='GET'?{Origin:source}:{}),...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(15000)});
try{
  let ready=false;
  for(let attempt=0;attempt<120;attempt++){
    if(child.exitCode!==null)throw new Error('Next.js exited before startup: '+log);
    if(nest.exitCode!==null)throw new Error('NestJS exited before startup: '+nestLog);
    try{
      const [nextHealth, nestHealth] = await Promise.all([
        request('/api/ready'),
        fetch(`${nestApi}/health`, { signal: AbortSignal.timeout(2000) }),
      ]);
      if(nextHealth.ok && nestHealth.ok){ready=true;break;}
    }catch{}
    await new Promise(resolve=>setTimeout(resolve,250));
  }
  assert.ok(ready,`Both servers must be ready.\nNext.js: ${log}\nNestJS: ${nestLog}`);
  const loginPage = await request('/client/login');
  assert.equal(loginPage.status, 200);
  const loginHtml = await loginPage.text();
  assert.match(loginHtml, /name="username"/);
  assert.match(loginHtml, /name="password"/);
  assert.doesNotMatch(loginHtml, /name="(?:tenant|authenticatorCode|newPassword)"/);
  const oidcStart = await request('/api/auth/oidc/start');
  assert.equal(oidcStart.status, 302);
  assert.equal(oidcStart.headers.get('location'), '/client/login?error=oidc');
  assert.equal((await request('/api/v1/tickets')).status,401);
  assert.equal((await request('/api/auth/login',{method:'POST',source:'https://foreign.example',body:{userName:'integration-admin',password:'Integration-Admin-Password!'}})).status,403);
  const login=await request('/api/auth/login',{method:'POST',body:{userName:'integration-admin',password:'Integration-Admin-Password!'}});assert.equal(login.status,200,await login.text());
  const adminCookie=login.headers.get('set-cookie')?.split(';')[0];assert.ok(adminCookie);
  const session=await request('/api/auth/session',{cookie:adminCookie});assert.equal(session.status,200);const adminIdentity=await session.json();assert.ok(adminIdentity.roles.includes('admin'));
  const nestIdentity = await request('/api/nest/auth/me', { cookie: adminCookie });
  assert.equal(nestIdentity.status, 200);
  assert.ok((await nestIdentity.json()).roles.includes('admin'));
  const userPermissionsPath=`/api/v1/users/${adminIdentity.userId}/permissions`;
  const permissions = ['Ticket', 'Ticket.Edit', 'Ticket.Get', 'TicketHistory.Create'];
  assert.equal((await request(userPermissionsPath,{cookie:adminCookie,method:'PUT',body:{permissions}})).status,200);
  assert.deepEqual((await (await request(userPermissionsPath,{cookie:adminCookie})).json()).permissions,permissions.map(Name => ({ Name })));
  const list=await request('/api/v1/tickets',{cookie:adminCookie});assert.equal(list.status,200);const data=await list.json();assert.ok(data.items.length);
  const id=String(data.items.find(t=>t.Subject==='Вопрос').Id);
  assert.equal((await request(`/api/v1/tickets/${id}/description`,{cookie:adminCookie,method:'POST',source:'https://foreign.example',body:{description:'forged'}})).status,403);
  assert.equal((await request(`/api/v1/tickets/${id}/description`,{cookie:adminCookie,method:'POST',body:{description:'forged',CreatorId:'spoof'}})).status,400);
  assert.equal((await request('/api/v1/tickets?sort=Id%3BDROP%20TABLE%20Tickets',{cookie:adminCookie})).status,400);
  const clientLogin=await request('/api/auth/login',{method:'POST',body:{userName:'client',password:'Client-Password!'}});assert.equal(clientLogin.status,200,await clientLogin.text());
  const clientCookie=clientLogin.headers.get('set-cookie').split(';')[0];
  assert.equal((await request(userPermissionsPath,{cookie:clientCookie})).status,403);
  assert.equal((await request('/api/v1/permissions',{cookie:adminCookie})).status,200);
  assert.equal((await request('/api/v1/permissions',{cookie:clientCookie})).status,403);
  assert.equal((await request('/client/forgot-password')).status,200);
  assert.equal((await request('/client/reset-password')).status,200);
  assert.equal((await request('/api/v1/users',{cookie:clientCookie})).status,403);
  const details=await request(`/api/v1/tickets/${id}`,{cookie:clientCookie});assert.equal(details.status,200);const ticket=await details.json();assert.ok(ticket.history.every(h=>!h.IsInternal && h.Type!==5));assert.equal(ticket.Description,'Описание');
  const historyPage=await request(`/api/v1/tickets/${id}/history?take=1`,{cookie:clientCookie});assert.equal(historyPage.status,200);const history=await historyPage.json();assert.equal(history.items.length,1);assert.ok(history.totalCount>1);
  const edited=await request(`/api/v1/tickets/${id}`,{cookie:adminCookie,method:'PATCH',body:{subject:'HTTP parity edit'}});assert.equal(edited.status,200);
  assert.equal((await request(`/api/v1/tickets/${id}`,{cookie:adminCookie,method:'PATCH',body:{subject:'Вопрос'}})).status,200);
  const reply=await request(`/api/v1/tickets/${id}/reply`,{cookie:adminCookie,method:'POST',body:{description:'HTTP parity reply'}});
  assert.equal(reply.status,201,await reply.text());
  const inbox=await request('/api/v1/notifications',{cookie:clientCookie});assert.equal(inbox.status,200);assert.ok((await inbox.json()).items.some(n=>n.Title===`Ответ по заявке ${id}`));
  assert.equal((await request(`/api/v1/tickets/${id}/reply`,{cookie:clientCookie,method:'POST',body:{description:'forged',internal:true}})).status,403);
  assert.equal((await request(`/api/v1/tickets/${id}/read`,{cookie:clientCookie,method:'POST',body:{}})).status,201);
  const pdf=await request(`/api/v1/tickets/${id}/pdf`,{cookie:clientCookie});assert.equal(pdf.status,200);assert.equal(Buffer.from(await pdf.arrayBuffer()).subarray(0,4).toString(),'%PDF');
  assert.equal((await request('/api/auth/logout',{cookie:clientCookie,method:'POST'})).status,200);
  assert.equal((await request('/api/auth/session',{cookie:clientCookie})).status,401);
  assert.equal((await request('/api/auth/session',{cookie:adminCookie})).status,200);
  console.log('HTTP verification passed: login, sessions, CSRF, user permissions, tenant isolation, hidden history, PDF, logout');
}finally{
  await Promise.all([child, nest].map(async server => {
    if (server.exitCode !== null || server.signalCode !== null) return;
    const exited = once(server, 'exit');
    server.kill();
    await exited;
  }));
}
