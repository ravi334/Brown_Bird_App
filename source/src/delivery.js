/* ---------- projects ---------- */
const progress=p=>Math.round(PSTAGE.filter(([k])=>p.steps?.[k]).length/PSTAGE.length*100);
const nextStep=p=>PSTAGE.find(([k])=>!p.steps?.[k])?.[1]||'Complete';
const MILE=[['Advance',40],['Material delivery',50],['Commissioning',10]];
const projFields=()=>[{k:'name',label:'Project name',req:1},{k:'leadId',label:'Customer',type:'select',options:leadOpts(),blank:'Not linked'},{k:'kw',label:'Capacity (kWp)',type:'number',req:1},{k:'value',label:'Contract value before GST (₹)',type:'number'},{k:'gstPct',label:'GST %',type:'number',def:cfg().gstPct},{k:'state',label:'State',type:'select',options:Object.keys(STATES).sort(),def:cfg().state},{k:'start',label:'Start date',type:'date',def:today()},{k:'target',label:'Target commissioning',type:'date',def:plus(45)},{k:'manager',label:'Project manager',type:'select',options:teamOpts()},{k:'technician',label:'Site technician',type:'select',options:teamOpts(),blank:'Not assigned'},{k:'siteContact',label:'Site contact and phone'},{k:'siteAddress',label:'Site address'},{k:'appNo',label:'Subsidy / portal application no.'},{k:'discom',label:'DISCOM and consumer no.'},{k:'modules',label:'Module count',type:'number'}];
function projForm(id){const p=id&&get('projects',id);openForm({title:p?'Edit project':'New project',fields:projFields().filter(f=>sees('projectfin')||!['value','gstPct'].includes(f.k)),values:p||{},onSave:o=>{put('projects',{...(p||{steps:{},docs:{}}),...o})},onDelete:p&&(()=>del('projects',id))})}
ACT['proj-new']=()=>projForm();ACT['proj-edit']=id=>projForm(id);
let projSel=null;
ACT['proj-open']=id=>{projSel=id;if(route()==='projects')render();else location.hash='#projects';scrollTo(0,0)};
ACT['proj-back']=()=>{projSel=null;render()};
ACT['step']=(k,el)=>{const p=get('projects',projSel),steps={...(p.steps||{})};steps[k]=el.checked?today():false;put('projects',{...p,steps});render()};
ACT['doc']=(k,el)=>{const p=get('projects',projSel);put('projects',{...p,docs:{...(p.docs||{}),[k]:el.checked}});render()};
const projBom=p=>bomFor(p.kw,p.modules).map(b=>{const it=all('items').find(i=>i.category===b.cat);const issued=it?-sum(all('moves').filter(m=>m.projectId===p.id&&m.itemId===it.id),m=>m.qty):0;return {...b,it,issued,pending:Math.max(0,b.qty-issued),stock:it?stockOf(it.id):0}});
ACT['bom-issue']=()=>{const p=get('projects',projSel);let n=0;projBom(p).forEach(b=>{const q=Math.min(b.pending,b.stock);if(b.it&&q>0){n++;put('moves',{itemId:b.it.id,qty:-q,type:'Issue',projectId:p.id,date:today(),rate:num(b.it.rate)})}});toast(n?n+' items issued from stock':'Nothing available to issue');render()};
ACT['bom-po']=()=>{const p=get('projects',projSel);const short=projBom(p).filter(b=>b.it&&b.pending>b.stock);if(!short.length){toast('No shortfall for items in your stock list.');return}
  if(all('pos').some(o=>o.projectId===p.id&&['Draft','Ordered'].includes(o.status))){toast('An open purchase order already exists for this project.');location.hash='#procurement';return}
  const by={};short.forEach(b=>(by[b.it.vendorId||'']??=[]).push({itemId:b.it.id,qty:+(b.pending-b.stock).toFixed(2),rate:num(b.it.rate)}));
  Object.entries(by).forEach(([vendorId,lines])=>put('pos',{no:'PO-'+uid().slice(-5).toUpperCase(),vendorId,date:today(),status:'Draft',lines,projectId:p.id}));toast(Object.keys(by).length+' draft purchase order(s) created');location.hash='#procurement'};
