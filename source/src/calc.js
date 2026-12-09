/* ---------- calculators ---------- */
const CALC={
size:{t:'System size & savings',f:[['units','Monthly consumption (kWh)',350],['tariff','Tariff (₹/unit)',9],['yld','Yield (kWh/kWp/year)',1400],['area','Usable roof area (m²)',60],['load','Sanctioned load (kW)',5],['price','Price per Wp incl. GST (₹)',60]],
 run(v){const need=v.units*12/(v.yld||1),roof=v.area/10,cap=Math.min(need,roof||need,v.load||need),kw=Math.max(0,Math.round(cap*10)/10),gen=kw*v.yld,save=Math.min(gen,v.units*12)*v.tariff,cost=kw*1000*v.price,sub=subsidyFor('Residential',cfg().state,kw);
  return results([['Size to cover consumption',nf(need,2)+' kWp'],['Limit from roof (10 m²/kWp)',nf(roof,2)+' kWp'],['Recommended size',nf(kw,1)+' kWp'],['550 Wp modules',String(Math.ceil(kw/0.55))],['Yearly generation',nf(gen)+' kWh'],['Yearly saving',rs(save)],['Estimated cost',rs(cost)],['Residential subsidy ('+cfg().state+')',rs(sub)],['Simple payback',save>0?nf((cost-sub)/save,1)+' years':'—']])+barChart(MF.map(m=>gen*m),MONTHS,x=>nf(x)+' kWh','Estimated monthly generation')}},
subsidy:{t:'PM Surya Ghar subsidy',f:[['segment','Applicant',['Residential','Housing society','Commercial','Industrial']],['state','State',Object.keys(STATES).sort()],['kw','Capacity (kW; societies: eligible kW)',3]],
 run(v){return results([['Estimated central subsidy',rs(subsidyFor(v.segment,v.state,v.kw))],['Rate band',SPECIAL.includes(v.state)?'Special category':'General']])+'<p class="note">Households: ₹30,000 per kW for the first 2 kW and ₹18,000 for the third, up to ₹78,000. Special category states and UTs get about 10% more. Housing societies: ₹18,000 per kW for common facilities, up to 500 kW. Commercial and industrial get none under this scheme. State top-ups are separate. Check pmsuryaghar.gov.in for current rules and deadlines.</p>'}},
string:{t:'String sizing',f:[['voc','Module Voc (V)',49.9],['vmp','Module Vmp (V)',41.9],['isc','Module Isc (A)',13.9],['bv','Voc temp. coefficient (%/°C)',-0.27],['bp','Vmp temp. coefficient (%/°C)',-0.35],['tmin','Lowest cell temperature (°C)',0],['tmax','Highest cell temperature (°C)',70],['vdc','Inverter max DC voltage (V)',1100],['mlo','MPPT minimum (V)',160],['mhi','MPPT maximum (V)',1000],['imax','Max short-circuit current per MPPT (A)',20]],
 run(v){const cold=v.voc*(1+v.bv/100*(v.tmin-25)),vc=v.vmp*(1+v.bp/100*(v.tmin-25)),hot=v.vmp*(1+v.bp/100*(v.tmax-25)),max=Math.floor(Math.min(v.vdc/cold,v.mhi/vc)),min=Math.ceil(v.mlo/hot),par=Math.floor(v.imax/(v.isc*1.25));
  return results([['Voc at lowest temperature',nf(cold,1)+' V'],['Vmp at highest temperature',nf(hot,1)+' V'],['Modules per string',max>=min?min+' to '+max:'No valid length'],['Parallel strings per MPPT (1.25 × Isc)',String(Math.max(0,par))]])+(par<1?'<p class="note">One string exceeds the current limit with the 1.25 safety factor. Check the inverter datasheet.</p>':'')}},
cable:{t:'Cable size & voltage drop',f:[['sys','Circuit',['DC','AC single phase','AC three phase']],['mat','Conductor',['Copper','Aluminium']],['amps','Current (A)',14],['len','One-way length (m)',30],['volts','System voltage (V)',600],['limit','Allowed drop (%)',2]],
 run(v){const rho=v.mat==='Copper'?0.0183:0.030,k=v.sys==='AC three phase'?Math.sqrt(3):2,amp={2.5:24,4:32,6:41,10:57,16:76,25:101,35:125,50:151,70:192,95:232,120:269,150:300,185:341,240:400};
  const rows=Object.entries(amp).map(([a,i])=>({a:+a,i:i*(v.mat==='Copper'?1:0.78),d:k*v.len*v.amps*rho/a/(v.volts||1)*100})).sort((x,y)=>x.a-y.a);
  const best=rows.find(r=>r.d<=v.limit&&r.i>=v.amps*1.25);
  return results([['Recommended size',best?best.a+' mm²':'Above 240 mm²'],['Voltage drop at that size',best?nf(best.d,2)+'%':'—']])+table([{h:'Size mm²',n:1,v:r=>r.a},{h:'Drop',n:1,v:r=>nf(r.d,2)+'%'},{h:'Approx. ampacity',n:1,v:r=>nf(r.i)+' A'}],rows.slice(0,10))+'<p class="note">Ampacity figures are rough. Apply derating and verify with the cable datasheet and IS codes.</p>'}},
offgrid:{t:'Off-grid & battery',f:[['fan','Fans (75 W): count',4],['fanh','Fan hours/day',10],['led','LED lights (9 W): count',8],['ledh','Light hours/day',6],['fridge','Fridge average watts',150],['other','Other load (W)',300],['otherh','Other hours/day',3],['volt','Battery voltage',['24','12','48','96']],['days','Backup days',1],['dod','Depth of discharge (%)',80],['psh','Peak sun hours',4.5]],
 run(v){const wh=v.fan*75*v.fanh+v.led*9*v.ledh+v.fridge*24+v.other*v.otherh,peak=v.fan*75+v.led*9+v.fridge+v.other,ah=wh*v.days/(num(v.volt)*(v.dod/100||1)*0.9),pv=wh/((v.psh||1)*0.7);
  return results([['Daily energy',nf(wh/1000,2)+' kWh'],['Connected load',nf(peak)+' W'],['Inverter rating (with margin)',nf(peak*1.5/1000,1)+' kVA'],['Battery bank',nf(ah)+' Ah at '+v.volt+' V'],['Solar array',nf(pv/1000,2)+' kWp']])+'<p class="note">Motors and compressors need extra surge capacity.</p>'}},
pump:{t:'Solar water pump',f:[['water','Water needed per day (m³)',60],['head','Total dynamic head (m)',40],['hours','Pumping hours per day',6],['eff','Pump + motor efficiency (%)',50]],
 run(v){const flow=v.water/(v.hours||1),kw=2.725*flow*v.head/1000/(v.eff/100||1),hp=kw/0.746;return results([['Flow rate',nf(flow,1)+' m³/h'],['Input power needed',nf(kw,2)+' kW'],['Pump rating',nf(hp,1)+' HP → choose '+([1,2,3,5,7.5,10,15,20,25,30].find(x=>x>=hp)||'above 30')+' HP'],['Solar array (1.35 × input)',nf(kw*1.35,2)+' kWp']])}},
emi:{t:'Loan EMI',f:[['p','Loan amount (₹)',150000],['r','Interest % per year',7],['n','Tenure (months)',60],['save','Monthly bill saving (₹)',3000]],
 run(v){const e=emi(v.p,v.r,v.n);return results([['Monthly EMI',rs(e)],['Total interest',rs(e*v.n-v.p)],['Total repaid',rs(e*v.n)],['Saving minus EMI, per month',rs(v.save-e)]])}},
roi:{t:'25-year return',f:[['kw','Capacity (kWp)',10],['cost','Net investment (₹)',450000],['yld','Yield (kWh/kWp/year)',1400],['tariff','Tariff (₹/unit)',9],['esc','Tariff rise % per year',3],['om','O&M (₹/kWp/year)',500]],
 run(v){const c=cashflow({kw:v.kw,yld:v.yld,tariff:v.tariff,esc:v.esc,net:v.cost,om:v.om});return results([['Payback',c.payback?nf(c.payback,1)+' years':'Over 25 years'],['25-year generation',nf(c.gen/1000)+' MWh'],['25-year net gain',rs(c.total)],['Cost per unit (undiscounted)',c.gen?'₹'+nf((v.cost+v.om*v.kw*25)/c.gen,2):'—'],['CO₂ avoided (approx.)',nf(c.gen*0.71/1000)+' t']])+barChart(c.rows.map(r=>r.cum),c.rows.map(r=>'Y'+r.y),rs,'Cumulative cash position')}}
};
let calcSel='size';const calcVals={};
ACT['calc']=k=>{calcSel=k;render()};
ROUTES.calculators={html(){
  const c=CALC[calcSel],v=calcVals[calcSel]??=Object.fromEntries(c.f.map(([k,,d])=>[k,Array.isArray(d)?(k==='state'?cfg().state:d[0]):d]));
  return head('Calculators','Engineering and sales estimates. Change any value to update the result.')+`<div class="row">${Object.entries(CALC).map(([k,x])=>`<button type="button" data-act="calc" data-id="${k}" class="${k===calcSel?'on':''}">${esc(x.t)}</button>`).join('')}</div>
  <div class="grid"><div class="card"><h2>${esc(c.t)}</h2><div class="form" id="cform">${c.f.map(([k,l,d])=>fieldHTML({k,label:l,type:Array.isArray(d)?'select':'number',options:Array.isArray(d)?d:undefined},v[k])).join('')}</div></div><div class="card" id="cout"></div></div>`},
after(){const c=CALC[calcSel],v=calcVals[calcSel],run=()=>{$('#cout').innerHTML=c.run(v)};$('#cform').addEventListener('input',e=>{const f=c.f.find(f=>f[0]===e.target.name);v[f[0]]=Array.isArray(f[2])?e.target.value:num(e.target.value);run()});run()}};

