/* ---------- dashboard ---------- */
/* today's daylight for the company's state: length from latitude; the sun's place on the arc is approximate */
function sunArc(){
  const now=new Date(),doy=Math.floor((now-new Date(now.getFullYear(),0,0))/864e5),lat=(LAT[cfg().state]||20)*RAD;
  const dec=23.45*RAD*Math.sin(RAD*360*(284+doy)/365),half=Math.acos(Math.max(-1,Math.min(1,-Math.tan(lat)*Math.tan(dec))))/RAD/15;
  const t=(now.getHours()+now.getMinutes()/60-(12-half))/(2*half),up=t>0&&t<1,a=Math.PI*(1-Math.max(0,Math.min(1,t))),x=150+120*Math.cos(a),y=118-96*Math.sin(a);
  return `<svg viewBox="0 0 300 148" role="img" aria-label="About ${(2*half).toFixed(1)} hours of daylight today"><path d="M30 118A120 96 0 0 1 270 118" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="2" stroke-dasharray="3 7" stroke-linecap="round"/><line x1="8" x2="292" y1="118" y2="118" stroke="#fff" stroke-opacity=".28"/>${up?`<circle cx="${x}" cy="${y}" r="19" fill="#ffbe3d" opacity=".25"/><circle cx="${x}" cy="${y}" r="10" fill="#ffbe3d"/>`:''}<text x="150" y="140" text-anchor="middle">≈ ${(2*half).toFixed(1)} h daylight today · ${esc(cfg().state)}</text></svg>`;
}
ROUTES.dashboard={html(){
  const L=all('leads'),P=all('projects'),T=all('tasks'),open=L.filter(l=>!['Won','Lost'].includes(l.stage));
  const due=T.filter(t=>!t.done&&t.due&&t.due<=today());
  const low=all('items').filter(i=>stockOf(i.id)<=num(i.reorder));
  const done=P.filter(p=>p.steps?.commission);
  const max=Math.max(1,...LSTAGE.map(s=>L.filter(l=>l.stage===s).length));
  const follow=open.filter(l=>l.followUp).sort((a,b)=>a.followUp.localeCompare(b.followUp)).slice(0,6);
  const K=[['leads','Open pipeline',rs(sum(open,l=>l.value))],['projects','Capacity in projects',nf(sum(P,p=>p.kw),1)+' kWp'],['projects','Commissioned',nf(sum(done,p=>p.kw),1)+' kWp'],['invoices','Pending from customers',rs(seesMoney()?pendingAll():sum(all('invoices'),invDue))],['tasks','Tasks due or overdue',String(due.length)],['tickets','Open service tickets',String(all('tickets').filter(t=>t.status!=='Closed').length)]].filter(k=>sees(k[0])).map(k=>[k[1],k[2]]);
  const hour=new Date().getHours(),hi=hour<12?'Good morning':hour<17?'Good afternoon':'Good evening';
  const lead=['Pending from customers','Open pipeline','Tasks due or overdue'].map(n=>K.find(k=>k[0]===n)).find(Boolean)||K[0],rest=K.filter(k=>k!==lead);
  const LOOK={'Open pipeline':['leads',''],'Capacity in projects':['design','sun'],'Commissioned':['task','good'],'Pending from customers':['books','good'],'Tasks due or overdue':['task','sun'],'Open service tickets':['care','']};
  const LINK={'Open pipeline':'leads','Capacity in projects':'projects','Commissioned':'projects','Pending from customers':'books','Tasks due or overdue':'tasks','Open service tickets':'om'};
  const QUICK=[['lead-new','New lead','leads','leads'],['survey-new','Site survey','survey','surveys'],['prop-new','Proposal','proposal','proposals'],['task-new','New task','task','tasks']].filter(q=>sees(q[3]));
  return `<section class="hero"><div><p>${hi} · ${esc(fdate(today()))}</p><h1>${esc(cfg().company)}</h1>${lead?`<div class="fig"><p>${esc(lead[0])}</p><b>${esc(lead[1])}</b>${lead[0]==='Pending from customers'?`<p>${esc(rs(sum(all('invoices'),invDue)))} invoiced and unpaid</p>`:''}</div>`:''}</div>${sunArc()}</section>
  ${QUICK.length?`<div class="quick">${QUICK.map(([act,label,ic])=>`<button type="button" data-act="${act}">${icon(ic)}${label}</button>`).join('')}</div>`:''}`+
  (rest.length?`<div class="kpis">${rest.map(([l,v])=>`<a class="kpi" href="#${LINK[l]}"><div class="chip ${LOOK[l][1]}">${icon(LOOK[l][0])}</div><span>${esc(l)}</span><b>${esc(v)}</b></a>`).join('')}</div>`:'')+
  `<div class="grid"><div class="card" ${sees('leads')?'':'hidden'}><h2>Sales pipeline</h2>${LSTAGE.map(s=>{const n=L.filter(l=>l.stage===s).length;return `<div class="bar"><span>${s}</span><div><i style="width:${n/max*100}%"></i></div><b>${n}</b></div>`}).join('')}</div>
  <div class="card" ${sees('leads')?'':'hidden'}><h2>Follow-ups</h2>${table([{h:'Lead',v:l=>esc(l.name)},{h:'Date',v:l=>pill(fdate(l.followUp),l.followUp<today()?'bad':l.followUp===today()?'warn':'')}],follow,{act:'lead-open',empty:'No follow-ups scheduled.'})}</div>
  <div class="card" ${sees('projects')?'':'hidden'}><h2>Projects in progress</h2>${table([{h:'Project',v:p=>esc(p.name)},{h:'Next step',v:p=>esc(nextStep(p))},{h:'Done',n:1,v:p=>progress(p)+'%'}],P.filter(p=>progress(p)<100).slice(0,6),{act:'proj-open',empty:'No active projects.'})}</div>
  <div class="card"><h2>Needs attention</h2>${table([{h:'Item',v:x=>esc(x.t)},{h:'Status',v:x=>pill(x.s,x.k)}],[...due.map(t=>({id:t.id,t:t.title,s:'Task due '+fdate(t.due),k:'bad'})),...low.map(i=>({id:i.id,t:i.name,s:'Low stock: '+nf(stockOf(i.id))+' '+(i.unit||''),k:'warn'}))].slice(0,8),{empty:'Nothing overdue and stock is above reorder levels.'})}</div></div>`;
}};