ACT['proj-inv']=()=>invForm(null,projSel);
function projDetail(p){
  const c=projCost(p),bom=projBom(p);
  const money=sees('projectfin')&&sees('invoices')&&sees('expenses');
  return head(p.name,[sees('leads')?leadName(p.leadId):'',nf(p.kw,2)+' kWp','target '+fdate(p.target),p.siteContact,p.siteAddress].filter(Boolean).join(' · '),btn('proj-back','All projects')+btn('proj-edit','Edit',{id:p.id})+btn('proj-inv','Raise invoice',{cls:'pri'}))+
  (seesMoney()?moneyCard(p):`<div class="row">${btn('wa','WhatsApp progress update',{id:p.id,cls:'wa'})}</div>`)+
  (money?kpis([['Contract before GST',rs(p.value)],['Cost to date',rs(c.total)],['Margin to date',rs(num(p.value)-c.total)],['Progress',progress(p)+'%']]):kpis([['Progress',progress(p)+'%'],['Next step',nextStep(p)],['Target',fdate(p.target)]]))+
  `<div class="grid"><div class="card"><h2>Stages</h2><div class="prog"><i style="width:${progress(p)}%"></i></div><div class="steps">${PSTAGE.map(([k,l])=>`<label class="ck"><input type="checkbox" data-act="step" data-id="${k}" ${p.steps?.[k]?'checked':''}> <span>${l}${p.steps?.[k]?` <span class="note">${fdate(p.steps[k])}</span>`:''}</span></label>`).join('')}</div></div>
  <div class="card"><h2>Documents collected</h2><div class="steps">${DOCS.map((l,i)=>`<label class="ck"><input type="checkbox" data-act="doc" data-id="d${i}" ${p.docs?.['d'+i]?'checked':''}> ${l}</label>`).join('')}</div><p class="note">This is a checklist only. Keep identity and bank documents in your secure storage.</p>
  ${sees('projectfin')?'<h3>Payment schedule</h3>'+table([{h:'Milestone',v:m=>esc(m[0])},{h:'%',n:1,v:m=>m[1]},{h:'Amount incl. GST',n:1,v:m=>rs(num(p.value)*(1+num(p.gstPct)/100)*m[1]/100)}],MILE):''}</div></div>
  <div class="card" ${sees('items')?'':'hidden'}><div class="head"><h2>Bill of material</h2><div class="row">${btn('bom-issue','Issue available stock')}${btn('bom-po','Order shortfall')}</div></div>${table([{h:'Item',v:b=>esc(b.it?.name||b.name)},{h:'Needed',n:1,v:b=>nf(b.qty,1)+' '+b.unit},{h:'Issued',n:1,v:b=>nf(b.issued,1)},{h:'In stock',n:1,v:b=>b.it?nf(b.stock,1):'—'},{h:'Status',v:b=>!b.it?pill('Not in stock list'):b.pending<=0?pill('Issued','good'):b.stock>=b.pending?pill('Available','warn'):pill('Short by '+nf(b.pending-b.stock,1),'bad')}],bom)}<p class="note">Quantities are rule-of-thumb estimates from capacity. Items match your stock list by category.</p></div>
  <div class="card"><div class="head"><h2>Tasks</h2>${btn('task-for','Add task',{id:p.id})}</div>${taskTable(all('tasks').filter(t=>t.projectId===p.id))}</div>`;
}
ROUTES.projects={html(){
  const p=projSel&&get('projects',projSel);if(p)return projDetail(p);
  return head('Projects','From survey to net meter and handover.',btn('proj-new','New project',{cls:'pri'}))+
  `<div class="card">${table([{h:'Project',v:p=>esc(p.name)},{h:'kWp',n:1,v:p=>nf(p.kw,2)},{h:'Next step',v:p=>esc(nextStep(p))},{h:'Progress',v:p=>`<div class="prog" style="width:120px"><i style="width:${progress(p)}%"></i></div><span class="note">${progress(p)}%</span>`},{h:'Target',v:p=>pill(fdate(p.target),progress(p)<100&&p.target<today()&&!p.steps?.commission?'bad':'')},{h:'Manager',v:p=>esc(who(p.manager))},...(seesMoney()?[{h:'Pending',n:1,v:p=>`<b>${rs(projMoney(p).pending)}</b>`}]:[])],all('projects'),{act:'proj-open',empty:'No projects yet. Accept a proposal or add one.'})}</div>`}};

