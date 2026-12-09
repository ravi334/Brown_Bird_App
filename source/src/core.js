'use strict';
const $=(s,r=document)=>r.querySelector(s);
const $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number.isFinite(+v)?+v:0;
const nf=(v,d=0)=>num(v).toLocaleString('en-IN',{maximumFractionDigits:d,minimumFractionDigits:d});
const rs=v=>(num(v)<0?'-₹':'₹')+nf(Math.abs(Math.round(num(v))));
const iso=d=>{const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())};
const today=()=>iso(new Date());
const plus=n=>{const d=new Date();d.setDate(d.getDate()+n);return iso(d)};
const fdate=s=>s?new Date(s+'T00:00:00').toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}):'—';
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const sum=(a,f)=>a.reduce((s,x)=>s+num(f(x)),0);
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/* ---------- reference data (planning estimates) ---------- */
const STATES={'Andhra Pradesh':1450,'Arunachal Pradesh':1150,'Assam':1150,'Bihar':1300,'Chhattisgarh':1350,'Delhi':1350,'Goa':1400,'Gujarat':1500,'Haryana':1350,'Himachal Pradesh':1350,'Jammu and Kashmir':1350,'Jharkhand':1300,'Karnataka':1450,'Kerala':1300,'Ladakh':1700,'Madhya Pradesh':1450,'Maharashtra':1400,'Manipur':1200,'Meghalaya':1150,'Mizoram':1200,'Nagaland':1150,'Odisha':1300,'Puducherry':1400,'Punjab':1350,'Rajasthan':1550,'Sikkim':1150,'Tamil Nadu':1400,'Telangana':1450,'Tripura':1150,'Uttar Pradesh':1300,'Uttarakhand':1350,'West Bengal':1250,'Chandigarh':1350,'Andaman and Nicobar Islands':1250,'Lakshadweep':1350,'Dadra and Nagar Haveli and Daman and Diu':1450};
const LAT={'Andhra Pradesh':16.5,'Assam':26.1,'Bihar':25.6,'Chhattisgarh':21.3,'Delhi':28.6,'Goa':15.4,'Gujarat':23,'Haryana':29,'Himachal Pradesh':31.1,'Jammu and Kashmir':33.5,'Jharkhand':23.4,'Karnataka':13,'Kerala':10,'Ladakh':34.2,'Madhya Pradesh':23.3,'Maharashtra':19.1,'Odisha':20.3,'Punjab':31,'Rajasthan':26.9,'Tamil Nadu':11.1,'Telangana':17.4,'Uttar Pradesh':26.8,'Uttarakhand':30.3,'West Bengal':22.6};
const SPECIAL=['Arunachal Pradesh','Assam','Manipur','Meghalaya','Mizoram','Nagaland','Sikkim','Tripura','Himachal Pradesh','Uttarakhand','Jammu and Kashmir','Ladakh','Andaman and Nicobar Islands','Lakshadweep'];
const MF=(()=>{const a=[83,84,99,97,98,80,68,69,80,88,78,76],t=a.reduce((x,y)=>x+y);return a.map(v=>v/t)})();
const SEGMENTS=['Residential','Housing society','Commercial','Industrial','Agricultural'];
const LSTAGE=['New','Contacted','Site survey','Proposal sent','Negotiation','Won','Lost'];
const PSTAGE=[['survey','Detailed site survey'],['design','Engineering design approved'],['apply','Portal / DISCOM application'],['feas','Feasibility approval'],['material','Material delivered'],['install','Structure, modules and wiring installed'],['inspect','DISCOM / CEIG inspection'],['meter','Net meter installed'],['commission','Commissioned'],['subsidy','Subsidy claim submitted'],['handover','Handover and warranty documents']];
const DOCS=['Latest electricity bill','Identity proof','Property / roof ownership proof','Cancelled cheque','Society / owner NOC','Net-metering agreement','Warranty cards','Completion report'];