/* ---------- leads ---------- */
const leadFields=()=>[{k:'name',label:'Customer name',req:1},{k:'phone',label:'Phone',type:'tel'},{k:'email',label:'Email',type:'email'},{k:'city',label:'City'},{k:'state',label:'State',type:'select',options:Object.keys(STATES).sort(),def:cfg().state},{k:'segment',label:'Segment',type:'select',options:SEGMENTS},{k:'source',label:'Source',type:'select',options:['Referral','Walk-in','Website','IndiaMART','Social media','Campaign','Channel partner','Other']},{k:'stage',label:'Stage',type:'select',options:LSTAGE},{k:'kw',label:'Expected size (kWp)',type:'number'},{k:'value',label:'Deal value (₹)',type:'number'},{k:'units',label:'Monthly units (kWh)',type:'number'},{k:'tariff',label:'Tariff (₹/unit)',type:'number',def:cfg().tariff},{k:'followUp',label:'Next follow-up',type:'date'},{k:'owner',label:'Assigned to',type:'select',options:teamOpts()}];
function leadForm(id){const l=id&&get('leads',id);openForm({title:l?'Edit lead':'New lead',fields:leadFields(),values:l||{},onSave:o=>{put('leads',{...(l||{created:today(),notes:[]}),...o})},onDelete:l&&(()=>del('leads',id))})}
ACT['lead-new']=()=>leadForm();
ACT['lead-edit']=id=>leadForm(id);
ACT['lead-open']=id=>{
  const l=get('leads',id);if(!l)return;
  openDialog(`<h2>${esc(l.name)}</h2><div class="row">${pill(l.stage,l.stage==='Won'?'good':l.stage==='Lost'?'bad':'warn')}${pill(l.segment||'')}<span>${esc(l.phone)}</span><span>${esc(l.email)}</span></div>
  ${results([['Location',[l.city,l.state].filter(Boolean).join(', ')||'—'],['Expected size',nf(l.kw,1)+' kWp'],['Deal value',rs(l.value)],['Next follow-up',fdate(l.followUp)],['Source',l.source||'—'],['Owner',who(l.owner)||'—']])}
  <div class="row">${btn('lead-edit','Edit',{id,cls:'pri'})}${btn('survey-for','Site survey',{id})}${btn('design-for','Design roof',{id})}${btn('prop-for','Create proposal',{id})}${btn('lead-wa','Copy follow-up message',{id})}</div>
  <h3>Activity</h3><div class="row" style="flex-wrap:nowrap"><input id="note" placeholder="Call summary, next action…" aria-label="Activity note">${btn('lead-note','Add',{id})}</div>
  <div class="steps">${(l.notes||[]).slice().reverse().map(n=>`<div><span class="note">${esc(fdate(n.at))}</span><br>${esc(n.text)}</div>`).join('')||'<span class="note">No activity logged.</span>'}</div>
  <div class="row">${btn('close','Close')}</div>`,()=>{ACT['lead-note'](id);return false});
};
ACT['lead-note']=id=>{const t=$('#note').value.trim();if(!t)return;const l=get('leads',id);put('leads',{...l,notes:[...(l.notes||[]),{at:today(),text:t}].slice(-100)});ACT['lead-open'](id)};
ACT['lead-wa']=id=>{const l=get('leads',id),c=cfg();copyText(`Namaste ${l.name}, this is ${c.company}. Following up on your ${nf(l.kw,1)} kW rooftop solar enquiry. When is a good time to talk? ${c.phone}`)};
ACT['lead-move']=(id,el)=>{const l=get('leads',id);put('leads',{...l,stage:el.value})};
let leadView='board',leadQ='';
function leadList(){
  const L=all('leads').filter(l=>[l.name,l.city,l.phone,l.source,who(l.owner)].join(' ').toLowerCase().includes(leadQ.toLowerCase()));
  if(leadView==='table')return table([{h:'Name',v:l=>esc(l.name)},{h:'Phone',v:l=>esc(l.phone)},{h:'City',v:l=>esc(l.city)},{h:'Segment',v:l=>esc(l.segment)},{h:'Stage',v:l=>pill(l.stage)},{h:'kWp',n:1,v:l=>nf(l.kw,1)},{h:'Value',n:1,v:l=>rs(l.value)},{h:'Follow-up',v:l=>fdate(l.followUp)}],L,{act:'lead-open',empty:'No leads match.'});
  return `<div class="board">${LSTAGE.map(s=>{const x=L.filter(l=>l.stage===s);return `<div class="col"><h3><span>${s}</span><span>${x.length}</span></h3>${x.map(l=>`<div class="tile"><button type="button" class="t" data-act="lead-open" data-id="${esc(l.id)}">${esc(l.name)}</button><span class="note">${esc(l.city)} · ${nf(l.kw,1)} kWp · ${rs(l.value)}</span><select data-act="lead-move" data-id="${esc(l.id)}" aria-label="Stage for ${esc(l.name)}">${LSTAGE.map(o=>`<option ${o===s?'selected':''}>${o}</option>`).join('')}</select></div>`).join('')}</div>`}).join('')}</div>`;
}
ACT['lead-view']=v=>{leadView=v;render()};
ACT['lead-export']=()=>saveFile('leads.csv',toCSV(['name','phone','email','city','state','segment','source','stage','kw','value','followUp'],all('leads').map(l=>[l.name,l.phone,l.email,l.city,l.state,l.segment,l.source,l.stage,l.kw,l.value,l.followUp])));
ACT['lead-import']=()=>openForm({title:'Import leads from CSV',fields:[{k:'csv',label:'Paste CSV. First row: name,phone,email,city,state,segment,source,kw,value',type:'textarea',rows:9,req:1}],onSave:o=>{
  const [h,...rows]=parseCSV(o.csv);const keys=(h||[]).map(x=>x.trim().toLowerCase());
  if(!keys.includes('name')){toast('The first row needs a "name" column.');return false}
  let n=0;rows.slice(0,200).forEach(r=>{const g=k=>(r[keys.indexOf(k)]||'').trim();if(!g('name'))return;n++;
    put('leads',{name:g('name'),phone:g('phone'),email:g('email'),city:g('city'),state:STATES[g('state')]?g('state'):cfg().state,segment:SEGMENTS.includes(g('segment'))?g('segment'):'Residential',source:g('source')||'Other',stage:'New',kw:num(g('kw')),value:num(g('value')),tariff:cfg().tariff,created:today(),notes:[]})});
  toast(n+' leads imported');
}});
ROUTES.leads={html(){return head('Leads & CRM','Every enquiry from first call to won deal.',btn('lead-new','New lead',{cls:'pri'})+btn('lead-import','Import CSV')+btn('lead-export','Export CSV'))+
  `<div class="row"><input id="lq" type="search" placeholder="Search name, city, phone, owner" aria-label="Search leads" value="${esc(leadQ)}" style="max-width:320px"><button type="button" class="${leadView==='board'?'on':''}" data-act="lead-view" data-id="board">Board</button><button type="button" class="${leadView==='table'?'on':''}" data-act="lead-view" data-id="table">Table</button></div><div id="leadlist">${leadList()}</div>`},
  after(){const q=$('#lq');q.oninput=()=>{leadQ=q.value;$('#leadlist').innerHTML=leadList()}}};

