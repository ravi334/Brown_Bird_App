/* ---------- books ---------- */
const invTotal=i=>num(i.taxable)*(1+num(i.gstPct)/100);
const invPaid=i=>sum(all('payments').filter(p=>p.invoiceId===i.id),p=>p.amount);
const invDue=i=>Math.max(0,invTotal(i)-invPaid(i));
/* what the customer still owes: the contract incl. GST (or what was invoiced, if more) less money received */
function projMoney(p){
  const inv=all('invoices').filter(i=>i.projectId===p.id),invoiced=sum(inv,invTotal),received=sum(inv,invPaid),due=sum(inv,invDue);
  const total=Math.max(num(p.value)*(1+num(p.gstPct)/100),invoiced),left=v=>v<1?0:v;
  return {inv,total,invoiced,received,due:left(due),pending:left(total-received),notBilled:left(total-invoiced)};
}
const seesMoney=()=>sees('projectfin')&&sees('invoices');
const pendingAll=()=>sum(all('projects'),p=>projMoney(p).pending)+sum(all('invoices').filter(i=>!get('projects',i.projectId)),invDue);
const projPays=p=>{const ids=new Map(all('invoices').filter(i=>i.projectId===p.id).map(i=>[i.id,i.no]));return all('payments').filter(x=>ids.has(x.invoiceId)).map(x=>({...x,no:ids.get(x.invoiceId)})).sort((a,b)=>String(b.date).localeCompare(String(a.date)))};
function moneyCard(p){
  const x=projMoney(p),pays=projPays(p),open=x.inv.filter(i=>invDue(i)>=1).sort((a,b)=>String(a.due).localeCompare(String(b.due)))[0],pct=x.total?Math.min(100,Math.round(x.received/x.total*100)):0;
  return `<div class="card owe"><div class="head"><div><span class="note">Pending from customer</span><b class="big ${x.pending?'':'clear'}">${x.total?rs(x.pending):'—'}</b><span class="note">${!x.total?'Add the contract value (Edit) to see the balance.':x.pending?pct+'% of '+rs(x.total)+' received':'Fully paid'}</span></div>
  <div class="row">${btn('wa','WhatsApp customer',{id:p.id,cls:'wa'})}${open?btn('pay-new','Record payment',{id:open.id}):''}</div></div><div class="prog"><i style="width:${pct}%"></i></div>
  ${results([['Contract incl. '+nf(p.gstPct,1)+'% GST',rs(x.total)],['Received',rs(x.received)],['Invoiced, not yet paid',rs(x.due)],['Not yet invoiced',rs(x.notBilled)]])}
  ${pays.length?'<h3>Payments received</h3>'+table([{h:'Date',v:q=>fdate(q.date)},{h:'Invoice',v:q=>esc(q.no)},{h:'Mode',v:q=>esc(q.mode)},{h:'Amount',n:1,v:q=>rs(q.amount)},{h:'',v:q=>btn('wa-receipt','Send receipt',{id:q.id,cls:'sm'})}],pays):'<p class="note">'+(x.inv.length?'No payments recorded yet.':'Raise an invoice first, then record payments against it.')+'</p>'}</div>`;
}