/* ---------- company & data ---------- */
const cfgFields=()=>[{k:'company',label:'Company name',req:1},{k:'phone',label:'Phone'},{k:'email',label:'Email'},{k:'gstin',label:'GSTIN'},{k:'address',label:'Address'},{k:'state',label:'Home state',type:'select',options:Object.keys(STATES).sort()},{k:'pricePerW',label:'Default price per Wp before GST (₹)',type:'number'},{k:'gstPct',label:'Default GST %',type:'number'},{k:'tariff',label:'Default tariff (₹/unit)',type:'number'},{k:'escalation',label:'Tariff rise % per year',type:'number'},{k:'om',label:'O&M cost (₹/kWp/year)',type:'number'},{k:'team',label:'Team members, comma separated',type:'textarea',rows:2},{k:'surveyFields',label:'Extra survey questions, one per line',type:'textarea'},{k:'terms',label:'Proposal terms',type:'textarea',rows:4}];
ACT['backup']=()=>saveFile('sundesk-backup-'+today()+'.json',JSON.stringify(S.data));
ACT['restore']=(_,el)=>{const f=el.files[0];if(!f)return;f.text().then(t=>{const d=JSON.parse(t);let n=0;COLLS.forEach(c=>Object.entries(d[c]||{}).forEach(([id,v])=>{
  if(/^[A-Za-z0-9_.~:@+-]{1,150}$/.test(id)&&id!=='.'&&id!=='..'&&v&&typeof v==='object'&&!Array.isArray(v)){
  if(S.cloud)['owner','assignee','surveyor','manager','technician'].forEach(k=>{if(v[k]&&!team().includes(v[k]))v={...v,[k]:team()[0]}});
  if(put(c,{...v,id}))n++}}));toast(n+' records restored');render()}).catch(()=>toast('That file is not a valid backup.'))};