/* ---------- site surveys ---------- */
const SCHECK=['Roof is structurally sound','Shadow-free area confirmed','Inverter location agreed','Earthing pits location available','Cable route identified','Safe roof access','Meter board photographed','Water point available for cleaning'];
const extraFields=()=>String(cfg().surveyFields).split('\n').map(s=>s.trim()).filter(Boolean).slice(0,15);
const surveyFields=()=>[{k:'leadId',label:'Lead',type:'select',options:leadOpts(),blank:'Choose lead',req:1},{k:'date',label:'Survey date',type:'date',def:today()},{k:'surveyor',label:'Surveyor',type:'select',options:teamOpts()},{k:'roofType',label:'Roof type',type:'select',options:['RCC flat','Metal sheet','Tiled slope','Asbestos sheet','Ground mount']},{k:'area',label:'Usable shadow-free area (m²)',type:'number'},{k:'floors',label:'Floors',type:'number'},{k:'phase',label:'Connection',type:'select',options:['Single phase','Three phase','HT']},{k:'load',label:'Sanctioned load (kW)',type:'number'},{k:'discom',label:'DISCOM'},{k:'consumerNo',label:'Consumer number'},{k:'units',label:'Average monthly units',type:'number'},{k:'cable',label:'Cable run (m)',type:'number'},{k:'gps',label:'GPS coordinates'},...extraFields().map((l,i)=>({k:'x'+i,label:l})),...SCHECK.map((l,i)=>({k:'c'+i,label:l,type:'checkbox'})),{k:'notes',label:'Observations',type:'textarea'}];
function surveyForm(id,leadId){
  const s=id&&get('surveys',id),f=surveyFields();
  const v=s?{...s}:{leadId};if(s)extraFields().forEach((l,i)=>v['x'+i]=s.custom?.[l]);
  openForm({title:s?'Edit site survey':'New site survey',fields:f,values:v,onSave:o=>{
    const custom={};extraFields().forEach((l,i)=>{custom[l]=o['x'+i];delete o['x'+i]});
    put('surveys',{...(s||{}),...o,custom});
    const l=get('leads',o.leadId);if(l&&can('leads')&&['New','Contacted'].includes(l.stage))put('leads',{...l,stage:'Site survey',units:l.units||o.units});
  },onDelete:s&&(()=>del('surveys',id))});
}
ACT['survey-new']=()=>surveyForm();ACT['survey-open']=id=>surveyForm(id);
ACT['survey-for']=id=>{const s=all('surveys').find(x=>x.leadId===id);surveyForm(s?.id,id)};
ROUTES.surveys={html(){return head('Site surveys','Field form with checklist. Add your own questions under Company & data.',btn('survey-new','New survey',{cls:'pri'}))+
 `<div class="card">${table([{h:'Lead',v:s=>esc(leadName(s.leadId))},{h:'Date',v:s=>fdate(s.date)},{h:'Roof',v:s=>esc(s.roofType)},{h:'Area m²',n:1,v:s=>nf(s.area)},{h:'Fits about',n:1,v:s=>nf(num(s.area)/10,1)+' kWp'},{h:'Load kW',n:1,v:s=>nf(s.load,1)},{h:'Checklist',v:s=>{const n=SCHECK.filter((_,i)=>s['c'+i]).length;return pill(n+'/'+SCHECK.length,n===SCHECK.length?'good':'warn')}}],all('surveys'),{act:'survey-open',empty:'No surveys yet.'})}</div>`}};

