/* ---------- design studio ---------- */
const RAD=Math.PI/180;
function sunPos(lat,doy,hour){
  const dec=23.45*Math.sin(RAD*360*(284+doy)/365)*RAD,H=15*(hour-12)*RAD,f=lat*RAD;
  const alt=Math.asin(Math.sin(f)*Math.sin(dec)+Math.cos(f)*Math.cos(dec)*Math.cos(H));
  const az=Math.atan2(Math.sin(H),Math.cos(H)*Math.sin(f)-Math.tan(dec)*Math.cos(f));
  return {alt,az};
}
const rot=(p,a)=>({x:p.x*Math.cos(a)-p.y*Math.sin(a),y:p.x*Math.sin(a)+p.y*Math.cos(a)});
function inPoly(p,P){let c=false;for(let i=0,j=P.length-1;i<P.length;j=i++){const a=P[i],b=P[j];if((a.y>p.y)!==(b.y>p.y)&&p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)c=!c}return c}
function segDist(p,a,b){const dx=b.x-a.x,dy=b.y-a.y,t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/((dx*dx+dy*dy)||1)));return Math.hypot(p.x-a.x-t*dx,p.y-a.y-t*dy)}
function overlap(A,B){for(const P of [A,B])for(let i=0;i<P.length;i++){const a=P[i],b=P[(i+1)%P.length],n={x:b.y-a.y,y:a.x-b.x};const pr=Q=>Q.map(q=>q.x*n.x+q.y*n.y),u=pr(A),v=pr(B);if(Math.max(...u)<=Math.min(...v)+1e-9||Math.max(...v)<=Math.min(...u)+1e-9)return false}return true}
function hull(pts){const p=[...pts].sort((a,b)=>a.x-b.x||a.y-b.y);if(p.length<3)return p;const cr=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x);const half=q=>{const h=[];for(const x of q){while(h.length>1&&cr(h[h.length-2],h[h.length-1],x)<=0)h.pop();h.push(x)}h.pop();return h};return [...half(p),...half(p.slice().reverse())]}
const rectPts=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
function shadowOf(o,sun){
  if(sun.alt<=3*RAD)return null;const L=Math.min(60,o.ht/Math.tan(sun.alt)),dx=Math.sin(sun.az)*L,dy=-Math.cos(sun.az)*L;
  const b=rectPts(o.x,o.y,o.w,o.h);return hull([...b,...b.map(p=>({x:p.x+dx,y:p.y+dy}))]);
}
function rowGeom(d){
  const slope=d.orient==='portrait'?num(d.mL):num(d.mW),width=d.orient==='portrait'?num(d.mW):num(d.mL);
  const t=num(d.tilt)*RAD;
  if(d.mount==='flush'){return {width,fp:slope*Math.cos(t),rise:0,pitch:slope*Math.cos(t)+0.02}}
  const s=sunPos(num(d.lat),355,9),fp=slope*Math.cos(t),rise=slope*Math.sin(t);
  const s2=sunPos(num(d.lat),355,15),a=num(d.az)*RAD;
  const gap=s.alt>0?rise*Math.max(0,Math.cos(s.az-a),Math.cos(s2.az-a))/Math.tan(s.alt):rise*3;
  return {width,fp,rise,pitch:fp+Math.max(0.1,gap)};
}
function layout(d){
  const g=rowGeom(d),P=d.roof;
  if(!P||P.length<3||g.width<=0.2||g.fp<=0.2)return {panels:[],...g};
  const th=-num(d.az)*RAD,R=P.map(p=>rot(p,th)),set=Math.max(0,num(d.setback));
  const obs=(d.obs||[]).map(o=>rectPts(o.x-0.3,o.y-0.3,o.w+0.6,o.h+0.6).map(p=>rot(p,th)));
  const shades=[];if(d.noShade)for(let h=9;h<=15;h++){const s=sunPos(num(d.lat),355,h);(d.obs||[]).forEach(o=>{const q=shadowOf(o,s);if(q)shades.push(q.map(p=>rot(p,th)))})}
  const xs=R.map(p=>p.x),ys=R.map(p=>p.y),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
  if((x1-x0)*(y1-y0)>40000)return {panels:[],tooBig:true,...g};
  const fits=c=>{
    const pts=[...c,...c.map((p,i)=>({x:(p.x+c[(i+1)%4].x)/2,y:(p.y+c[(i+1)%4].y)/2}))];
    for(const p of pts){if(!inPoly(p,R))return false;for(let i=0;i<R.length;i++)if(segDist(p,R[i],R[(i+1)%R.length])<set-1e-6)return false}
    if(R.some(v=>v.x>c[0].x-set&&v.x<c[1].x+set&&v.y>c[0].y-set&&v.y<c[2].y+set))return false;
    if(obs.some(o=>overlap(c,o))||shades.some(s=>overlap(c,s)))return false;return true;
  };
  let best=[];
  for(let oy=0;oy<4;oy++){
    const found=[];
    for(let y=y0+set+oy*g.pitch/4;y+g.fp<=y1-set+1e-6;y+=g.pitch){
      let row=[];
      for(let ox=0;ox<4;ox++){const r=[];for(let x=x0+set+ox*g.width/4;x+g.width<=x1-set+1e-6;){const c=rectPts(x,y,g.width,g.fp);if(fits(c)){r.push(c);x+=g.width+0.02}else x+=g.width/4}if(r.length>row.length)row=r}
      found.push(...row);
    }
    if(found.length>best.length)best=found;
  }
  return {panels:best.map(c=>({f:c,w:c.map(p=>rot(p,-th))})),...g};
}
const newDesign=(leadId)=>{const l=get('leads',leadId),st=l?.state||cfg().state,lat=LAT[st]||20;return {name:l?l.name+' roof':'New roof design',leadId:leadId||'',lat,mount:'tilted',orient:'portrait',tilt:Math.round(lat),az:0,setback:0.5,wp:550,mL:2.28,mW:1.13,roofH:6,noShade:false,roof:rectPts(0,0,14,10),obs:[{x:10,y:1,w:2.5,h:2,ht:2}]}};
const ED={d:null,tool:'move',month:11,hour:10,yaw:35,res:null,draft:[],sel:null,img:null,view:null};
function edDesign(){if(!ED.d)ED.d=newDesign();return ED.d}
function edLayout(){ED.res=layout(edDesign())}
const css=v=>getComputedStyle(document.documentElement).getPropertyValue(v).trim();
function setup(cv,ratio){const w=cv.clientWidth||600,h=Math.round(w*ratio),k=Math.min(2,devicePixelRatio||1);cv.width=w*k;cv.height=h*k;cv.style.height=h+'px';const x=cv.getContext('2d');x.setTransform(k,0,0,k,0,0);return {x,w,h}}
function fitView(w,h){
  const d=edDesign(),pts=[...d.roof,...ED.draft];if(!pts.length)return {s:w/30,ox:w*.1,oy:h*.1};
  if(ED.tool==='draw')return ED.view||{s:w/30,ox:w*.15,oy:h*.15};
  const xs=pts.map(p=>p.x),ys=pts.map(p=>p.y),a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys),e=Math.max(...ys);
  const s=Math.min(w/((b-a)*1.35+2),h/((e-c)*1.35+2));return {s,ox:w/2-(a+b)/2*s,oy:h/2-(c+e)/2*s};
}
function path(x,P,V){x.beginPath();P.forEach((p,i)=>x[i?'lineTo':'moveTo'](p.x*V.s+V.ox,p.y*V.s+V.oy));x.closePath()}
function draw2d(){
  const cv=$('#plan');if(!cv)return;const {x,w,h}=setup(cv,.68),d=edDesign();
  if(!ED.drag)ED.view=fitView(w,h);const V=ED.view;
  x.clearRect(0,0,w,h);
  if(ED.img){const m=ED.img;x.globalAlpha=.85;x.drawImage(m.el,V.ox+m.x*V.s,V.oy+m.y*V.s,m.el.width*m.mpp*V.s,m.el.height*m.mpp*V.s);x.globalAlpha=1}
  const step=V.s<8?5:1;x.strokeStyle=css('--line');x.lineWidth=1;x.beginPath();
  for(let gx=Math.floor(-V.ox/V.s/step)*step;gx*V.s+V.ox<w;gx+=step){const X=gx*V.s+V.ox;x.moveTo(X,0);x.lineTo(X,h)}
  for(let gy=Math.floor(-V.oy/V.s/step)*step;gy*V.s+V.oy<h;gy+=step){const Y=gy*V.s+V.oy;x.moveTo(0,Y);x.lineTo(w,Y)}
  x.stroke();
  if(d.roof.length>2){path(x,d.roof,V);x.fillStyle=css('--roof');x.globalAlpha=ED.img?.35:.75;x.fill();x.globalAlpha=1;x.strokeStyle=css('--ink');x.lineWidth=2;x.stroke();
    x.font='11px monospace';x.fillStyle=css('--ink');x.textAlign='center';
    d.roof.forEach((a,i)=>{const b=d.roof[(i+1)%d.roof.length];x.fillText(Math.hypot(b.x-a.x,b.y-a.y).toFixed(1)+' m',(a.x+b.x)/2*V.s+V.ox,(a.y+b.y)/2*V.s+V.oy-4)})}
  (ED.res?.panels||[]).forEach(p=>{path(x,p.w,V);x.fillStyle=css('--cell');x.fill();x.strokeStyle=css('--surface');x.lineWidth=1;x.stroke()});
  const sun=sunPos(num(d.lat),Math.round(ED.month*30.4+21),ED.hour);
  (d.obs||[]).forEach(o=>{const q=shadowOf(o,sun);if(q){path(x,q,V);x.fillStyle='rgba(8,12,28,.38)';x.fill()}});
  (d.obs||[]).forEach((o,i)=>{path(x,rectPts(o.x,o.y,o.w,o.h),V);x.fillStyle=css('--sun');x.fill();if(ED.sel===i){x.strokeStyle=css('--bad');x.lineWidth=3;x.stroke()}x.fillStyle='#111a38';x.textAlign='center';x.font='11px monospace';x.fillText(o.ht+'m',(o.x+o.w/2)*V.s+V.ox,(o.y+o.h/2)*V.s+V.oy+4)});
  if(ED.tool==='move')d.roof.forEach(p=>{x.beginPath();x.arc(p.x*V.s+V.ox,p.y*V.s+V.oy,5,0,7);x.fillStyle=css('--surface');x.fill();x.strokeStyle=css('--ink');x.lineWidth=2;x.stroke()});
  if(ED.draft.length){x.beginPath();ED.draft.forEach((p,i)=>x[i?'lineTo':'moveTo'](p.x*V.s+V.ox,p.y*V.s+V.oy));x.strokeStyle=css('--bad');x.lineWidth=2;x.stroke();ED.draft.forEach(p=>x.fillRect(p.x*V.s+V.ox-3,p.y*V.s+V.oy-3,6,6))}
  if(ED.box){const b=ED.box;path(x,rectPts(b.x,b.y,b.w,b.h),V);x.strokeStyle=css('--bad');x.stroke()}
  x.fillStyle=css('--ink');x.textAlign='center';x.font='bold 12px sans-serif';x.fillText('N',w-18,16);x.beginPath();x.moveTo(w-18,20);x.lineTo(w-23,33);x.lineTo(w-13,33);x.fill();
  const el=$('#sunread');if(el)el.textContent=sun.alt>3*RAD?`${MONTHS[ED.month]} 21, ${ED.hour}:00 solar time · sun ${(sun.alt/RAD).toFixed(0)}° high`:`${MONTHS[ED.month]} 21, ${ED.hour}:00 · sun too low for shadows`;
}
function draw3d(){
  const cv=$('#iso');if(!cv)return;const {x,w,h}=setup(cv,.55),d=edDesign();x.clearRect(0,0,w,h);if(d.roof.length<3)return;
  const cx=sum(d.roof,p=>p.x)/d.roof.length,cy=sum(d.roof,p=>p.y)/d.roof.length,yaw=ED.yaw*RAD,el=32*RAD,H=num(d.roofH);
  const ext=Math.max(...d.roof.map(p=>Math.hypot(p.x-cx,p.y-cy)))||5,s=Math.min(w/(ext*2.4),h/(ext*2*Math.sin(el)+(H+3)*Math.cos(el)));
  const tr=(p,z)=>{const r=rot({x:p.x-cx,y:p.y-cy},yaw);return {X:w/2+r.x*s,Y:h/2+(r.y*Math.sin(el)-(z-H/2)*Math.cos(el))*s,d:r.y}};
  const poly=(pts,fill,stroke)=>{x.beginPath();pts.forEach((q,i)=>x[i?'lineTo':'moveTo'](q.X,q.Y));x.closePath();x.fillStyle=fill;x.fill();if(stroke){x.strokeStyle=stroke;x.lineWidth=1;x.stroke()}};
  const wall=css('--muted'),line=css('--ink');
  d.roof.map((a,i)=>{const b=d.roof[(i+1)%d.roof.length];return [tr(a,0),tr(b,0),tr(b,H),tr(a,H)]}).sort((a,b)=>(a[0].d+a[1].d)-(b[0].d+b[1].d)).forEach(q=>poly(q,wall,line));
  poly(d.roof.map(p=>tr(p,H)),css('--roof'),line);
  const items=[];
  (ED.res?.panels||[]).forEach(p=>{const flush=d.mount==='flush',lo=H+.15,hi=lo+(flush?0:ED.res.rise);const q=[tr(p.w[0],hi),tr(p.w[1],hi),tr(p.w[2],lo),tr(p.w[3],lo)];items.push({d:sum(q,v=>v.d)/4,f:()=>poly(q,css('--cell'),css('--surface'))})});
  (d.obs||[]).forEach(o=>{const b=rectPts(o.x,o.y,o.w,o.h),z=H+num(o.ht);items.push({d:sum(b,p=>tr(p,H).d)/4,f:()=>{b.map((a,i)=>{const c=b[(i+1)%4];return [tr(a,H),tr(c,H),tr(c,z),tr(a,z)]}).sort((u,v)=>(u[0].d+u[1].d)-(v[0].d+v[1].d)).forEach(q=>poly(q,css('--sun'),line));poly(b.map(p=>tr(p,z)),css('--sun-soft'),line)}})});
  items.sort((a,b)=>a.d-b.d).forEach(i=>i.f());
}
function edStats(){
  const d=edDesign(),r=ED.res,n=r.panels.length,kwp=n*num(d.wp)/1000;
  const P=d.roof,area=Math.abs(P.reduce((s,a,i)=>{const b=P[(i+1)%P.length];return s+a.x*b.y-b.x*a.y},0))/2;
  const st=get('leads',d.leadId)?.state||cfg().state,y=STATES[st]||1350;
  return {n,kwp,area,annual:kwp*y,r,y,st};
}
function edRefresh(){edLayout();const s=edStats(),el=$('#dstats');if(el)el.innerHTML=results([['Modules',String(s.n)],['Capacity',nf(s.kwp,2)+' kWp'],['Roof area',nf(s.area,1)+' m²'],['Row spacing (front to front)',nf(s.r.pitch,2)+' m'],['Yearly generation ('+s.st+')',nf(s.annual)+' kWh']])+(s.r.tooBig?'<p class="note">Roof is larger than the auto-layout limit of 4 hectares.</p>':'');draw2d();draw3d()}
const dFields=[['wp','Module power (Wp)'],['mL','Module length (m)'],['mW','Module width (m)'],['tilt','Tilt (°)'],['az','Facing: degrees from south (+ west)'],['setback','Edge setback (m)'],['lat','Latitude (°)'],['roofH','Building height (m)']];
ROUTES.design={html(){
  const d=edDesign();
  return head('Design studio','Draw the roof, mark obstacles, and the modules are placed for you. 1 grid square is 1 m.',btn('d-save','Save design',{cls:'pri'})+btn('d-new','New')+btn('d-propose','Use in proposal'))+
  `<div class="row"><select id="dload" aria-label="Open saved design" style="max-width:280px"><option value="">Open a saved design…</option>${all('designs').map(x=>`<option value="${esc(x.id)}">${esc(x.name)} · ${nf(x.kwp,2)} kWp</option>`).join('')}</select>${d.id?btn('d-del','Delete this design',{cls:'danger sm'}):''}</div>
  <div class="studio"><div>
  <div class="row">${[['move','Move points'],['draw','Draw roof'],['obs','Add obstacle']].map(([t,l])=>`<button type="button" data-act="d-tool" data-id="${t}" class="${ED.tool===t?'on':''}">${l}</button>`).join('')}${ED.tool==='draw'?btn('d-finish','Close roof shape',{cls:'pri'}):''}${ED.sel!=null?btn('d-delobs','Delete obstacle',{cls:'danger'}):''}</div>
  <canvas id="plan" aria-label="Roof plan editor"></canvas>
  <div class="row"><span id="sunread" class="note"></span></div>
  <div class="form"><label class="f">Shadow month<input type="range" id="dm" min="0" max="11" value="${ED.month}"></label><label class="f">Shadow hour<input type="range" id="dh" min="7" max="17" value="${ED.hour}"></label><label class="f">Rotate 3D view<input type="range" id="dy" min="-180" max="180" value="${ED.yaw}"></label></div>
  <canvas id="iso" aria-label="3D preview of the roof"></canvas></div>
  <div><div class="card"><div id="dstats"></div></div>
  <div class="card"><div class="form"><label class="f wide">Design name<input id="d_name" value="${esc(d.name)}"></label><label class="f wide">Lead<select id="d_leadId"><option value="">Not linked</option>${leadOpts().map(([a,b])=>`<option value="${esc(a)}" ${a===d.leadId?'selected':''}>${esc(b)}</option>`).join('')}</select></label>
  <label class="f">Mounting<select id="d_mount"><option value="tilted" ${d.mount==='tilted'?'selected':''}>Tilted on flat roof</option><option value="flush" ${d.mount==='flush'?'selected':''}>Flush on sloped roof</option></select></label><label class="f">Orientation<select id="d_orient"><option value="portrait" ${d.orient==='portrait'?'selected':''}>Portrait</option><option value="landscape" ${d.orient==='landscape'?'selected':''}>Landscape</option></select></label>
  ${dFields.map(([k,l])=>`<label class="f">${l}<input type="number" step="any" id="d_${k}" value="${esc(d[k])}"></label>`).join('')}
  <label class="ck wide"><input type="checkbox" id="d_noShade" ${d.noShade?'checked':''}> Skip spots shaded 9am–3pm on 21 December</label>
  <label class="f">New obstacle height (m)<input type="number" step="any" id="d_obsH" value="${esc(ED.obsH??1.5)}"></label></div></div>
  <div class="card"><h3>Trace over a roof image</h3><label class="f">Upload a top-view photo or map screenshot (north up)<input type="file" id="dimg" accept="image/*"></label><label class="f">Real width of the image (m)<input type="number" step="any" id="dimgw" value="${ED.img?(ED.img.el.width*ED.img.mpp).toFixed(1):30}"></label>${ED.img?btn('d-noimg','Remove image',{cls:'sm'}):''}<p class="note">The image is only used on this screen and is not saved.</p></div></div></div>
  <p class="note">Layout and shadows are for sales and early planning. Confirm dimensions, structural loading and shade on site.</p>`;
},after(){
  const d=edDesign();
  const num_=new Set(dFields.map(f=>f[0]));
  ['name','leadId','mount','orient',...num_,'noShade'].forEach(k=>{const el=$('#d_'+k);const ev=el.type==='text'||el.type==='number'?'input':'change';el.addEventListener(ev,()=>{d[k]=el.type==='checkbox'?el.checked:num_.has(k)?num(el.value):el.value;if(k==='leadId'){const l=get('leads',d.leadId);if(l&&LAT[l.state]){d.lat=LAT[l.state];$('#d_lat').value=d.lat}}if(k!=='name')edRefresh()})});
  $('#d_obsH').oninput=e=>{ED.obsH=num(e.target.value);if(ED.sel!=null){d.obs[ED.sel].ht=ED.obsH;edRefresh()}};
  $('#dm').oninput=e=>{ED.month=+e.target.value;draw2d()};$('#dh').oninput=e=>{ED.hour=+e.target.value;draw2d()};$('#dy').oninput=e=>{ED.yaw=+e.target.value;draw3d()};
  $('#dload').onchange=e=>{const x=get('designs',e.target.value);if(x){ED.d=JSON.parse(JSON.stringify(x));ED.sel=null;ED.draft=[];ED.tool='move';e.target.blur();render()}};
  $('#dimg').onchange=e=>{const f=e.target.files[0];if(!f)return;const im=new Image();im.onload=()=>{const wm=num($('#dimgw').value)||30;ED.img={el:im,mpp:wm/im.width,x:0,y:0};ED.d.roof=[];ED.d.obs=[];ED.draft=[];ED.tool='draw';ED.view=null;const cv=$('#plan'),cw=cv.clientWidth;ED.view={s:cw/(wm*1.05),ox:cw*.02,oy:cw*.02};e.target.blur();render()};im.onerror=()=>toast('That image could not be read.');im.src=URL.createObjectURL(f)};
  $('#dimgw').onchange=e=>{if(ED.img){ED.img.mpp=(num(e.target.value)||30)/ED.img.el.width;ED.view={s:$('#plan').clientWidth/(num(e.target.value)*1.05),ox:8,oy:8};draw2d()}};
  const cv=$('#plan');
  const at=e=>{const b=cv.getBoundingClientRect(),V=ED.view;return {x:Math.round((e.clientX-b.left-V.ox)/V.s*4)/4,y:Math.round((e.clientY-b.top-V.oy)/V.s*4)/4}};
  cv.onpointerdown=e=>{const p=at(e),V=ED.view;cv.setPointerCapture(e.pointerId);
    if(ED.tool==='draw'){const f=ED.draft[0];if(ED.draft.length>2&&Math.hypot(p.x-f.x,p.y-f.y)*V.s<14){ACT['d-finish']();return}ED.draft.push(p);draw2d();return}
    if(ED.tool==='obs'){ED.drag={type:'box',a:p};return}
    const i=d.roof.findIndex(q=>Math.hypot(q.x-p.x,q.y-p.y)*V.s<14);if(i>=0){ED.drag={type:'pt',i};return}
    let k=-1;d.obs.forEach((o,j)=>{if(p.x>=o.x&&p.x<=o.x+o.w&&p.y>=o.y&&p.y<=o.y+o.h)k=j});
    const had=ED.sel;ED.sel=k>=0?k:null;if(k>=0){ED.drag={type:'obs',i:k,dx:p.x-d.obs[k].x,dy:p.y-d.obs[k].y}}
    if(had!==ED.sel&&k<0)render();else draw2d();};
  cv.onpointermove=e=>{const g=ED.drag;if(!g)return;const p=at(e);
    if(g.type==='pt')d.roof[g.i]=p;else if(g.type==='obs'){d.obs[g.i].x=p.x-g.dx;d.obs[g.i].y=p.y-g.dy}else ED.box={x:Math.min(p.x,g.a.x),y:Math.min(p.y,g.a.y),w:Math.abs(p.x-g.a.x),h:Math.abs(p.y-g.a.y)};draw2d()};
  cv.onpointerup=cv.onpointercancel=()=>{const g=ED.drag;if(!g)return;ED.drag=null;
    if(g.type==='box'){const b=ED.box;ED.box=null;if(b&&b.w>=.25&&b.h>=.25){d.obs.push({...b,ht:num(ED.obsH??1.5)});ED.sel=d.obs.length-1}edLayout();render();return}
    edLayout();if(g.type==='obs')render();else edRefresh()};
  edRefresh();
}};
ACT['d-tool']=t=>{ED.tool=t;ED.draft=[];ED.sel=null;if(t==='draw'){const cv=$('#plan');ED.view=ED.img?ED.view:{s:cv.clientWidth/30,ox:cv.clientWidth*.15,oy:cv.clientWidth*.1};ED.d.roof=[];ED.d.obs=[]}render()};
ACT['d-finish']=()=>{if(ED.draft.length<3){toast('Tap at least three corners.');return}ED.d.roof=ED.draft;ED.draft=[];ED.tool='move';render()};
ACT['d-delobs']=()=>{ED.d.obs.splice(ED.sel,1);ED.sel=null;render()};
ACT['d-noimg']=()=>{ED.img=null;render()};
ACT['d-new']=()=>{ED.d=newDesign();ED.sel=null;ED.draft=[];ED.img=null;ED.tool='move';render()};
ACT['d-del']=(_,b)=>{if(!b.dataset.sure){b.dataset.sure=1;b.textContent='Tap again to delete';return}del('designs',ED.d.id);ACT['d-new']()};
function saveDesign(){
  const d=edDesign();if(d.roof.length<3){toast('Draw the roof first.');return null}
  edLayout();const s=edStats();
  const out=document.createElement('canvas');out.width=720;out.height=480;const o=out.getContext('2d');
  o.fillStyle='#fff';o.fillRect(0,0,720,480);const xs=d.roof.map(p=>p.x),ys=d.roof.map(p=>p.y),a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys),e=Math.max(...ys),k=Math.min(660/((b-a)||1),420/((e-c)||1)),V={s:k,ox:360-(a+b)/2*k,oy:240-(c+e)/2*k};
  path(o,d.roof,V);o.fillStyle='#d3d9e6';o.fill();o.strokeStyle='#141b30';o.lineWidth=2;o.stroke();
  ED.res.panels.forEach(p=>{path(o,p.w,V);o.fillStyle='#2c4fb0';o.fill();o.strokeStyle='#fff';o.lineWidth=1;o.stroke()});
  d.obs.forEach(q=>{path(o,rectPts(q.x,q.y,q.w,q.h),V);o.fillStyle='#e39b0d';o.fill()});
  const id=put('designs',{...d,count:s.n,kwp:+s.kwp.toFixed(2),snap:out.toDataURL('image/jpeg',.8)});
  if(id){d.id=id;toast('Design saved')}return id;
}
ACT['d-save']=()=>{if(saveDesign())render()};
ACT['d-propose']=()=>{const d=edDesign();if(!d.leadId){toast('Link this design to a lead first.');return}if(saveDesign()){propForm(null,d.leadId)}};
ACT['design-for']=id=>{const x=all('designs').filter(d=>d.leadId===id).pop();ED.d=x?JSON.parse(JSON.stringify(x)):newDesign(id);ED.sel=null;ED.draft=[];ED.tool='move';ED.img=null;$('#dlg').close();if(route()==='design')render();else location.hash='#design'};