/* ---------- WhatsApp messages (opens WhatsApp with the text filled in; the user presses send) ---------- */
const waNumber=s=>{let d=String(s||'').replace(/\D/g,'').replace(/^00/,'');if(d.length===11&&d[0]==='0')d=d.slice(1);if(d.length===10)d='91'+d;return d.length>=11&&d.length<=15?d:''};
const WA_KINDS={balance:'Balance',receipt:'Payment received',progress:'Progress',full:'Full update'};
function waText(p,kind,payId){
  const c=cfg(),l=get('leads',p.leadId),x=projMoney(p),pays=projPays(p),q=pays.find(y=>y.id===payId)||pays[0];
  const done=PSTAGE.filter(([k])=>p.steps?.[k]).map(s=>'✅ '+s[1]),missing=DOCS.slice(0,6).filter((_,i)=>!p.docs?.['d'+i]);
  const bal=['Contract amount (incl. GST): '+rs(x.total),'Paid so far: '+rs(x.received),'*Balance pending: '+rs(x.pending)+'*',...(x.due?['Invoiced and due now: '+rs(x.due)]:[])];
  const prog=['*Progress: '+progress(p)+'% complete*',...done,...(progress(p)<100?['Next step: '+nextStep(p),'Target commissioning: '+fdate(p.target)]:[])];
  const body={
    balance:['Here is the payment status of your '+nf(p.kw,2)+' kWp solar project.','',...bal,'',!x.pending?'Your payment is complete. Thank you!':x.due?'Kindly arrange the due amount at the earliest.':'The balance is payable as per the agreed payment schedule.'],
    receipt:q?['We have received your payment of *'+rs(q.amount)+'* on '+fdate(q.date)+(q.mode?' by '+q.mode:'')+(q.ref?' (ref. '+q.ref+')':'')+'. Thank you!','','Total paid: '+rs(x.received),'*Balance pending: '+rs(x.pending)+'*']:[],
    progress:['Here is the progress of your '+nf(p.kw,2)+' kWp solar installation.','',...prog,...(missing.length&&progress(p)<100?['','Documents we still need: '+missing.join(', ')]:[])],
    full:['Here is the update on your '+nf(p.kw,2)+' kWp solar project.','',...prog,'',...bal]
  }[kind];
  return ['Dear '+(l?.name||p.name)+',','',...body,'','Regards,',c.company,...(c.phone?[c.phone]:[])].join('\n');
}
function waOpen(pid,kind,payId){
  const p=get('projects',pid);if(!p)return;
  const money=seesMoney(),kinds=Object.keys(WA_KINDS).filter(k=>k==='progress'||(money&&(k!=='receipt'||projPays(p).length)));
  if(!kinds.includes(kind))kind=kinds.includes('balance')?'balance':'progress';
  const own=get('leads',p.leadId)?.phone,site=String(p.siteContact||'').match(/\+?\d[\d\s-]{8,}\d/)?.[0],phone=own||site||'';
  openDialog(`<h2>WhatsApp · ${esc(p.name)}</h2><div class="row">${kinds.map(k=>btn('wa-'+k,WA_KINDS[k],{id:pid,cls:'sm'+(k===kind?' on':'')})).join('')}</div>
  <label class="f">Customer’s WhatsApp number<input id="wa-num" type="tel" value="${esc(phone)}" placeholder="10-digit mobile number"></label>${!own&&site?'<p class="note">This number is from the site contact. Check it belongs to the customer.</p>':''}
  <label class="f">Message (you can edit it)<textarea id="wa-msg" rows="12">${esc(waText(p,kind,payId))}</textarea></label>
  <div class="row"><a class="btn wa" id="wa-go" rel="noopener" ${window.AndroidBridge?'':'target="_blank"'}>Open WhatsApp</a>${btn('wa-copy','Copy')}${btn('close','Close')}</div><p class="note">WhatsApp opens with this message. Press send there.</p>`);
  const go=$('#wa-go'),sync=()=>{go.href='https://wa.me/'+waNumber($('#wa-num').value)+'?text='+encodeURIComponent($('#wa-msg').value)};
  $('#wa-num').oninput=$('#wa-msg').oninput=sync;sync();
}
ACT['wa']=id=>waOpen(id);
Object.keys(WA_KINDS).forEach(k=>ACT['wa-'+k]=id=>waOpen(id,k));
ACT['wa-receipt']=id=>{const q=get('payments',id),p=q&&get('projects',get('invoices',q.invoiceId)?.projectId);
  // the same action serves a payment row (payment id) and the message-type button (project id)
  if(p)waOpen(p.id,'receipt',id);else waOpen(id,'receipt')};