/* ---------- loans ---------- */
const loanFields=()=>[{k:'leadId',label:'Customer',type:'select',options:leadOpts(),blank:'Choose lead',req:1},{k:'lender',label:'Bank / lender',req:1},{k:'amount',label:'Loan amount (₹)',type:'number',req:1},{k:'rate',label:'Interest % per year',type:'number',def:7},{k:'months',label:'Tenure (months)',type:'number',def:60},{k:'status',label:'Status',type:'select',options:['Documents pending','Applied','Sanctioned','Disbursed','Rejected']},{k:'ref',label:'Application reference'}];
function loanForm(id){const x=id&&get('loans',id);openForm({title:x?'Edit loan':'New loan application',fields:loanFields(),values:x||{},onSave:o=>{put('loans',{...(x||{}),...o})},onDelete:x&&(()=>del('loans',id))})}
ACT['loan-new']=()=>loanForm();ACT['loan-open']=id=>loanForm(id);
ROUTES.loans={html(){return head('Loans & EMI','Track each customer’s solar loan and show the monthly instalment.',btn('loan-new','New application',{cls:'pri'})+`<a class="btn" href="#calculators">EMI calculator</a>`)+
 `<div class="card">${table([{h:'Customer',v:x=>esc(leadName(x.leadId))},{h:'Lender',v:x=>esc(x.lender)},{h:'Amount',n:1,v:x=>rs(x.amount)},{h:'Rate',n:1,v:x=>nf(x.rate,2)+'%'},{h:'Months',n:1,v:x=>nf(x.months)},{h:'EMI',n:1,v:x=>rs(emi(x.amount,x.rate,x.months))},{h:'Status',v:x=>pill(x.status,x.status==='Disbursed'?'good':x.status==='Rejected'?'bad':'warn')}],all('loans'),{act:'loan-open',empty:'No loan applications yet.'})}</div>`}};