/* ---------- tasks ---------- */
const taskFields=()=>[{k:'title',label:'Task',req:1},{k:'due',label:'Due date',type:'date',def:today()},{k:'assignee',label:'Assigned to',type:'select',options:teamOpts()},{k:'priority',label:'Priority',type:'select',options:['Normal','High','Low']},{k:'projectId',label:'Project',type:'select',options:projOpts(),blank:'None'},{k:'done',label:'Completed',type:'checkbox'},{k:'notes',label:'Notes',type:'textarea'}];
function taskForm(id,pid){const t=id&&get('tasks',id);openForm({title:t?'Edit task':'New task',fields:taskFields(),values:t||{projectId:pid},onSave:o=>{put('tasks',{...(t||{}),...o})},onDelete:t&&(()=>del('tasks',id))})}
ACT['task-new']=()=>taskForm();ACT['task-open']=id=>taskForm(id);ACT['task-for']=id=>taskForm(null,id);
function taskTable(list){return table([{h:'Task',v:t=>esc(t.title)},{h:'Due',v:t=>pill(fdate(t.due),t.done?'good':t.due<today()?'bad':t.due===today()?'warn':'')},{h:'Who',v:t=>esc(who(t.assignee))},{h:'Priority',v:t=>esc(t.priority)},{h:'Project',v:t=>esc(t.projectId?projName(t.projectId):'')},{h:'State',v:t=>pill(t.done?'Done':'Open',t.done?'good':'')}],[...list].sort((a,b)=>(a.done-b.done)||String(a.due).localeCompare(b.due)),{act:'task-open',empty:'No tasks.'})}
let taskWho='';
ACT['task-who']=(_,el)=>{taskWho=el.value;render()};
ACT['task-ics']=()=>{const e=s=>String(s||'').replace(/[\;,]/g,'\\$&').replace(/\n/g,'\\n');const list=all('tasks').filter(t=>!t.done&&t.due);
  if(!list.length){toast('No open tasks with dates.');return}
  const hosted=!!window.claude?.use;
  saveFile(hosted?'tasks.txt':'tasks.ics',['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//SunDesk//EN',...list.flatMap(t=>['BEGIN:VEVENT','UID:'+t.id+'@sundesk','DTSTAMP:'+today().replace(/-/g,'')+'T000000Z','DTSTART;VALUE=DATE:'+t.due.replace(/-/g,''),'SUMMARY:'+e(t.title),'DESCRIPTION:'+e(who(t.assignee)),'END:VEVENT']),'END:VCALENDAR'].join('\r\n'));
  toast(hosted?'Rename tasks.txt to tasks.ics, then import it into your calendar.':'Import tasks.ics into your calendar.')};
ROUTES.tasks={html(){return head('Tasks','Who does what, by when.',btn('task-new','New task',{cls:'pri'})+btn('task-ics','Export for calendar'))+
 `<div class="row"><select data-act="task-who" aria-label="Filter by person" style="max-width:220px"><option value="">Everyone</option>${teamOpts().map(([v,n])=>`<option value="${esc(v)}" ${v===taskWho?'selected':''}>${esc(n)}</option>`).join('')}</select></div><div class="card">${taskTable(all('tasks').filter(t=>!taskWho||t.assignee===taskWho))}</div>`}};