ACT['wa-copy']=()=>{const t=$('#wa-msg').value;$('#dlg').close();copyText(t)};

function projCost(p){const material=-sum(all('moves').filter(m=>m.projectId===p.id),m=>num(m.qty)*num(m.rate));const other=sum(all('expenses').filter(e=>e.projectId===p.id),e=>e.amount);return {material,other,total:material+other}}
function invForm(id,pid){
  const x=id&&get('invoices',id),p=get('projects',pid);
  openForm({title:x?'Edit invoice '+x.no:'New invoice',fields:[{k:'projectId',label:'Project',type:'select',options:projOpts(),blank:'Choose project',req:1},{k:'date',label:'Invoice date',type:'date',def:today()},{k:'due',label:'Due date',type:'date',def:plus(7)},{k:'desc',label:'Description',def:'Supply and installation of rooftop solar system'},{k:'taxable',label:'Amount before GST (₹)',type:'number',req:1},{k:'gstPct',label:'GST %',type:'number',def:p?.gstPct??cfg().gstPct}],values:x||{projectId:pid,taxable:p?Math.round(num(p.value)*0.4):''},
  onSave:o=>{const n=all('invoices').reduce((m,i)=>Math.max(m,num(String(i.no).split('-').pop())),0)+1;put('invoices',{...(x||{no:'INV-'+String(n).padStart(4,'0')}),...o})},onDelete:x&&(()=>{all('payments').filter(q=>q.invoiceId===id).forEach(q=>del('payments',q.id));del('invoices',id)})});
}
ACT['inv-new']=()=>invForm();ACT['inv-edit']=id=>invForm(id);
ACT['inv-open']=id=>{const i=get('invoices',id),pays=all('payments').filter(p=>p.invoiceId===id);openDialog(`<h2>${esc(i.no)} · ${esc(projName(i.projectId))}</h2>${results([['Before GST',rs(i.taxable)],['GST '+nf(i.gstPct,1)+'%',rs(invTotal(i)-num(i.taxable))],['Total',rs(invTotal(i))],['Received',rs(invPaid(i))],['Balance',rs(invDue(i))]])}${table([{h:'Date',v:p=>fdate(p.date)},{h:'Mode',v:p=>esc(p.mode)},{h:'Reference',v:p=>esc(p.ref)},{h:'Amount',n:1,v:p=>rs(p.amount)}],pays,{act:'pay-open',empty:'No payments recorded.'})}<div class="row">${btn('pay-new','Record payment',{id,cls:'pri'})}${btn('inv-pdf','Download PDF',{id})}${btn('inv-edit','Edit',{id})}${btn('close','Close')}</div>`)};
const payFields=i=>[{k:'date',label:'Date',type:'date',def:today()},{k:'amount',label:'Amount (₹)',type:'number',req:1,def:i?Math.round(invDue(i)):''},{k:'mode',label:'Mode',type:'select',options:['Bank transfer','UPI','Cheque','Cash','Loan disbursal','Card']},{k:'ref',label:'Reference'}];
ACT['pay-new']=id=>openForm({title:'Record payment',fields:payFields(get('invoices',id)),onSave:o=>{if(o.amount<=0){toast('Enter an amount above zero.');return false}const pay=put('payments',{...o,invoiceId:id}),pid=get('invoices',id)?.projectId;if(!pay)return;
  setTimeout(()=>{if(get('projects',pid)){toast('Payment recorded. Send the customer a receipt?');waOpen(pid,'receipt',pay)}else ACT['inv-open'](id)},50)}});