ACT['wipe']=(_,b)=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Tap again to erase every record';return}COLLS.filter(c=>!S.cloud||c!=='config').forEach(c=>all(c).forEach(x=>del(c,x.id)));ED.d=null};
/* shrinks the picked picture so it stays small enough to store with the company settings */
ACT['logo']=async(_,el)=>{const f=el.files[0];if(!f)return;
  try{
    const url=await new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=no;r.readAsDataURL(f)});
    const img=await new Promise((ok,no)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=no;i.src=url});
    if(!img.width||!img.height)throw 0;
    let out='';
    for(const [size,type] of [[320,'image/png'],[320,'image/jpeg'],[200,'image/jpeg'],[128,'image/jpeg']]){
      const s=Math.min(1,size/Math.max(img.width,img.height)),cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(img.width*s));cv.height=Math.max(1,Math.round(img.height*s));
      const g=cv.getContext('2d');if(type==='image/jpeg'){g.fillStyle='#fff';g.fillRect(0,0,cv.width,cv.height)}g.drawImage(img,0,0,cv.width,cv.height);
      out=cv.toDataURL(type,.86);if(out.length<80000)break;
    }
    if(out.length>=150000)throw 0;
    if(put('config',{...(S.data.config.main||{}),logo:out,id:'main'}))toast('Logo saved')
  }catch(e){toast('That picture could not be used. Choose a PNG or JPG.')}
};
ACT['logo-clear']=()=>{if(put('config',{...(S.data.config.main||{}),logo:'',id:'main'}))toast('Logo removed')};
ROUTES.company={html(){const v=cfg();
 if(S.cloud&&!window.SunCloud.manager())return window.SunCloud.accountHTML();
 return (S.cloud?window.SunCloud.accountHTML():'')+head('Company & data','Your details appear on proposals and invoices.')+
 `<div class="card"><h2>Company logo</h2><div class="row">${logo()?`<img class="clogo lg" src="${logo()}" alt="Your company logo">`:'<span class="note">No logo yet. It appears in the app header, home screen, proposals and invoices.</span>'}</div><label class="f">${logo()?'Change logo':'Choose logo'} (PNG or JPG)<input type="file" accept="image/*" data-act="logo"></label>${logo()?`<div class="row">${btn('logo-clear','Remove logo')}</div>`:''}</div>
 <div class="card"><form id="cfg" class="form" novalidate>${cfgFields().filter(f=>!S.cloud||f.k!=='team').map(f=>fieldHTML(f,v[f.k])).join('')}<div class="wide"><button class="pri" type="submit">Save settings</button></div></form></div>
 <div class="card"><h2>Your data</h2><p class="note">${S.cloud?'Records are stored in your organisation’s cloud database. Only your team can open them, within each person’s role.':S.mode==='shared'?'Records are stored in this app’s shared database. People you give edit access see the same data.':'Records are stored only in this browser. Download a backup regularly.'}</p><div class="row">${btn('backup','Download backup')}${btn('demo-load','Load example data')}${btn('wipe','Erase all data',{cls:'danger'})}</div><label class="f">Restore from backup file<input type="file" accept=".json,application/json" data-act="restore"></label></div>`},
after(){if($('#cfg'))$('#cfg').onsubmit=e=>{e.preventDefault();const o=readFields(e.target,cfgFields().filter(f=>!S.cloud||f.k!=='team'));if(o&&put('config',{...(S.data.config.main||{}),...o,id:'main'})){document.activeElement.blur();toast('Settings saved')}}}};

