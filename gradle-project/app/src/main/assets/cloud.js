/* SunDesk cloud mode: logins, organisations, roles. The database enforces every rule; this file mirrors them in the screens. */
(()=>{
'use strict';
const ROLE_NAMES={owner:'Owner',admin:'Admin',sales:'Sales',engineer:'Project engineer',technician:'Technician',accounts:'Accounts'};
/* must match private.level() in schema.sql: w all, own, lim limited fields, r read */
const list=(s,v)=>Object.fromEntries(s.split(' ').map(c=>[c,v]));
const MATRIX={
  sales:{...list('leads surveys designs proposals loans tasks','own'),config:'r'},
  engineer:{...list('surveys designs projects tasks vendors items pos moves amcs tickets readings','w'),...list('leads config','r')},
  technician:{...list('projects tasks tickets amcs','lim'),readings:'own',config:'r'},
  accounts:{...list('vendors items pos moves invoices payments expenses projectfin amcfin','w'),tasks:'own',...list('leads proposals loans projects amcs config','r')}
};
const SPLIT={projects:['projectfin',['value','gstPct']],amcs:['amcfin',['fee']],config:['config',['pricePerW','gstPct','om','terms']]};
let sb=null,ctx=null,session=null,members=[],invites=[],log=[],orgs=[],state='loading',message='',authTab='in',cursor=null,lastFull=0,inflight=0,needFull=false,raw={},ver={},chains={},epoch=0;

/* ---------- configuration ---------- */
function conf(){
  const c=window.SUNDESK_CONFIG||{};if(c.url&&c.key)return c;
  try{return JSON.parse(localStorage.getItem('sundesk-cloud')||'null')}catch(e){return null}
}
function badKey(k){
  if(/^sb_secret_/.test(k))return true;
  try{return JSON.parse(atob(k.split('.')[1].replace(/-/g,'+').replace(/_/g,'/'))).role==='service_role'}catch(e){return false}
}
const role=()=>ctx?.member&&ctx.member.active&&ctx.member.status==='active'?ctx.member.role:null;
const manager=()=>['owner','admin'].includes(role());
function level(c){const r=role();if(!r)return null;if(r==='owner'||r==='admin')return 'w';return MATRIX[r][c]||null}
function can(c,op='write'){const l=level(c);if(op==='read')return !!l;if(op==='full')return l==='w'||l==='own';return !!l&&l!=='r'}

/* ---------- data ---------- */
const key=(c,i)=>c+'/'+i;
function viewOf(c,id){
  const d=raw[c]?.[id];
  if(c==='projects'||c==='amcs'){if(!d)return null;return {...d,...(raw[SPLIT[c][0]]?.[id]||{})}}
  if(c==='config'&&id==='main'){const p=raw.config?.pricing;return d||p?{...(d||{}),...(p||{})}:null}
  return d||null;
}
function rebuild(){
  for(const c of COLLS){const o={};for(const id of Object.keys(raw[c]||{})){if(c==='config'&&id==='pricing')continue;const v=viewOf(c,id);if(v)o[id]=v}
    if(c==='config'&&!o.main){const v=viewOf(c,'main');if(v)o.main=v}S.data[c]=o}
}
const fail=e=>{
  const m=String(e?.message||e);
  if(m.startsWith('conflict'))return 'Someone else changed this record. The latest version is now shown, so please redo your change.';
  if(m.startsWith('denied:'))return 'Not allowed: '+m.slice(7).trim()+'.';
  if(m.startsWith('invalid:'))return 'Not saved: '+m.slice(8).trim()+'.';
  if(/fetch|network/i.test(m))return 'No connection. The change was not saved.';
  return m;
};
async function rpc(fn,args){const {data,error}=await sb.rpc(fn,args);if(error)throw error;return data}
async function pull(full){
  if(!role()||inflight)return;
  const mine=epoch,since=!full&&cursor?new Date(Date.parse(cursor)-15000).toISOString():null,rows=[];
  for(let from=0;;from+=1000){
    let q=sb.from('records').select('collection,id,data,deleted,updated_at').order('updated_at').order('collection').order('id').range(from,from+999);
    if(since)q=q.gt('updated_at',since);
    const {data,error}=await q;if(error)throw error;rows.push(...data);if(data.length<1000)break;
  }
  if(mine!==epoch||inflight)return; // a save started meanwhile; the next pull picks everything up
  if(!since){raw={};ver={};lastFull=Date.now()}
  let changed=!since;
  for(const r of rows){
    if(!cursor||Date.parse(r.updated_at)>Date.parse(cursor))cursor=r.updated_at;
    const k=key(r.collection,r.id);raw[r.collection]??={};
    if(r.deleted){if(ver[k]||raw[r.collection][r.id])changed=true;delete ver[k];delete raw[r.collection][r.id]}
    else if(ver[k]!==r.updated_at){changed=true;ver[k]=r.updated_at;raw[r.collection][r.id]=r.data}
  }
  if(changed){rebuild();scheduleRender()}
  // a change can reveal or hide related records for restricted roles, so reload everything on the next round
  if(since&&changed&&['sales','technician'].includes(role()))lastFull=0;
}
function send(c,id,body){
  const k=key(c,id),mine=epoch;inflight++;
  chains[k]=(chains[k]||Promise.resolve()).then(async()=>{
    if(mine!==epoch)return;
    try{
      if(body===null){await rpc('delete_record',{p_collection:c,p_id:id});delete ver[k]}
      else ver[k]=await rpc('save_record',{p_collection:c,p_id:id,p_data:body,p_base:ver[k]||null});
    }catch(e){toast(fail(e));needFull=true}
    if(mine!==epoch)return;
    inflight--;
    if(!inflight){const full=needFull;needFull=false;setTimeout(()=>full?refresh(true):pull(false).catch(()=>{}),full?50:300)}
  });
}
const same=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
function put(c,id,body){
  if(!can(c)){toast('Your role cannot change this.');return null}
  const sp=SPLIT[c],isCfg=c==='config';
  if(sp&&(!isCfg||id==='main')){
    const [other,keys]=sp,otherId=isCfg?'pricing':id,money={};
    for(const k of keys){if(k in body){money[k]=body[k];delete body[k]}}
    if(Object.keys(money).length&&can(other)){const next={...(raw[other]?.[otherId]||{}),...money};
      if(!same(next,raw[other]?.[otherId])){raw[other]??={};raw[other][otherId]=next;send(other,otherId,next)}}
  }
  if(level(c)==='own'&&c==='leads')body.owner=ctx.user_id;
  if(!same(body,raw[c]?.[id])){raw[c]??={};raw[c][id]=body;send(c,id,body)}
  rebuild();scheduleRender();return id;
}
const mayDelete=c=>{const r=role();return c!=='config'&&(manager()||(r==='accounts'&&['invoices','payments','expenses','pos'].includes(c))||(r==='engineer'&&['surveys','designs','tasks','tickets','readings'].includes(c))||(r==='sales'&&c==='designs'))};
function del(c,id){
  if(!mayDelete(c)){toast('Your role cannot delete this.');return}
  if(raw[c])delete raw[c][id];send(c,id,null);
  const other=SPLIT[c]?.[0];if(c!=='config'&&other&&raw[other]?.[id]){delete raw[other][id];send(other,id,null)}
  rebuild();scheduleRender();
}

/* ---------- session ---------- */
function clear(){raw={};ver={};cursor=null;members=[];invites=[];log=[];orgs=[];for(const c of COLLS)S.data[c]={}}
async function refresh(full){
  if(!session||state==='recovery')return;
  try{
    const next=await rpc('my_context');
    if(state==='recovery')return;
    if(ctx?.member&&JSON.stringify(next.member)!==JSON.stringify(ctx.member)){clear();location.reload();return}
    if(!ctx)full=true;
    if(JSON.stringify(next.member)!==JSON.stringify(ctx?.member)){clear();full=true}
    ctx=next;
    if(role()){
      if(full||!members.length){const t=await rpc('team');members=t.members;invites=t.invites}
      if(manager()&&(full||route()==='team'))log=await rpc('activity_log');
      await pull(full||Date.now()-lastFull>(manager()?300000:120000));
    }
    if(ctx.platform&&(full||!orgs.length))orgs=await rpc('platform_orgs');
    const was=state;state=role()||ctx.platform?'in':'noorg';message='';
    if(was!==state||full)scheduleRender();
  }catch(e){
    if(state==='loading'){state='error';message=fail(e);scheduleRender()}
    else if(full)toast(fail(e));
  }
}
async function start(){
  const c=conf();
  if(badKey(c.key)){state='badkey';scheduleRender();return}
  if(!window.supabase){state='error';message='The cloud library did not load.';scheduleRender();return}
  sb=window.supabase.createClient(c.url,c.key);
  sb.auth.onAuthStateChange((ev,s)=>{setTimeout(()=>{
    const old=session?.user?.id;session=s;
    // a different or signed-out user must never inherit drafts, filters or open records: start the page afresh
    if(old&&old!==s?.user?.id){clear();location.reload();return}
    if(ev==='PASSWORD_RECOVERY'){state='recovery';scheduleRender();return}
    if(!s){epoch++;chains={};inflight=0;ctx=null;clear();state='out';if($('#dlg').open)$('#dlg').close();scheduleRender();return}
    if(old!==s.user.id){epoch++;chains={};inflight=0;ctx=null;clear();state=state==='recovery'?state:'loading';scheduleRender();refresh(true)}
  },0)});
  setInterval(()=>{if(!document.hidden)refresh(false)},20000);
  addEventListener('focus',()=>refresh(false));
}

/* ---------- sign-in screens ---------- */
const card=(title,sub,body)=>`<div class="authbox card"><h1>${esc(title)}</h1><p class="note">${esc(sub)}</p>${body}</div>`;
const form=(id,fields,label)=>`<form id="${id}" class="steps" novalidate>${fields.map(f=>fieldHTML(f,f.val)).join('')}<p class="note" role="alert" id="authmsg">${esc(message)}</p><button class="pri" type="submit">${esc(label)}</button></form>`;
function bind(id,fields,fn){const el=$('#'+id);if(!el)return;el.onsubmit=async e=>{e.preventDefault();const o={};for(const f of fields){o[f.k]=el.elements[f.k].value;if(f.k!=='password')o[f.k]=o[f.k].trim();if(f.req&&!o[f.k]){$('#authmsg').textContent='Fill in '+f.label+'.';return}}const b=el.querySelector('[type=submit]');b.disabled=true;message='';try{await fn(o)}catch(err){message=fail(err);const m=$('#authmsg');if(m)m.textContent=message}b.disabled=false}}
const stash=v=>{try{if(v===undefined)return localStorage.getItem('sundesk-invite')||'';localStorage.setItem('sundesk-invite',v)}catch(e){return ''}};
function gate(){
  if(!S.cloud)return null;
  if(state==='in')return null;
  if(state==='loading')return {html:card('SunDesk','Connecting…','')};
  if(state==='badkey')return {html:card('Wrong key','This is a secret service key. It must never be placed in an app. Use the publishable (anon) key, and rotate the secret key in Supabase.',btn('cl-forget','Remove connection'))};
  if(state==='error')return {html:card('Cannot connect',message||'Check your connection and try again.',`<div class="row">${btn('cl-retry','Try again',{cls:'pri'})}${btn('cl-out','Sign out')}</div>`)};
  if(state==='recovery'){const f=[{k:'password',label:'New password (8 characters or more)',type:'password',req:1}];
    return {html:card('Set a new password','Choose a new password for your account.',form('af',f,'Save password')),after:()=>bind('af',f,async o=>{const {error}=await sb.auth.updateUser({password:o.password});if(error)throw error;state='loading';toast('Password changed');await refresh(true)})}}
  if(state==='noorg'){
    const m=ctx?.member;
    if(m)return {html:card('Access paused',m.status!=='active'?m.org+' is suspended. Contact your platform provider.':'Your access to '+m.org+' is deactivated. Contact your owner or admin.',`<div class="row">${btn('cl-retry','Check again')}${btn('cl-out','Sign out')}</div>`)};
    const f=[{k:'name',label:'Your name',req:1},{k:'code',label:'Invite code',req:1,val:stash()}];
    return {html:card('Join your organisation','Signed in as '+(session?.user?.email||'')+'. Enter the invite code sent to this email address.',form('af',f,'Join')+btn('cl-out','Sign out')),
      after:()=>bind('af',f,async o=>{await rpc('accept_invite',{p_code:o.code,p_name:o.name});stash('');state='loading';await refresh(true)})}}
  const E={k:'email',label:'Email',type:'email',req:1},P={k:'password',label:'Password',type:'password',req:1};
  const f=authTab==='in'?[E,P]:authTab==='up'?[E,{...P,label:'Password (8 characters or more)'},{k:'code',label:'Invite code (if you have one)',val:stash()}]:[E];
  return {html:card('SunDesk',authTab==='in'?'Sign in to your organisation.':authTab==='up'?'Create your account using the email that was invited.':'We will email you a reset link.',
    `<div class="row">${[['in','Sign in'],['up','Create account'],['reset','Forgot password']].map(([k,l])=>`<button type="button" data-act="cl-tab" data-id="${k}" class="${authTab===k?'on':''}">${l}</button>`).join('')}</div>`+form('af',f,authTab==='in'?'Sign in':authTab==='up'?'Create account':'Send reset link')),
    after:()=>bind('af',f,async o=>{
      if(authTab==='in'){const {error}=await sb.auth.signInWithPassword({email:o.email,password:o.password});if(error)throw error}
      else if(authTab==='up'){if(o.password.length<8)throw new Error('Use a password of 8 characters or more.');if(o.code)stash(o.code);const {data,error}=await sb.auth.signUp({email:o.email,password:o.password});if(error)throw error;if(!data.session){authTab='in';message='Check your email and open the confirmation link, then sign in here.';render()}}
      else{const {error}=await sb.auth.resetPasswordForEmail(o.email);if(error)throw error;message='If that account exists, a reset link is on its way.';$('#authmsg').textContent=message}
    })};
}

/* ---------- team and platform screens ---------- */
const inviteText=(email,code)=>`You are invited to SunDesk.\n1. Open the app and choose Create account.\n2. Use this email: ${email}\n3. Confirm the email, sign in, and enter invite code ${code}\nThe code works for 7 days.`;
const roleOptions=()=>Object.entries(ROLE_NAMES).filter(([k])=>k!=='owner'||role()==='owner');
const act=async(fn,args,ok)=>{try{const r=await rpc(fn,args);if(ok)toast(ok);await refresh(true);render();return r}catch(e){toast(fail(e));return null}};
function showCode(email,code){openDialog(`<h2>Invitation ready</h2><p>Send this to <b>${esc(email)}</b>. The app does not email it for you.</p><textarea rows="6" readonly id="invtext">${esc(inviteText(email,code))}</textarea><div class="row">${btn('cl-copyinv','Copy message',{cls:'pri'})}${btn('close','Done')}</div>`)}
function teamPage(){
  return head('Team & access','Invite employees, set what each can do, and see recent changes.',btn('cl-invite','Invite person',{cls:'pri'})+btn('cl-reassign','Reassign work'))+
  `<div class="card"><h2>People</h2>${table([{h:'Name',v:m=>esc(m.name)},{h:'Email',v:m=>esc(m.email)},{h:'Role',v:m=>pill(ROLE_NAMES[m.role])},{h:'Status',v:m=>m.active?pill('Active','good'):pill('Deactivated','bad')}],members.map(m=>({...m,id:m.user_id})),{act:'cl-member'})}</div>
  <div class="card"><h2>Pending invitations</h2>${table([{h:'Email',v:i=>esc(i.email)},{h:'Role',v:i=>pill(ROLE_NAMES[i.role])},{h:'Code',v:i=>esc(i.code||'Owner only')},{h:'',v:i=>btn('cl-revoke','Cancel invite',{id:i.id,cls:'sm danger'})}],invites,{empty:'No pending invitations.'})}</div>
  <div class="card"><h2>What each role can do</h2>${table([{h:'Role',v:r=>esc(r[0])},{h:'Access',v:r=>esc(r[1])}],[['Owner','Everything, including owners'],['Admin','Everything except changing owners'],['Sales','Own leads, surveys, designs, proposals, loans and tasks'],['Project engineer','Surveys, designs, projects, stock, tasks and service; reads leads'],['Technician','Assigned projects, tasks and tickets; updates progress and readings; no prices'],['Accounts','Invoices, payments, expenses and purchasing; reads sales and projects']])}</div>
  <div class="card"><h2>Recent activity</h2>${table([{h:'When',v:a=>esc(new Date(a.at).toLocaleString('en-IN',{day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit'}))},{h:'Who',v:a=>esc(a.who)},{h:'Action',v:a=>esc(a.action+(a.collection?' · '+a.collection:''))},{h:'Detail',v:a=>esc(a.detail||a.record_id||'')}],log,{empty:'No activity yet.'})}</div>`;
}
function platformPage(){
  return head('Organisations','Create and suspend customer organisations. Their business records are not visible to you here.',btn('cl-neworg','New organisation',{cls:'pri'}))+
  `<div class="card">${table([{h:'Organisation',v:o=>esc(o.name)},{h:'Owners',v:o=>esc(o.owners||'Invite pending')},{h:'Active users',n:1,v:o=>nf(o.users)},{h:'Status',v:o=>pill(o.status,o.status==='active'?'good':'bad')},{h:'',v:o=>`<span class="row">${btn('cl-orgstatus',o.status==='active'?'Suspend':'Activate',{id:o.id,cls:'sm'})}${o.owners?'':btn('cl-orgowner','Invite owner',{id:o.id,cls:'sm'})}</span>`}],orgs,{empty:'No organisations yet.'})}</div>`;
}
function accountHTML(){
  const m=ctx?.member;
  return `<div class="card"><h2>Your account</h2>${results([['Signed in as',session?.user?.email||''],['Organisation',m?.org||'—'],['Role',ROLE_NAMES[m?.role]||'Platform administrator']])}<div class="row">${btn('cl-pass','Change password')}${btn('cl-sync','Refresh data')}${btn('cl-out','Sign out')}</div></div>`;
}
function connectCard(){return `<div class="card"><h2>Connect to your cloud</h2><p class="note">Adds logins and shared team data. Records now in this device are not uploaded automatically, so download a backup first.</p>${btn('cl-connect','Enter Supabase connection')}</div>`}

/* ---------- what each screen and button needs ---------- */
const PAGES={dashboard:()=>!!role(),leads:()=>can('leads','read'),surveys:()=>can('surveys','read'),design:()=>can('designs'),proposals:()=>can('proposals','read'),loans:()=>can('loans','read'),projects:()=>can('projects','read'),tasks:()=>can('tasks','read'),procurement:()=>can('items','read'),books:()=>can('invoices','read'),om:()=>can('tickets','read')||can('amcs','read'),customer:()=>can('projects','read')&&role()!=='technician',calculators:()=>!!role(),company:()=>true,team:()=>manager(),platform:()=>!!ctx?.platform};
const NEEDS={'lead-new':'leads','lead-edit':'leads','lead-note':'leads','survey-new':'surveys','survey-for':'surveys','design-for':'designs','d-save':'designs','d-propose':'proposals','prop-new':'proposals','prop-for':'proposals','prop-edit':'proposals','loan-new':'loans','proj-new':'projects','proj-edit':'projects','proj-inv':'invoices','bom-issue':'moves','bom-po':'pos','task-new':'tasks','task-for':'tasks','item-new':'items','move-new':'moves','vend-new':'vendors','po-new':'pos','inv-new':'invoices','inv-edit':'invoices','pay-new':'payments','exp-new':'expenses','tk-new':'tickets','amc-new':'amcs','amc-cleaned':'amcs','read-new':'readings','read-open':'readings'};
const MANAGER_ONLY=['demo-load','demo-clear','wipe','backup','restore','lead-export'];
function prune(root){
  if(!S.cloud)return;
  const x=$('#delbtn',root);if(x&&['sales','technician'].includes(role()))x.hidden=true;
  $$('[data-act]',root).forEach(el=>{
    const a=el.dataset.act;let ok=true;
    if(MANAGER_ONLY.includes(a))ok=manager();
    else if(a==='prop-accept')ok=can('projects','full')&&can('projectfin');
    else if(a==='lead-import')ok=can('leads','full');
    else if(a==='d-del')ok=manager()||['sales','engineer'].includes(role());
    else if(NEEDS[a])ok=['proj-new','proj-edit','task-new','task-for','tk-new','amc-new'].includes(a)?can(NEEDS[a],'full'):can(NEEDS[a]);
    if(!ok){if(el.matches('input,select'))(el.closest('label')||el).hidden=true;else if(!el.matches('tr'))el.hidden=true}
    if(a==='lead-move')el.disabled=!can('leads');
    if(a==='step'||a==='doc')el.disabled=!can('projects');
  });
}

function setup(){
  const c=conf();S.cloud=!!c;
  ROUTES.team={html:()=>teamPage()};ROUTES.platform={html:()=>platformPage()};
  if(!c){const v=ROUTES.company,h=v.html;v.html=()=>h()+connectCard()}
  else{NAV.find(n=>n[0]==='Tools')[1].push(['team','Team & access'],['platform','Organisations']);S.mode='cloud'}
  Object.assign(ACT,{
    'cl-tab':k=>{authTab=k;message='';render()},
    'cl-retry':()=>{state='loading';render();refresh(true)},
    'cl-out':async()=>{await sb?.auth.signOut();location.hash=''},
    'cl-sync':async()=>{await refresh(true);toast('Data refreshed')},
    'cl-forget':()=>{try{localStorage.removeItem('sundesk-cloud')}catch(e){}location.reload()},
    'cl-connect':()=>openForm({title:'Supabase connection',fields:[{k:'url',label:'Project URL (https://….supabase.co)',req:1},{k:'key',label:'Publishable or anon key',req:1}],onSave:o=>{if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(o.url)){toast('The address should look like https://abcd.supabase.co');return false}if(badKey(o.key)){toast('That is a secret key. Use the publishable or anon key.');return false}try{localStorage.setItem('sundesk-cloud',JSON.stringify({url:o.url.replace(/\/$/,''),key:o.key}))}catch(e){toast('Could not save on this device.');return false}location.reload()}}),
    'cl-pass':()=>openForm({title:'Change password',fields:[{k:'password',label:'New password (8 characters or more)',type:'password',req:1}],onSave:o=>{if(o.password.length<8){toast('Use 8 characters or more.');return false}sb.auth.updateUser({password:o.password}).then(({error})=>toast(error?error.message:'Password changed'))}}),
    'cl-invite':()=>openForm({title:'Invite person',fields:[{k:'email',label:'Their email',type:'email',req:1},{k:'role',label:'Role',type:'select',options:roleOptions(),def:'sales'}],onSave:o=>{act('invite_member',{p_email:o.email,p_role:o.role}).then(code=>code&&showCode(o.email,code))}}),
    'cl-copyinv':()=>{const t=$('#invtext').value;$('#dlg').close();copyText(t)},
    'cl-revoke':id=>act('revoke_invite',{p_id:id},'Invitation cancelled'),
    'cl-member':id=>{const m=members.find(x=>x.user_id===id);if(!m)return;if(m.role==='owner'&&role()!=='owner'){toast('Only an owner can change an owner.');return}
      openForm({title:m.name,fields:[{k:'role',label:'Role',type:'select',options:roleOptions()},{k:'active',label:'Can sign in and use this organisation',type:'checkbox'}],values:m,onSave:o=>{act('set_member',{p_user:id,p_role:o.role,p_active:o.active},'User updated')}})},
    'cl-reassign':()=>openForm({title:'Reassign work',fields:[{k:'from',label:'From',type:'select',options:members.map(m=>[m.user_id,m.name]),blank:'Choose person',req:1},{k:'to',label:'To',type:'select',options:members.filter(m=>m.active).map(m=>[m.user_id,m.name]),blank:'Choose person',req:1}],onSave:o=>{act('reassign_work',{p_from:o.from,p_to:o.to}).then(n=>n!==null&&toast(n+' assignments moved'))}}),
    'cl-neworg':()=>openForm({title:'New organisation',fields:[{k:'name',label:'Organisation name',req:1},{k:'email',label:'Owner’s email',type:'email',req:1}],onSave:o=>{act('platform_create_org',{p_name:o.name,p_owner_email:o.email}).then(code=>code&&showCode(o.email,code))}}),
    'cl-orgowner':id=>openForm({title:'Invite an owner',fields:[{k:'email',label:'Owner’s email',type:'email',req:1}],onSave:o=>{act('platform_invite_owner',{p_org:id,p_email:o.email}).then(code=>code&&showCode(o.email,code))}}),
    'cl-orgstatus':(id,b)=>{const o=orgs.find(x=>x.id===id);if(o.status==='active'&&!b.dataset.sure){b.dataset.sure=1;b.textContent='Tap again to suspend';return}act('platform_set_status',{p_org:id,p_status:o.status==='active'?'suspended':'active'},'Organisation updated')}
  });
  addEventListener('hashchange',()=>{if(S.cloud&&state==='in'&&['team','platform'].includes(route()))refresh(true)});
}

window.SunCloud={
  setup,start,put,del,gate,prune,manager,accountHTML,
  configured:()=>!!conf(),
  can:(c,op)=>can(c,op),
  allowed:r=>state!=='in'||(PAGES[r]?PAGES[r]():false),
  teamOpts:()=>{const me=ctx?.user_id;return members.filter(m=>m.active).sort((a,b)=>(b.user_id===me)-(a.user_id===me)).map(m=>[m.user_id,m.name])},
  who:v=>members.find(m=>m.user_id===v)?.name||(v?'Former user':'')
};
})();