ACT['pay-open']=id=>{const p=get('payments',id);openForm({title:'Edit payment',fields:payFields(),values:p,onSave:o=>{put('payments',{...p,...o})},onDelete:()=>del('payments',id)})};
ACT['inv-pdf']=id=>{
  if(!window.jspdf){toast('The PDF library did not load.');return}
  const i=get('invoices',id),p=get('projects',i.projectId)||{},l=get('leads',p.leadId)||{},c=cfg(),doc=new jspdf.jsPDF();let y=18;
  const t=(s,x=15,right)=>doc.text(String(s??'').replace(/₹/g,'Rs. ').replace(/·/g,'-').replace(/[^\x20-\x7E]/g,'?'),x,y,right?{align:'right'}:undefined);
  if(logo())pdfLogo(doc,167,8,28);
  doc.setFontSize(18);t(c.company);y+=7;doc.setFontSize(10);doc.splitTextToSize(String(c.address||''),140).forEach((s,k)=>{if(k)y+=4.5;t(s)});y+=5;t([c.phone,c.email,c.gstin&&'GSTIN '+c.gstin].filter(Boolean).join(' | '));y+=logo()?16:12;
  doc.setFontSize(14);t('Invoice '+i.no);doc.setFontSize(10);t('Date '+fdate(i.date),195,1);y+=8;t('Bill to: '+(l.name||p.name||''));y+=5;t([l.city,l.state,l.phone].filter(Boolean).join(', '));y+=10;doc.line(15,y,195,y);y+=7;
  doc.splitTextToSize(String(i.desc).replace(/[^\x20-\x7E]/g,'?'),130).forEach((s,k)=>{doc.text(s,15,y);if(!k)t(rs(i.taxable),195,1);y+=5});y+=3;
  [['GST at '+nf(i.gstPct,2)+'%',invTotal(i)-num(i.taxable)],['Total',invTotal(i)],['Received',invPaid(i)],['Balance due',invDue(i)]].forEach(([a,b])=>{t(a);t(rs(b),195,1);y+=6});
  y+=6;t('Due date: '+fdate(i.due));y+=14;t('Draft format. Check HSN/SAC codes and the CGST/SGST or IGST split before issuing.');
  saveFile(i.no+'.pdf',doc.output('blob'));
};
const expFields=()=>[{k:'projectId',label:'Project',type:'select',options:projOpts(),blank:'Company overhead'},{k:'date',label:'Date',type:'date',def:today()},{k:'category',label:'Category',type:'select',options:['Labour','Transport','Crane / equipment','Government fees','Material (direct buy)','Travel','Salary','Rent','Marketing','Other']},{k:'amount',label:'Amount (₹)',type:'number',req:1},{k:'note',label:'Note'}];
function expForm(id){const x=id&&get('expenses',id);openForm({title:x?'Edit expense':'New expense',fields:expFields(),values:x||{},onSave:o=>{put('expenses',{...(x||{}),...o})},onDelete:x&&(()=>del('expenses',id))})}
ACT['exp-new']=()=>expForm();ACT['exp-open']=id=>expForm(id);
ACT['books-export']=()=>saveFile('books.csv',toCSV(['type','date','number_or_category','project','taxable_or_amount','gst','total'],[...all('invoices').map(i=>['invoice',i.date,i.no,projName(i.projectId),i.taxable,(invTotal(i)-num(i.taxable)).toFixed(2),invTotal(i).toFixed(2)]),...all('payments').map(p=>['payment',p.date,get('invoices',p.invoiceId)?.no,projName(get('invoices',p.invoiceId)?.projectId),p.amount,'',p.amount]),...all('expenses').map(e=>['expense',e.date,e.category,e.projectId?projName(e.projectId):'Overhead',e.amount,'',e.amount])]));
ROUTES.books={html(){
  const I=all('invoices'),E=all('expenses'),over=sum(E.filter(e=>!e.projectId),e=>e.amount),overdue=I.filter(i=>i.due<today());
  return head('Books','Invoices, collections, expenses and the true margin on each project.',btn('inv-new','New invoice',{cls:'pri'})+btn('exp-new','New expense')+btn('books-export','Export CSV'))+
  kpis([['Invoiced incl. GST',rs(sum(I,invTotal))],['Collected',rs(sum(all('payments'),p=>p.amount))],['Outstanding',rs(sum(I,invDue))],['Overdue',rs(sum(overdue,invDue))],['GST on invoices',rs(sum(I,i=>invTotal(i)-num(i.taxable)))],['Overheads',rs(over)]])+
  (seesMoney()?`<div class="card"><h2>Pending from customers</h2>${table([{h:'Project',v:p=>esc(p.name)},{h:'Contract incl. GST',n:1,v:p=>rs(projMoney(p).total)},{h:'Received',n:1,v:p=>rs(projMoney(p).received)},{h:'Pending',n:1,v:p=>`<b>${rs(projMoney(p).pending)}</b>`},{h:'',v:p=>btn('wa',"WhatsApp",{id:p.id,cls:'sm wa'})}],all('projects').filter(p=>projMoney(p).pending).sort((a,b)=>projMoney(b).pending-projMoney(a).pending),{empty:'Nothing is pending.'})}</div>`:'')+
  `<div class="card"><h2>Project profitability</h2>${table([{h:'Project',v:p=>esc(p.name)},{h:'Contract',n:1,v:p=>rs(p.value)},{h:'Material',n:1,v:p=>rs(projCost(p).material)},{h:'Other cost',n:1,v:p=>rs(projCost(p).other)},{h:'Margin',n:1,v:p=>rs(num(p.value)-projCost(p).total)},{h:'Margin %',n:1,v:p=>num(p.value)?nf((num(p.value)-projCost(p).total)/p.value*100,1)+'%':'—'}],all('projects'),{act:'proj-open'})}<p class="note">Margin counts material issued and expenses recorded so far, so it falls as a project progresses.</p></div>
  <div class="card"><h2>Invoices</h2>${table([{h:'Number',v:i=>esc(i.no)},{h:'Project',v:i=>esc(projName(i.projectId))},{h:'Date',v:i=>fdate(i.date)},{h:'Total',n:1,v:i=>rs(invTotal(i))},{h:'Balance',n:1,v:i=>rs(invDue(i))},{h:'Status',v:i=>invDue(i)<1?pill('Paid','good'):i.due<today()?pill('Overdue','bad'):pill('Due '+fdate(i.due),'warn')}],I,{act:'inv-open',empty:'No invoices yet.'})}</div>
  <div class="card"><h2>Expenses</h2>${table([{h:'Date',v:e=>fdate(e.date)},{h:'Category',v:e=>esc(e.category)},{h:'Project',v:e=>esc(e.projectId?projName(e.projectId):'Overhead')},{h:'Note',v:e=>esc(e.note)},{h:'Amount',n:1,v:e=>rs(e.amount)}],E.sort((a,b)=>String(b.date).localeCompare(a.date)),{act:'exp-open',empty:'No expenses yet.'})}</div>`}};