/* ---------- example records ---------- */
ACT['demo-load']=()=>{
  const x=(c,id,d)=>put(c,{...d,id:'ex-'+id,ex:true}),n=' (example)',t=team()[0];
  const L=[['l1','Anita Sharma','Pune','Residential','Referral','Won',3,196000,350],['l2','Green Meadows Society','Pune','Housing society','Website','Proposal sent',30,1650000,3600],['l3','Kiran Cold Storage','Nashik','Commercial','IndiaMART','Negotiation',60,3150000,7000],['l4','Ravi Patil','Satara','Residential','Walk-in','Site survey',5,300000,520],['l5','Deshmukh Engineering','Aurangabad','Industrial','Campaign','New',120,5900000,14500]];
  L.forEach(([id,name,city,segment,source,stage,kw,value,units],i)=>x('leads',id,{name:name+n,phone:'00000 0000'+(i+1),city,state:'Maharashtra',segment,source,stage,kw,value,units,tariff:segment==='Residential'?10:9,owner:t,followUp:stage==='Won'?'':plus(i-2),created:plus(-20),notes:[{at:plus(-5),text:'Spoke on phone, interested.'}]}));
  x('surveys','s1',{leadId:'ex-l4',date:plus(-3),surveyor:t,roofType:'RCC flat',area:70,floors:2,phase:'Single phase',load:5,units:520,cable:25,c0:true,c1:true,c2:true,custom:{}});
  x('proposals','p1',{no:'Q-EX-001',leadId:'ex-l1',date:plus(-18),kw:3,module:'550 Wp mono PERC',inverter:'3 kW on-grid inverter',pricePerW:60,extra:0,discount:0,gstPct:8.9,stateSubsidy:0,yld:1400,tariff:10,escalation:3,om:400,status:'Accepted',segment:'Residential',state:'Maharashtra',terms:cfg().terms});
  x('projects','j1',{name:'Anita Sharma · 3 kWp'+n,leadId:'ex-l1',proposalId:'ex-p1',kw:3.3,modules:6,value:180000,gstPct:8.9,state:'Maharashtra',start:plus(-15),target:plus(20),manager:t,steps:{survey:plus(-14),design:plus(-12),apply:plus(-10),feas:plus(-4)},docs:{d0:true,d1:true}});
  x('projects','j2',{name:'Sunrise School · 20 kWp'+n,kw:20,modules:37,value:900000,gstPct:8.9,state:'Maharashtra',start:plus(-120),target:plus(-60),manager:t,steps:Object.fromEntries(PSTAGE.map(([k],i)=>[k,plus(-115+i*5)])),docs:{d0:true,d1:true,d2:true,d3:true,d4:true,d5:true}});
  x('vendors','v1',{name:'Western PV Distributors'+n,city:'Mumbai',supplies:'Modules, inverters'});
  [['i1','550 Wp module','Module','nos',24,20,9800],['i2','3 kW inverter','Inverter','nos',2,1,21000],['i3','Mounting structure','Structure','kWp',8,5,3800],['i4','DC cable 4 mm²','DC cable','m',180,200,48],['i5','AC cable','AC cable','m',150,50,110],['i6','Earthing kit','Earthing','sets',7,4,1600]].forEach(([id,name,category,unit,opening,reorder,rate])=>x('items',id,{name:name+n,category,unit,opening,reorder,rate,vendorId:'ex-v1'}));
  x('moves','m1',{itemId:'ex-i1',qty:-6,type:'Issue',projectId:'ex-j1',date:plus(-2),rate:9800});
  x('tasks','t1',{title:'Follow up on DISCOM feasibility'+n,due:today(),assignee:t,priority:'High',projectId:'ex-j1',done:false});
  x('tasks','t2',{title:'Schedule structure installation'+n,due:plus(3),assignee:t,priority:'Normal',projectId:'ex-j1',done:false});
  x('invoices','n1',{no:'INV-0001',projectId:'ex-j1',date:plus(-14),due:plus(-7),desc:'Advance for rooftop solar system',taxable:72000,gstPct:8.9});
  x('payments','y1',{invoiceId:'ex-n1',date:plus(-13),amount:50000,mode:'UPI'});
  x('expenses','e1',{projectId:'ex-j1',date:plus(-6),category:'Government fees',amount:2500,note:'Application fee'});
  x('loans','o1',{leadId:'ex-l1',lender:'Example Bank',amount:120000,rate:7,months:60,status:'Sanctioned'});
  x('amcs','a1',{projectId:'ex-j2',start:plus(-60),end:plus(305),fee:18000,cleanEvery:15,lastClean:plus(-18)});
  x('tickets','k1',{projectId:'ex-j2',title:'Inverter shows grid fault'+n,type:'Inverter fault',priority:'Urgent',status:'Open',opened:plus(-1),assignee:t});
  [1,2].forEach(k=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-k);const m=iso(d).slice(0,7);x('readings','j2-'+m,{projectId:'ex-j2',month:m,kwh:Math.round(expected({kw:20,state:'Maharashtra'},m)*(k===1?0.82:0.97))})});
  toast('Example data loaded');render();
};
ACT['demo-clear']=()=>{COLLS.forEach(c=>all(c).filter(x=>x.ex).forEach(x=>del(c,x.id)));ED.d=null;toast('Example data removed')};
boot();