/* ---------- procurement & inventory ---------- */
const CATS=['Module','Inverter','Structure','DC cable','AC cable','DCDB','ACDB','Connector','Earthing','LA','Conduit','Battery','Pump','Meter','Other'];
const stockOf=id=>num(S.data.items[id]?.opening)+sum(all('moves').filter(m=>m.itemId===id),m=>m.qty);
const vendOpts=()=>all('vendors').map(v=>[v.id,v.name]);
const itemFields=()=>[{k:'name',label:'Item name',req:1},{k:'category',label:'Category',type:'select',options:CATS},{k:'unit',label:'Unit',def:'nos'},{k:'opening',label:'Opening stock',type:'number',def:0},{k:'reorder',label:'Reorder level',type:'number',def:0},{k:'rate',label:'Purchase rate (₹)',type:'number'},{k:'vendorId',label:'Preferred vendor',type:'select',options:vendOpts(),blank:'None'}];
function itemForm(id){const x=id&&get('items',id);openForm({title:x?'Edit item':'New stock item',fields:itemFields(),values:x||{},extra:x?`<div><h3>Stock history (current ${nf(stockOf(id),1)})</h3>${table([{h:'Date',v:m=>fdate(m.date)},{h:'Type',v:m=>esc(m.type)},{h:'Qty',n:1,v:m=>nf(m.qty,1)},{h:'Project',v:m=>esc(m.projectId?projName(m.projectId):'')}],all('moves').filter(m=>m.itemId===id).sort((a,b)=>String(b.date).localeCompare(a.date)).slice(0,10),{empty:'No movements.'})}</div>`:'',onSave:o=>{put('items',{...(x||{}),...o})},onDelete:x&&(()=>del('items',id))})}
ACT['item-new']=()=>itemForm();ACT['item-open']=id=>itemForm(id);
ACT['move-new']=()=>{if(!all('items').length){toast('Add a stock item first.');return}openForm({title:'Record stock movement',fields:[{k:'itemId',label:'Item',type:'select',options:all('items').map(i=>[i.id,i.name]),req:1},{k:'type',label:'Type',type:'select',options:['Issue','Return','Receive','Damage']},{k:'qty',label:'Quantity',type:'number',req:1},{k:'projectId',label:'Project',type:'select',options:projOpts(),blank:'None'},{k:'date',label:'Date',type:'date',def:today()}],onSave:o=>{const q=Math.abs(num(o.qty)),out=['Issue','Damage'].includes(o.type);if(!q){toast('Enter a quantity above zero.');return false}if(out&&q>stockOf(o.itemId)){toast('Only '+nf(stockOf(o.itemId),1)+' in stock.');return false}put('moves',{...o,qty:out?-q:q,rate:num(get('items',o.itemId).rate)})}})};
const vendFields=[{k:'name',label:'Vendor name',req:1},{k:'phone',label:'Phone'},{k:'city',label:'City'},{k:'gstin',label:'GSTIN'},{k:'supplies',label:'Supplies'}];
function vendForm(id){const x=id&&get('vendors',id);openForm({title:x?'Edit vendor':'New vendor',fields:vendFields,values:x||{},onSave:o=>{put('vendors',{...(x||{}),...o})},onDelete:x&&(()=>del('vendors',id))})}
ACT['vend-new']=()=>vendForm();ACT['vend-open']=id=>vendForm(id);
const poTotal=p=>sum(p.lines||[],l=>num(l.qty)*num(l.rate));
function poForm(id){
  const p=id&&get('pos',id);if(!all('items').length){toast('Add stock items first.');return}
  if(p&&p.status==='Received'){openDialog(`<h2>${esc(p.no)} (received)</h2>${table([{h:'Item',v:l=>esc(get('items',l.itemId)?.name||'—')},{h:'Qty',n:1,v:l=>nf(l.qty,1)},{h:'Rate',n:1,v:l=>rs(l.rate)}],p.lines||[])}<div class="row">${btn('close','Close')}</div>`);return}
  const lines=[...(p?.lines||[])];while(lines.length<6)lines.push({});
  const f=[{k:'vendorId',label:'Vendor',type:'select',options:vendOpts(),blank:'Choose vendor'},{k:'date',label:'Date',type:'date',def:today()},{k:'status',label:'Status',type:'select',options:['Draft','Ordered','Received','Cancelled']}];
  lines.forEach((l,i)=>f.push({k:'i'+i,label:'Item '+(i+1),type:'select',options:all('items').map(x=>[x.id,x.name]),blank:'—',def:l.itemId},{k:'q'+i,label:'Quantity',type:'number',def:l.qty},{k:'r'+i,label:'Rate (₹, blank = stock rate)',type:'number',def:l.rate}));
  openForm({title:p?p.no:'New purchase order',fields:f,values:p||{},onSave:o=>{
    const L=lines.map((_,i)=>({itemId:o['i'+i],qty:num(o['q'+i]),rate:o['r'+i]===''?num(get('items',o['i'+i])?.rate):num(o['r'+i])})).filter(l=>l.itemId&&l.qty>0);
    if(!L.length){toast('Add at least one item with a quantity.');return false}
    const nid=put('pos',{...(p||{no:'PO-'+uid().slice(-5).toUpperCase()}),vendorId:o.vendorId,date:o.date,status:o.status,lines:L});
    if(nid&&o.status==='Received')L.forEach((l,i)=>put('moves',{id:'po-'+nid+'-'+i,itemId:l.itemId,qty:l.qty,type:'Receive',date:today(),rate:l.rate,projectId:''}));
  },onDelete:p&&(()=>del('pos',id))});
}
ACT['po-new']=()=>poForm();ACT['po-open']=id=>poForm(id);
ROUTES.procurement={html(){return head('Procurement & stock','Vendors, purchase orders and inventory. Marking an order Received adds it to stock.',btn('po-new','New purchase order',{cls:'pri'})+btn('item-new','New item')+btn('move-new','Issue or return')+btn('vend-new','New vendor'))+
 `<div class="card"><h2>Stock</h2>${table([{h:'Item',v:i=>esc(i.name)},{h:'Category',v:i=>esc(i.category)},{h:'In stock',n:1,v:i=>nf(stockOf(i.id),1)+' '+esc(i.unit)},{h:'Reorder at',n:1,v:i=>nf(i.reorder)},{h:'Value',n:1,v:i=>rs(stockOf(i.id)*num(i.rate))},{h:'Level',v:i=>stockOf(i.id)<=num(i.reorder)?pill('Low','bad'):pill('OK','good')}],all('items'),{act:'item-open',empty:'No stock items yet.'})}</div>
 <div class="card"><h2>Purchase orders</h2>${table([{h:'Number',v:p=>esc(p.no)},{h:'Vendor',v:p=>esc(get('vendors',p.vendorId)?.name||'—')},{h:'Date',v:p=>fdate(p.date)},{h:'Lines',n:1,v:p=>nf((p.lines||[]).length)},{h:'Amount',n:1,v:p=>rs(poTotal(p))},{h:'Status',v:p=>pill(p.status,p.status==='Received'?'good':'warn')}],all('pos'),{act:'po-open',empty:'No purchase orders yet.'})}</div>
 <div class="card"><h2>Vendors</h2>${table([{h:'Name',v:v=>esc(v.name)},{h:'Phone',v:v=>esc(v.phone)},{h:'City',v:v=>esc(v.city)},{h:'Supplies',v:v=>esc(v.supplies)}],all('vendors'),{act:'vend-open',empty:'No vendors yet.'})}</div>`}};