/* ---------- proposals ---------- */
function propCalc(p){
  const kw=num(p.kw),taxable=Math.max(0,kw*1000*num(p.pricePerW)+num(p.extra)-num(p.discount)),gst=taxable*num(p.gstPct)/100,total=taxable+gst;
  const central=subsidyFor(p.segment,p.state,kw),stateSub=num(p.stateSubsidy),net=Math.max(0,total-central-stateSub);
  const cf=cashflow({kw,yld:num(p.yld),tariff:num(p.tariff),esc:num(p.escalation),net,om:num(p.om)});
  const annual=kw*num(p.yld);
  return {kw,taxable,gst,total,central,stateSub,net,cf,annual,co2:cf.gen*0.71/1000};
}
function bomFor(kw,count){
  kw=num(kw);const n=count||Math.ceil(kw*1000/550),strings=Math.max(1,Math.ceil(n/14));
  return [['Module','Solar PV module',n,'nos'],['Inverter','Grid-tie inverter '+nf(Math.max(1,Math.ceil(kw*0.9)))+' kW class',kw>110?Math.ceil(kw/110):1,'nos'],['Structure','Mounting structure',+kw.toFixed(1),'kWp'],['DC cable','DC cable 4 mm²',Math.ceil(kw*12)+20,'m'],['AC cable','AC cable',Math.ceil(kw*3)+15,'m'],['DCDB','DC distribution box',Math.ceil(strings/4),'nos'],['ACDB','AC distribution box',1,'nos'],['Connector','MC4 connector pairs',strings*2,'pairs'],['Earthing','Earthing kit',3,'sets'],['LA','Lightning arrester',1,'nos'],['Conduit','Conduit and accessories',1,'lot']].map(([cat,name,qty,unit])=>({cat,name,qty,unit}));
}
const propFields=()=>[{k:'leadId',label:'Lead',type:'select',options:leadOpts(),blank:'Choose lead',req:1},{k:'designId',label:'Roof design',type:'select',options:all('designs').map(d=>[d.id,d.name+' · '+nf(d.kwp,2)+' kWp']),blank:'No design'},{k:'date',label:'Date',type:'date',def:today()},{k:'kw',label:'System size (kWp)',type:'number',req:1},{k:'module',label:'Module',def:'550 Wp mono PERC / TOPCon'},{k:'inverter',label:'Inverter',def:'On-grid string inverter'},{k:'pricePerW',label:'Price per Wp before GST (₹)',type:'number',def:cfg().pricePerW},{k:'extra',label:'Extra work (₹)',type:'number',def:0},{k:'discount',label:'Discount (₹)',type:'number',def:0},{k:'gstPct',label:'GST % (check current rate)',type:'number',def:cfg().gstPct},{k:'stateSubsidy',label:'State subsidy (₹)',type:'number',def:0},{k:'yld',label:'Yield (kWh/kWp/year)',type:'number'},{k:'tariff',label:'Tariff (₹/unit)',type:'number'},{k:'escalation',label:'Tariff rise % per year',type:'number',def:cfg().escalation},{k:'om',label:'O&M cost (₹/kWp/year)',type:'number',def:cfg().om},{k:'status',label:'Status',type:'select',options:['Draft','Sent','Accepted','Rejected']},{k:'terms',label:'Terms',type:'textarea',def:cfg().terms,rows:4}];
function propForm(id,leadId){
  if(!id&&!all('leads').length){toast('Add a lead first.');return}
  const p=id&&get('proposals',id),l=get('leads',leadId),d=l&&all('designs').filter(x=>x.leadId===l.id).pop();
  const v=p||(l?{leadId,designId:d?.id,kw:d?.kwp||l.kw,tariff:l.tariff||cfg().tariff,yld:STATES[l.state]||1350}:{tariff:cfg().tariff,yld:STATES[cfg().state]});
  openForm({title:p?'Edit proposal':'New proposal',fields:propFields(),values:v,onSave:o=>{
    const L=get('leads',o.leadId);
    const doc={...(p||{no:'Q-'+new Date().getFullYear()+'-'+uid().slice(-4).toUpperCase()}),...o,segment:L?.segment||'Residential',state:L?.state||cfg().state,yld:o.yld||STATES[L?.state]||1350,tariff:o.tariff||L?.tariff||cfg().tariff};
    const nid=put('proposals',doc);if(!nid)return;
    if(L&&can('leads')){const c=propCalc(doc);put('leads',{...L,value:Math.round(c.total),kw:doc.kw,stage:doc.status==='Accepted'?'Won':doc.status==='Sent'&&['New','Contacted','Site survey'].includes(L.stage)?'Proposal sent':L.stage})}
    setTimeout(()=>ACT['prop-open'](nid),50);
  },onDelete:p&&(()=>del('proposals',id))});
}
ACT['prop-new']=()=>propForm();ACT['prop-edit']=id=>propForm(id);ACT['prop-for']=id=>propForm(null,id);
ACT['prop-open']=id=>{
  const p=get('proposals',id);if(!p)return;const c=propCalc(p),made=all('projects').some(x=>x.proposalId===id);
  openDialog(`<h2>${esc(p.no)} · ${esc(leadName(p.leadId))}</h2><div class="row">${pill(p.status,p.status==='Accepted'?'good':'warn')}<span>${nf(c.kw,2)} kWp · ${fdate(p.date)}</span></div>
  ${results([['Price before GST',rs(c.taxable)],['GST '+nf(p.gstPct,1)+'%',rs(c.gst)],['Total payable to company',rs(c.total)],['Central subsidy (estimate)',rs(c.central)],['State subsidy',rs(c.stateSub)],['Net cost to customer',rs(c.net)],['First-year generation',nf(c.annual)+' kWh'],['First-year saving',rs(c.cf.rows[0].s)],['Payback',c.cf.payback?nf(c.cf.payback,1)+' years':'Over 25 years'],['25-year net gain',rs(c.cf.total)]])}
  <div><h3>Cumulative cash position, 25 years</h3>${barChart(c.cf.rows.map(r=>r.cum),c.cf.rows.map(r=>'Y'+r.y),rs,'Cumulative cash position by year')}</div>
  <p class="note">Savings assume all generated units offset your tariff. Actual results depend on net-metering rules, consumption, shade and soiling.</p>
  <div class="row">${btn('prop-pdf','Download PDF',{id,cls:'pri'})}${btn('prop-wa','Copy WhatsApp summary',{id})}${btn('prop-edit','Edit',{id})}${made?pill('Project created','good'):btn('prop-accept','Accept and start project',{id})}${btn('close','Close')}</div>`);
};
ACT['prop-wa']=id=>{const p=get('proposals',id),c=propCalc(p);copyText(`${cfg().company} proposal ${p.no}\n${leadName(p.leadId)}\nSystem: ${nf(c.kw,2)} kWp\nPrice incl. GST: ${rs(c.total)}\nEstimated subsidy: ${rs(c.central+c.stateSub)}\nNet cost: ${rs(c.net)}\nEstimated first-year saving: ${rs(c.cf.rows[0].s)}\nPayback: ${c.cf.payback?nf(c.cf.payback,1)+' years':'over 25 years'}`)};
ACT['prop-accept']=id=>{
  if(!can('projects')||!can('projectfin')){toast('Ask an owner or admin to start the project.');return}
  const p=get('proposals',id),c=propCalc(p),l=get('leads',p.leadId),d=get('designs',p.designId);
  if(!put('proposals',{...p,status:'Accepted'}))return;
  const pid=put('projects',{name:(l?.name||'Customer')+' · '+nf(c.kw,1)+' kWp',leadId:p.leadId,proposalId:id,kw:c.kw,modules:d?.count||0,value:Math.round(c.taxable),gstPct:num(p.gstPct),state:p.state,start:today(),target:plus(45),manager:team()[0],steps:{},docs:{}});
  if(l)put('leads',{...l,stage:'Won'});
  put('tasks',{title:'Collect advance and documents: '+(l?.name||''),due:plus(2),assignee:team()[0],priority:'High',projectId:pid,done:false});
  $('#dlg').close();toast('Project created');location.hash='#projects';
};
ACT['prop-pdf']=id=>{
  if(!window.jspdf){toast('The PDF library did not load. Reload and try again.');return}
  const p=get('proposals',id),c=propCalc(p),l=get('leads',p.leadId)||{},co=cfg(),d=get('designs',p.designId);
  const doc=new jspdf.jsPDF({unit:'mm',format:'a4'});let y=0;
  const clean=s=>String(s??'').replace(/₹/g,'Rs. ').replace(/²/g,'2').replace(/[^\x20-\x7E\n]/g,'?');
  const money=v=>clean(rs(v));
  const need=h=>{if(y+h>282){doc.addPage();y=18}};
  const text=(s,x,o={})=>{doc.setFont('helvetica',o.b?'bold':'normal');doc.setFontSize(o.s||10);doc.setTextColor(...(o.c||[20,27,48]));doc.text(clean(s),x,y,o.a?{align:o.a}:undefined)};
  const h=s=>{need(18);y+=5;text(s,15,{b:1,s:13,c:[36,64,142]});y+=2;doc.setDrawColor(227,155,13);doc.setLineWidth(.6);doc.line(15,y,195,y);y+=6};
  const line=(a,b,bold)=>{need(6);text(a,15,{b:bold});text(b,195,{a:'right',b:bold});y+=6};
  doc.setFillColor(17,26,56);doc.rect(0,0,210,38,'F');const lx=logo()?45:15;if(logo())pdfLogo(doc,12,5,28);y=16;text(co.company,lx,{b:1,s:20,c:[255,255,255]});doc.setFontSize(8);doc.splitTextToSize(clean([co.address,co.phone,co.email,co.gstin&&('GSTIN '+co.gstin)].filter(Boolean).join('  |  ')),195-lx).slice(0,2).forEach((s,k)=>{y=22+k*4;text(s,lx,{s:8,c:[200,210,240]})});y=32;text('Rooftop solar proposal '+p.no+'   '+fdate(p.date),lx,{b:1,c:[244,183,63]});y=46;
  text('Prepared for '+(l.name||''),15,{b:1,s:12});y+=6;text([l.city,l.state,l.phone].filter(Boolean).join(', '),15);y+=4;
  h('Proposed system');line('Capacity',nf(c.kw,2)+' kWp');line('Module',p.module);line('Inverter',p.inverter);line('Estimated first-year generation',nf(c.annual)+' kWh');
  if(d&&d.snap){need(88);try{doc.addImage(d.snap,'JPEG',45,y,120,80);y+=84}catch(e){}text('Indicative layout: '+d.count+' modules. North is up.',105,{a:'center',s:8});y+=4}
  h('Price');line('System price before GST',money(c.taxable));line('GST at '+nf(p.gstPct,1)+'%',money(c.gst));line('Total payable',money(c.total),1);line('Estimated central subsidy',money(c.central));line('State subsidy',money(c.stateSub));line('Net cost after subsidy',money(c.net),1);
  h('Savings');line('First-year saving',money(c.cf.rows[0].s));line('Payback period',c.cf.payback?nf(c.cf.payback,1)+' years':'Over 25 years');line('25-year net gain',money(c.cf.total),1);line('CO2 avoided over 25 years (approx.)',nf(c.co2)+' tonnes');
  need(50);const v=c.cf.rows.map(r=>r.cum),mx=Math.max(0,...v),mn=Math.min(0,...v),Y=q=>y+(mx-q)/((mx-mn)||1)*36;
  v.forEach((q,i)=>{doc.setFillColor(...(q<0?[179,50,43]:[44,79,176]));doc.rect(15+i*7.2,Math.min(Y(q),Y(0)),5.5,Math.max(.2,Math.abs(Y(q)-Y(0))),'F')});y+=41;text('Cumulative cash position, year 1 to year 25',105,{a:'center',s:8});y+=3;
  h('Bill of material');bomFor(c.kw,d?.count).forEach(b=>line(b.name,nf(b.qty,1)+' '+b.unit));
  h('Terms');doc.setFont('helvetica','normal');doc.setFontSize(10);doc.setTextColor(20,27,48);doc.splitTextToSize(clean(p.terms),180).forEach(s=>{need(5);doc.text(s,15,y);y+=5});
  need(8);y+=3;text('Generation, savings and subsidy are estimates and are not guaranteed.',15,{s:8,c:[90,98,124]});
  saveFile(p.no+'.pdf',doc.output('blob'));
};
ROUTES.proposals={html(){return head('Proposals','Priced quotes with subsidy, payback and a branded PDF.',btn('prop-new','New proposal',{cls:'pri'}))+
 `<div class="card">${table([{h:'Number',v:p=>esc(p.no)},{h:'Customer',v:p=>esc(leadName(p.leadId))},{h:'Date',v:p=>fdate(p.date)},{h:'kWp',n:1,v:p=>nf(p.kw,2)},{h:'Total',n:1,v:p=>rs(propCalc(p).total)},{h:'Net after subsidy',n:1,v:p=>rs(propCalc(p).net)},{h:'Status',v:p=>pill(p.status,p.status==='Accepted'?'good':p.status==='Rejected'?'bad':'warn')}],all('proposals').sort((a,b)=>String(b.date).localeCompare(a.date)),{act:'prop-open',empty:'No proposals yet. Create one from a lead.'})}</div>`}};