/* ---------- O&M ---------- */
const nextClean=a=>{if(!a.lastClean)return a.start;const d=new Date(a.lastClean+'T00:00:00');d.setDate(d.getDate()+(num(a.cleanEvery)||30));return iso(d)};
const expected=(p,month)=>num(p.kw)*(STATES[p.state]||1350)*MF[+month.slice(5,7)-1];
const amcFields=()=>[{k:'projectId',label:'Project',type:'select',options:projOpts(),blank:'Choose project',req:1},{k:'start',label:'Contract start',type:'date',def:today()},{k:'end',label:'Contract end',type:'date',def:plus(365)},{k:'fee',label:'Annual fee (₹)',type:'number'},{k:'cleanEvery',label:'Cleaning every (days)',type:'number',def:15},{k:'lastClean',label:'Last cleaned',type:'date'}];
function amcForm(id){const x=id&&get('amcs',id);openForm({title:x?'Edit maintenance contract':'New maintenance contract',fields:amcFields().filter(f=>sees('amcfin')||f.k!=='fee'),values:x||{},onSave:o=>{put('amcs',{...(x||{}),...o})},onDelete:x&&(()=>del('amcs',id))})}
ACT['amc-new']=()=>amcForm();ACT['amc-open']=id=>amcForm(id);
const tkFields=()=>[{k:'projectId',label:'Project',type:'select',options:projOpts(),blank:'Choose project',req:1},{k:'title',label:'Problem',req:1},{k:'type',label:'Type',type:'select',options:['Low generation','Inverter fault','Wiring / protection','Module damage','Cleaning','Net meter','Warranty claim','Other']},{k:'priority',label:'Priority',type:'select',options:['Normal','Urgent','Low']},{k:'status',label:'Status',type:'select',options:['Open','In progress','Waiting for parts','Closed']},{k:'opened',label:'Opened',type:'date',def:today()},{k:'assignee',label:'Technician',type:'select',options:teamOpts()},{k:'resolution',label:'Action taken',type:'textarea'}];
function tkForm(id){const x=id&&get('tickets',id);openForm({title:x?'Service ticket':'New service ticket',fields:tkFields(),values:x||{},onSave:o=>{put('tickets',{...(x||{}),...o,closed:o.status==='Closed'?(x?.closed||today()):''})},onDelete:x&&(()=>del('tickets',id))})}
ACT['tk-new']=()=>tkForm();ACT['tk-open']=id=>tkForm(id);
ACT['read-new']=()=>openForm({title:'Log monthly generation',fields:[{k:'projectId',label:'Project',type:'select',options:projOpts(),blank:'Choose project',req:1},{k:'month',label:'Month (YYYY-MM)',def:today().slice(0,7),req:1},{k:'kwh',label:'Units generated (kWh)',type:'number',req:1}],onSave:o=>{if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(o.month)){toast('Write the month like 2026-10.');return false}put('readings',{id:o.projectId+'-'+o.month,...o})}});
ACT['read-open']=id=>{const x=get('readings',id);openForm({title:projName(x.projectId)+' · '+x.month,fields:[{k:'kwh',label:'Units generated (kWh)',type:'number',req:1}],values:x,onSave:o=>{put('readings',{...x,...o})},onDelete:()=>del('readings',id)})};
ROUTES.om={html(){
  const R=all('readings').map(r=>{const p=get('projects',r.projectId);const e=p?expected(p,r.month):0;return {...r,e,ratio:e?r.kwh/e*100:0}}).sort((a,b)=>b.month.localeCompare(a.month));
  return head('Operations & maintenance','Contracts, cleaning schedule, service tickets and generation checks.',btn('tk-new','New ticket',{cls:'pri'})+btn('read-new','Log generation')+btn('amc-new','New contract'))+
  `<div class="card"><h2>Service tickets</h2>${table([{h:'Problem',v:t=>esc(t.title)},{h:'Project',v:t=>esc(projName(t.projectId))},{h:'Type',v:t=>esc(t.type)},{h:'Priority',v:t=>pill(t.priority,t.priority==='Urgent'?'bad':'')},{h:'Opened',v:t=>fdate(t.opened)},{h:'Technician',v:t=>esc(who(t.assignee))},{h:'Status',v:t=>pill(t.status,t.status==='Closed'?'good':'warn')}],all('tickets'),{act:'tk-open',empty:'No service tickets.'})}</div>
  <div class="card"><h2>Maintenance contracts</h2>${table([{h:'Project',v:a=>esc(projName(a.projectId))},{h:'Ends',v:a=>pill(fdate(a.end),a.end<today()?'bad':'')},...(sees('amcfin')?[{h:'Fee',n:1,v:a=>rs(a.fee)}]:[]),{h:'Next cleaning',v:a=>pill(fdate(nextClean(a)),nextClean(a)<=today()?'bad':'good')},{h:'',v:a=>btn('amc-cleaned','Mark cleaned today',{id:a.id,cls:'sm'})}],all('amcs'),{act:'amc-open',empty:'No maintenance contracts.'})}</div>
  <div class="card"><h2>Generation check</h2>${table([{h:'Month',v:r=>esc(r.month)},{h:'Project',v:r=>esc(projName(r.projectId))},{h:'Actual kWh',n:1,v:r=>nf(r.kwh)},{h:'Expected kWh',n:1,v:r=>nf(r.e)},{h:'Of expected',n:1,v:r=>nf(r.ratio)+'%'},{h:'Verdict',v:r=>r.ratio>=90?pill('Healthy','good'):r.ratio>=80?pill('Watch: clean and inspect','warn'):pill('Investigate','bad')}],R,{act:'read-open',empty:'No readings logged.'})}<p class="note">Expected values use typical state yields and seasonal factors. Cloudy months will read low.</p></div>`}};