function subsidyFor(segment,state,kw){
  kw=num(kw);const sp=SPECIAL.includes(state);
  if(segment==='Residential'){const a=sp?33000:30000,b=sp?19800:18000;return Math.round(Math.min(kw,2)*a+Math.max(0,Math.min(kw,3)-2)*b)}
  if(segment==='Housing society')return Math.round(Math.min(kw,500)*(sp?19800:18000));
  return 0;
}
function emi(p,rate,n){p=num(p);n=num(n);const r=num(rate)/1200;if(n<=0)return 0;if(r===0)return p/n;return p*r*Math.pow(1+r,n)/(Math.pow(1+r,n)-1)}
function cashflow({kw,yld,tariff,esc:es,net,om,years=25}){
  let cum=-net,payback=null,rows=[],gen=0;
  for(let y=1;y<=years;y++){
    const g=kw*yld*(1-0.02*Math.min(1,y-1))*(1-0.0055*Math.max(0,y-2));
    const s=g*tariff*Math.pow(1+es/100,y-1)-num(om)*kw*Math.pow(1.05,y-1);
    if(payback===null&&cum+s>=0&&s>0)payback=y-1+(-cum)/s;
    cum+=s;gen+=g;rows.push({y,g,s,cum});
  }
  return {rows,payback,gen,total:cum};
}
function barChart(vals,labels,fmt,alt){
  const W=640,H=170,max=Math.max(0,...vals),min=Math.min(0,...vals),sp=(max-min)||1,bw=(W-10)/vals.length;
  const Y=v=>16+(max-v)/sp*(H-34);
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${esc(alt)}"><line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)"/>`+
   vals.map((v,i)=>`<rect x="${5+i*bw+1}" width="${Math.max(1,bw-3)}" y="${Math.min(Y(v),Y(0))}" height="${Math.abs(Y(v)-Y(0))}" rx="3" fill="var(${v<0?'--bad':'--cell'})"><title>${esc(labels[i])}: ${esc(fmt(v))}</title></rect>`+(vals.length<=14||i%4===0?`<text x="${5+i*bw+bw/2}" y="${H-4}" text-anchor="middle">${esc(labels[i])}</text>`:'')).join('')+
   `<text x="${W}" y="10" text-anchor="end">max ${esc(fmt(max))}</text></svg>`;
}

/* ---------- store: shared database when available, this browser otherwise ---------- */
const COLLS=['leads','surveys','designs','proposals','loans','projects','tasks','vendors','items','pos','moves','invoices','payments','expenses','amcs','tickets','readings','config'];
const S={data:Object.fromEntries(COLLS.map(c=>[c,{}])),db:null,mode:'connecting',readOnly:false,chains:{},overlay:{},active:0,waiting:[]};
const LS='sundesk-data-v1';
const all=c=>Object.entries(S.data[c]).map(([id,d])=>({...d,id}));
const get=(c,id)=>S.data[c][id]?{...S.data[c][id],id}:null;
const cfg=()=>({company:'Your Solar Company',address:'',phone:'',email:'',gstin:'',state:'Maharashtra',pricePerW:55,gstPct:8.9,tariff:9,escalation:3,om:500,team:'Owner',surveyFields:'',terms:'40% advance, 50% on material delivery, 10% on commissioning.\nQuotation valid for 15 days.\nSubsidy is paid by the government to the customer and is subject to scheme rules and approval.',...(S.data.config.main||{})});
function saveLocal(){try{const j=JSON.stringify(S.data);if(window.AndroidBridge){if(!AndroidBridge.store(j))throw 0}else localStorage.setItem(LS,j)}catch(e){toast('This browser could not save. Download a backup now.')}}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const slot=()=>S.active<4?(S.active++,Promise.resolve()):new Promise(r=>S.waiting.push(r));
const release=()=>{const n=S.waiting.shift();if(n)n();else S.active--};
function writeOp(c,id,body){
  const key=c+'/'+id,mark={body};S.overlay[key]=mark;
  S.chains[key]=(S.chains[key]||Promise.resolve()).then(async()=>{
    await slot();
    try{
      const ref=S.db.collection(c).doc(id);
      for(let n=0;;n++){
        try{await(body===null?ref.delete():ref.set(body));break}
        catch(e){if(n<4&&e&&(e.code==='unavailable'||e.code==='resource_exhausted'))await wait(600*(n+1)+Math.random()*400);else throw e}
      }
    }catch(e){
      if(e&&e.code==='invalid_argument')toast('Not saved. You may have view-only access, or the record is too large.');
      else if(e&&e.code==='quota_exceeded')toast('Not saved. The database is full. Delete old records.');
      else toast('Not saved. Check your connection and try again.');
    }finally{release();if(S.overlay[key]===mark)delete S.overlay[key]}
  });
}
function withPending(c,docs){
  for(const [key,m] of Object.entries(S.overlay)){const [k,id]=key.split('/');if(k!==c)continue;if(m.body===null)delete docs[id];else docs[id]=m.body}
  return docs;
}
function put(c,doc){
  if(S.cloud){const {id=uid(),...b}=doc;return window.SunCloud.put(c,id,JSON.parse(JSON.stringify(b)))}
  if(S.mode==='connecting'){toast('Still connecting. Try again in a moment.');return null}
  if(S.readOnly){toast('You have view-only access.');return null}
  const {id=uid(),...body}=doc;
  const clean=JSON.parse(JSON.stringify(body));
  S.data[c]={...S.data[c],[id]:clean};
  if(S.db)writeOp(c,id,clean);else saveLocal();
  scheduleRender();return id;
}
function del(c,id){
  if(S.cloud){window.SunCloud.del(c,id);return}
  if(S.mode==='connecting'||S.readOnly){toast('You cannot change data right now.');return}
  const n={...S.data[c]};delete n[id];S.data[c]=n;
  if(S.db)writeOp(c,id,null);else saveLocal();
  scheduleRender();
}
async function initStore(){
  if(window.SunCloud?.configured()){await window.SunCloud.start();return}
  let db=null,user=null;
  if(window.claude&&window.claude.use){
    try{db=await window.claude.use('db');user=await window.claude.use('user')}catch(e){db=null}
  }
  if(db){
    S.db=db;S.mode='shared';
    try{if(user&&(await user.can('data.write'))===false)S.readOnly=true}catch(e){}
    const waiting=new Set(COLLS);
    const timer=setTimeout(()=>{S.slow=true;scheduleRender()},10000);
    S.loading=true;
    COLLS.forEach(c=>db.collection(c).limit(1000).onSnapshot(q=>{
      S.data[c]=withPending(c,Object.fromEntries(q.docs.map(d=>[d.id,d.data()])));
      if(q.size>=1000)S.full=c;
      if(!q.metadata.fromCache){waiting.delete(c);if(!waiting.size){S.loading=false;S.slow=false;clearTimeout(timer)}}
      scheduleRender();
    },()=>{waiting.delete(c);S.error=true;S.loading=waiting.size>0;scheduleRender()}));
  }else{
    S.mode='local';
    try{const raw=JSON.parse((window.AndroidBridge?AndroidBridge.load():localStorage.getItem(LS))||'null');if(raw)COLLS.forEach(c=>S.data[c]=raw[c]||{})}catch(e){}
  }
  scheduleRender();
}

/* ---------- files ---------- */
let dlCap;
async function saveFile(filename,data){
  try{
    if(window.AndroidBridge){
      const r=new FileReader();r.onload=()=>AndroidBridge.save(filename,String(r.result).split(',')[1]||'');r.readAsDataURL(data instanceof Blob?data:new Blob([data]));
    }else if(window.claude&&window.claude.use){
      if(dlCap===undefined)dlCap=await window.claude.use('downloads');
      if(!dlCap){toast('Downloads are not available in this view.');return}
      await dlCap.save({filename,data});
    }else{
      const a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data]));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);
    }
  }catch(e){if(e&&e.code!=='declined')toast('Could not save the file. Try again.')}
}
const csvCell=v=>{let s=String(v??'');if(/^[=+\-@]/.test(s)&&!/^-?\d+(\.\d+)?$/.test(s))s="'"+s;return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
const toCSV=(head,rows)=>[head,...rows].map(r=>r.map(csvCell).join(',')).join('\n');
function parseCSV(t){const out=[];let row=[],c='',q=false;for(let i=0;i<t.length;i++){const ch=t[i];if(q){if(ch==='"'){if(t[i+1]==='"'){c+='"';i++}else q=false}else c+=ch}else if(ch==='"')q=true;else if(ch===','){row.push(c);c=''}else if(ch==='\n'){row.push(c);out.push(row);row=[];c=''}else if(ch!=='\r')c+=ch}if(c||row.length){row.push(c);out.push(row)}return out.filter(r=>r.some(x=>x.trim()))}
async function copyText(t){if(window.AndroidBridge){AndroidBridge.copy(t);toast('Copied');return}try{await navigator.clipboard.writeText(t);toast('Copied')}catch(e){openDialog(`<h2>Copy this message</h2><textarea rows="8" readonly id="cp">${esc(t)}</textarea><div class="row"><button type="button" data-act="close">Close</button></div>`);$('#cp').select()}}

/* ---------- roles (everything is allowed outside cloud mode) ---------- */
const can=(c,op='write')=>!S.cloud||window.SunCloud.can(c,op);
const sees=c=>can(c,'read');

/* ---------- UI helpers ---------- */
let toastT;
function toast(m){const t=$('#toast');t.textContent=m;t.hidden=false;clearTimeout(toastT);toastT=setTimeout(()=>t.hidden=true,3500)}
function openDialog(html,onSubmit){
  const d=$('#dlg');d.innerHTML=`<form novalidate>${html}</form>`;
  d.firstChild.onsubmit=e=>{e.preventDefault();if(onSubmit&&onSubmit(e.target)!==false)d.close()};
  window.SunCloud?.prune(d);
  if(!d.open)d.showModal();
}
function fieldHTML(f,v){
  const val=v??f.def??'',id='fld_'+f.k;
  if(f.type==='checkbox')return `<label class="ck"><input type="checkbox" id="${id}" name="${esc(f.k)}" ${val?'checked':''}> ${esc(f.label)}</label>`;
  let inp;
  if(f.type==='select'){let o=(f.options||[]).map(x=>Array.isArray(x)?x:[x,x]);if(f.blank!==undefined)o=[['',f.blank],...o];inp=`<select id="${id}" name="${esc(f.k)}" ${f.req?'required':''}>${o.map(([a,b])=>`<option value="${esc(a)}" ${String(a)===String(val)?'selected':''}>${esc(b)}</option>`).join('')}</select>`}
  else if(f.type==='textarea')inp=`<textarea id="${id}" name="${esc(f.k)}" rows="${f.rows||3}">${esc(val)}</textarea>`;
  else inp=`<input id="${id}" name="${esc(f.k)}" type="${f.type||'text'}" value="${esc(val)}" ${f.type==='number'?'step="any" inputmode="decimal"':''} ${f.req?'required':''}>`;
  return `<label class="f ${f.type==='textarea'?'wide':''}">${esc(f.label)}${f.req?' *':''}${inp}</label>`;
}
function readFields(form,fields){
  const o={};
  for(const f of fields){const el=form.elements[f.k];if(!el)continue;
    o[f.k]=f.type==='checkbox'?el.checked:f.type==='number'?(el.value===''?'':num(el.value)):el.value.trim();
    if(f.req&&(o[f.k]===''||o[f.k]==null)){toast('Fill in '+f.label);el.focus();return null}}
  return o;
}
function openForm({title,fields,values={},onSave,onDelete,extra=''}){
  openDialog(`<h2>${esc(title)}</h2><div class="form">${fields.map(f=>fieldHTML(f,values[f.k])).join('')}</div>${extra}
  <div class="row"><button class="pri" type="submit">Save</button><button type="button" data-act="close">Cancel</button>${onDelete?'<button type="button" class="danger" id="delbtn">Delete</button>':''}</div>`,
  form=>{const o=readFields(form,fields);if(!o)return false;return onSave(o,form)});
  const b=$('#delbtn');if(b)b.onclick=()=>{if(b.dataset.sure){onDelete();$('#dlg').close()}else{b.dataset.sure=1;b.textContent='Tap again to delete'}};
}
function table(cols,rows,{act,empty='Nothing here yet.'}={}){
  if(!rows.length)return `<div class="empty">${esc(empty)}</div>`;
  return `<div class="tw"><table><thead><tr>${cols.map(c=>`<th class="${c.n?'n':''}">${esc(c.h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr ${act?`data-act="${act}" data-id="${esc(r.id)}" tabindex="0"`:''}>${cols.map(c=>`<td class="${c.n?'n':''}" data-label="${esc(c.h)}">${c.v(r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
const pill=(t,k='')=>`<span class="pill ${k}">${esc(t)}</span>`;
const head=(t,s,btns='')=>`<div class="head"><div><h1>${esc(t)}</h1><p>${esc(s)}</p></div><div class="row">${btns}</div></div>`;
const btn=(act,label,{id,cls=''}={})=>`<button type="button" class="${cls}" data-act="${act}" ${id!=null?`data-id="${esc(id)}"`:''}>${esc(label)}</button>`;
const kpis=a=>`<div class="kpis">${a.map(([l,v])=>`<div class="kpi"><span>${esc(l)}</span><b>${esc(v)}</b></div>`).join('')}</div>`;
const results=a=>`<div class="results">${a.map(([l,v])=>`<span>${esc(l)}</span><b>${esc(v)}</b>`).join('')}</div>`;

/* company logo: only an embedded PNG or JPEG is ever shown, whatever the stored record says */
const logo=()=>{const l=cfg().logo;return typeof l==='string'&&l.length<150000&&/^data:image\/(png|jpeg);base64,[A-Za-z0-9+\/]+={0,2}$/.test(l)?l:''};
function pdfLogo(doc,x,y,size){try{const l=logo(),i=doc.getImageProperties(l),k=(size-3)/Math.max(i.width,i.height),w=i.width*k,h=i.height*k;doc.setFillColor(255,255,255);doc.roundedRect(x,y,size,size,2,2,'F');doc.addImage(l,i.fileType,x+(size-w)/2,y+(size-h)/2,w,h)}catch(e){}}
function brand(){const el=$('.logo'),l=logo(),k=l+'|'+(l?cfg().company:'');if(!el||el.dataset.k===k)return;el.dataset.k=k;el.innerHTML=l?`<img class="clogo" src="${l}" alt=""><span>${esc(cfg().company)}</span>`:'<i></i>SunDesk'}

/* lookups */
const leadName=id=>get('leads',id)?.name||'—';
const projName=id=>get('projects',id)?.name||'—';
const leadOpts=()=>all('leads').sort((a,b)=>String(a.name).localeCompare(b.name)).map(l=>[l.id,l.name]);
const projOpts=()=>all('projects').map(p=>[p.id,p.name]);
const teamOpts=()=>S.cloud?window.SunCloud.teamOpts():String(cfg().team).split(',').map(s=>s.trim()).filter(Boolean).map(s=>[s,s]);
const team=()=>teamOpts().map(o=>o[0]);
const who=v=>S.cloud?window.SunCloud.who(v):(v||'');

/* ---------- router ---------- */
const ROUTES={},ACT={};
const ICON={
home:'M4 11 12 4l8 7M6 10v10h12V10M10 20v-6h4v6',
leads:'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM3 20c0-3.5 2.700-5.500 6-5.500s6 2 6 5.500M16 5a3 3 0 0 1 0 6M17.500 15c2.200.6 3.500 2.400 3.500 5',
survey:'M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.800 12 21 12 21zM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
design:'M5 5h14l2 11H3zM12 5v11M4 10.500h16M12 16v4M8 20h8',
proposal:'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
loan:'M3 9l9-5 9 5zM5 10v8M10 10v8M14 10v8M19 10v8M3 21h18',
project:'M4 8h16v12H4zM9 8V5h6v3M4 13h16',
task:'M5 4h14v16H5zM8.500 12l2.500 2.500 4.500-5',
stock:'M12 3l8 4.500v9L12 21l-8-4.500v-9zM4 7.500l8 4.500 8-4.500M12 12v9',
books:'M7 5h11M7 9h11M7 5c8 0 8 9 0 9l7 6',
care:'M14.500 6.500a4 4 0 0 0 5 5L11 20a2.100 2.100 0 0 1-3-3l8.500-8.500M14.500 6.500a4 4 0 0 1 4-3l-2 3 1.500 1.500 3-2',
customer:'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.600-6 8-6s8 2 8 6',
calc:'M6 3h12v18H6zM9 7h6M9 12h.01M12 12h.01M15 12h.01M9 16h.01M12 16h.01M15 16h.01',
company:'M4 21V5l9-2v18M13 9h7v12H4M8 8h1M8 12h1M8 16h1M16 13h1M16 17h1',
more:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
plus:'M12 5v14M5 12h14',cloud:'M7 18a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.500A3.300 3.300 0 0 1 17.500 18z'};
const icon=n=>`<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]||ICON.more}"/></svg>`;
const PAGE_ICON={dashboard:'home',leads:'leads',surveys:'survey',design:'design',proposals:'proposal',loans:'loan',projects:'project',tasks:'task',procurement:'stock',books:'books',om:'care',customer:'customer',calculators:'calc',company:'company',team:'leads',platform:'company'};
const TABS=[['dashboard','Home'],['leads','Leads'],['projects','Projects'],['tasks','Tasks']];
const NAV=[['',[['dashboard','Dashboard']]],['Sell',[['leads','Leads & CRM'],['surveys','Site surveys'],['design','Design studio'],['proposals','Proposals'],['loans','Loans & EMI']]],['Deliver',[['projects','Projects'],['tasks','Tasks'],['procurement','Procurement & stock']]],['Money',[['books','Books']]],['Care',[['om','O&M'],['customer','Customer view']]],['Tools',[['calculators','Calculators'],['company','Company & data']]]];
const allowed=r=>!S.cloud||window.SunCloud.allowed(r);
const route=()=>{const h=location.hash.slice(1);return ROUTES[h]&&allowed(h)?h:allowed('dashboard')?'dashboard':'platform'};
let queued=false,dirty=false;
function scheduleRender(){if(queued)return;queued=true;setTimeout(()=>{queued=false;
  const a=document.activeElement;
  if(a&&a.closest&&a.closest('#main')&&a.matches('input:not([type=checkbox]):not([type=range]),textarea,select')){dirty=true;return}
  render()},0)}
function render(){
  dirty=false;
  const gate=window.SunCloud?.gate();$('#app').classList.toggle('gated',!!gate);
  brand();
  if(gate){$('#main').innerHTML=gate.html;gate.after?.();return}
  const r=route();
  if(S.cloud){$$('#links a').forEach(a=>a.hidden=!allowed(a.hash.slice(1)));
    $$('#links small').forEach(h=>{let n=h.nextElementSibling,any=false;for(;n&&n.tagName==='A';n=n.nextElementSibling)any||=!n.hidden;h.hidden=!any})}
  $$('nav a,#tabs a').forEach(a=>a.classList.toggle('on',a.hash==='#'+r));
  if(S.cloud)$$('#tabs a').forEach(a=>a.hidden=!allowed(a.hash.slice(1)));
  $('#tabs button').classList.toggle('on',!TABS.some(t=>t[0]===r));
  const setup=$('#cloudsetup');if(setup)setup.hidden=!!S.cloud;
  let banner='';
  if(S.mode==='connecting')banner='<div class="banner">Connecting to your data…</div>';
  else if(S.error)banner='<div class="banner">Some records could not be loaded. Reload the page to try again.</div>';
  else if(S.slow)banner='<div class="banner">The database has not answered yet. What you see may be out of date.</div>';
  else if(S.full)banner=`<div class="banner">The ${esc(S.full)} list has reached 1,000 records, so totals may be incomplete. Download a backup and remove old records.</div>`;
  else if(S.readOnly)banner='<div class="banner">You have view-only access. Changes will not be saved.</div>';
  else if(!S.loading&&!all('leads').length&&!all('projects').length&&(!S.cloud||window.SunCloud.manager()))banner=`<div class="banner"><span>Your workspace is empty. Add your first lead, or load made-up example records to try every screen.</span><span class="row">${btn('demo-load','Load example data',{cls:'pri'})}${btn('lead-new','Add a lead')}</span></div>`;
  else if(all('leads').some(l=>l.ex)&&(!S.cloud||window.SunCloud.manager()))banner=`<div class="banner"><span>Records marked “(example)” are made up.</span>${btn('demo-clear','Remove example data')}</div>`;
  const m=$('#main'),view=ROUTES[r];
  m.innerHTML=banner+view.html();
  view.after&&view.after(m);
  window.SunCloud?.prune(m);
}
window.appBack=()=>{
  const d=$('#dlg'),n=$('nav');
  if(d.open){d.close();return true}
  if(n.classList.contains('open')){n.classList.remove('open');return true}
  if(route()==='projects'&&projSel){ACT['proj-back']();return true}
  if(route()!=='dashboard'){location.hash='#dashboard';return true}
  return false;
};
function boot(){
  window.SunCloud?.setup();
  $('#links').innerHTML=NAV.map(([g,l])=>(g?`<small>${g}</small>`:'')+l.map(([h,t])=>`<a href="#${h}">${icon(PAGE_ICON[h])}<span>${t}</span></a>`).join('')).join('')+
    (window.SunCloud&&!window.SunCloud.configured()?`<button type="button" id="cloudsetup" data-act="cl-connect">${icon('cloud')}<span>Set up team login</span></button>`:'');
  const bar=document.createElement('div');bar.id='tabs';bar.setAttribute('role','navigation');bar.setAttribute('aria-label','Main');
  bar.innerHTML=TABS.map(([h,t])=>`<a href="#${h}">${icon(PAGE_ICON[h])}<span>${t}</span></a>`).join('')+`<button type="button">${icon('more')}<span>More</span></button>`;
  $('#app').appendChild(bar);
  bar.onclick=e=>{const n=$('nav');if(e.target.closest('button'))n.classList.toggle('open');else n.classList.remove('open')};
  document.addEventListener('click',e=>{if(e.target.closest('#links a,#links button'))$('nav').classList.remove('open')});
  const nav=$('nav');$('.menu-btn').onclick=()=>nav.classList.toggle('open');
  addEventListener('hashchange',()=>{nav.classList.remove('open');document.activeElement?.blur();render();scrollTo(0,0)});
  document.addEventListener('click',e=>{const t=e.target.closest('[data-act]');if(!t||t.matches('input,select'))return;if(t.dataset.act==='close'){$('#dlg').close();return}ACT[t.dataset.act]?.(t.dataset.id,t,e)});
  document.addEventListener('change',e=>{const t=e.target.closest('input[data-act],select[data-act]');if(t){t.blur();ACT[t.dataset.act]?.(t.dataset.id,t,e)}});
  document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('tr[data-act]'))e.target.click()});
  document.addEventListener('focusout',()=>{if(dirty)scheduleRender()});
  render();initStore();
}