ACT['amc-cleaned']=(id,_,e)=>{e.stopPropagation();put('amcs',{...get('amcs',id),lastClean:today()});render()};

/* ---------- customer view ---------- */
let custSel='';
ACT['cust-pick']=(_,el)=>{custSel=el.value;render()};
ROUTES.customer={html(){
  const P=all('projects');if(!P.find(p=>p.id===custSel))custSel=P[0]?.id||'';
  const p=get('projects',custSel);
  const top=head('Customer view','What to show or send a customer. It leaves out your costs and margins.',p?btn('wa','Send on WhatsApp',{id:p.id,cls:'wa'}):'');
  if(!p)return top+'<div class="empty">Create a project to preview the customer view.</div>';
  const inv=all('invoices').filter(i=>i.projectId===p.id),R=all('readings').filter(r=>r.projectId===p.id).sort((a,b)=>a.month.localeCompare(b.month)).slice(-12),gen=sum(R,r=>r.kwh);
  return top+(logo()?`<div class="row brandrow"><img class="clogo" src="${logo()}" alt=""><h2>${esc(cfg().company)}</h2></div>`:'')+`<div class="row"><select data-act="cust-pick" aria-label="Choose project" style="max-width:360px">${P.map(x=>`<option value="${esc(x.id)}" ${x.id===custSel?'selected':''}>${esc(x.name)}</option>`).join('')}</select></div>
  <div class="grid"><div class="card"><h2>Your installation is ${progress(p)}% complete</h2><div class="prog"><i style="width:${progress(p)}%"></i></div>${table([{h:'Step',v:s=>esc(s[1])},{h:'Status',v:s=>p.steps?.[s[0]]?pill(fdate(p.steps[s[0]]),'good'):pill('Pending')}],PSTAGE)}</div>
  <div class="card">${sees('invoices')?'<h2>Your payments</h2>'+(seesMoney()?results([['Contract incl. GST',rs(projMoney(p).total)],['Paid',rs(projMoney(p).received)],['Balance pending',rs(projMoney(p).pending)]]):'')+table([{h:'Invoice',v:i=>esc(i.no)},{h:'Total',n:1,v:i=>rs(invTotal(i))},{h:'Balance',n:1,v:i=>rs(invDue(i))}],inv,{empty:'No invoices yet.'}):''}
  <h2>Your generation</h2>${R.length?barChart(R.map(r=>num(r.kwh)),R.map(r=>MONTHS[+r.month.slice(5)-1]),v=>nf(v)+' kWh','Monthly generation')+results([['Units generated',nf(gen)+' kWh'],['Approx. bill saved',rs(gen*(get('leads',p.leadId)?.tariff||cfg().tariff))],['Approx. CO₂ avoided',nf(gen*0.71/1000,2)+' t']]):'<div class="empty">Generation appears after commissioning readings are logged.</div>'}
  <h2>Documents we still need</h2><div class="row">${DOCS.slice(0,6).filter((_,i)=>!p.docs?.['d'+i]).map(d=>pill(d,'warn')).join('')||pill('All received','good')}</div></div></div>`;
}};
