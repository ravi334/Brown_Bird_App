"""Builds the offline web app (web/) used both for hosting and inside the Android app."""
import pathlib,re,shutil,sys,hashlib
from PIL import Image,ImageDraw
root=pathlib.Path(__file__).resolve().parent; nm=pathlib.Path(sys.argv[1]); web=root/'web'
shutil.rmtree(web,ignore_errors=True); (web/'fonts').mkdir(parents=True); (web/'icons').mkdir()
shutil.copy(nm/'jspdf/dist/jspdf.umd.min.js',web/'jspdf.umd.min.js')
shutil.copy(nm/'@supabase/supabase-js/dist/umd/supabase.js',web/'supabase.js')
shutil.copy(root.parent/'cloud/cloud.js',web/'cloud.js')
cfgfile=root.parent/'cloud/config.js'
shutil.copy(cfgfile,web/'config.js')
css=''
for fam,ws in [('plus-jakarta-sans',[400,500,600,700,800])]:
    for w in ws:
        for block in re.findall(r'@font-face\s*{.*?}',(nm/'@fontsource'/fam/f'{w}.css').read_text(),re.S):
            m=re.search(r'url\(\./files/([^)]+?-(latin|latin-ext)-\d+-normal\.woff2)\)',block)
            if not m: continue
            shutil.copy(nm/'@fontsource'/fam/'files'/m.group(1),web/'fonts'/m.group(1))
            css+=re.sub(r'src:[^;]+;',f'src:url(fonts/{m.group(1)}) format("woff2");',block)+'\n'
(web/'fonts.css').write_text(css)
def icon(n,pad=0.0):
    k=1024; im=Image.new('RGB',(k,k),(17,26,56)); d=ImageDraw.Draw(im)
    def P(x,y): return (k*(pad+(1-2*pad)*x),k*(pad+(1-2*pad)*y))
    d.ellipse([P(.54,.12),P(.84,.42)],fill=(244,183,63))
    for r in range(3):
        for c in range(4):
            y0=.50+r*.125; y1=y0+.105
            q=lambda x,y:P(x+(0.88-y)*0.22,y)
            x0=.09+c*.18; x1=x0+.16
            d.polygon([q(x0,y0),q(x1,y0),q(x1,y1),q(x0,y1)],fill=(111,142,240))
    return im.resize((n,n),Image.LANCZOS)
for n in (192,512): icon(n).save(web/'icons'/f'icon-{n}.png')
icon(512,.1).save(web/'icons'/'maskable-512.png')
for d,n in [('mdpi',48),('hdpi',72),('xhdpi',96),('xxhdpi',144),('xxxhdpi',192)]:
    p=root/'android/res'/f'mipmap-{d}'; p.mkdir(parents=True,exist_ok=True); icon(n).save(p/'ic_launcher.png')
html=(root.parent/'dist/SunDesk.html').read_text()
html,a=re.subn(r'<link rel="stylesheet" href="https://fonts\.googleapis[^>]*>','<link rel="stylesheet" href="fonts.css">',html)
html,b=re.subn(r'<script src="https://cdnjs[^"]*"></script>','<script src="jspdf.umd.min.js"></script><script src="config.js"></script><script src="supabase.js"></script><script src="cloud.js"></script>',html)
assert a==1 and b==1
head='''<title>SunDesk</title><meta name="theme-color" content="#14183a"><link rel="manifest" href="manifest.webmanifest"><link rel="icon" href="icons/icon-192.png">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' https://*.supabase.co; object-src 'none'; base-uri 'none'">'''
html=html.replace('</head>',head+'</head>',1)
html=html.replace('<title>SunDesk Solar Operations</title>\n','',1)
html=html.replace('</body></html>','<script src="pwa.js"></script></body></html>')
(web/'index.html').write_text(html)
(web/'pwa.js').write_text("if('serviceWorker' in navigator&&!window.AndroidBridge&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});\n")
(web/'manifest.webmanifest').write_text('''{"name":"SunDesk Solar Operations","short_name":"SunDesk","id":"./","start_url":"./","scope":"./","display":"standalone","background_color":"#14183a","theme_color":"#14183a",
"icons":[{"src":"icons/icon-192.png","sizes":"192x192","type":"image/png"},{"src":"icons/icon-512.png","sizes":"512x512","type":"image/png"},{"src":"icons/maskable-512.png","sizes":"512x512","type":"image/png","purpose":"maskable"}]}
''')
files=sorted(str(p.relative_to(web)) for p in web.rglob('*') if p.is_file())
ver=hashlib.sha1(b''.join((web/f).read_bytes() for f in files)).hexdigest()[:10]
(web/'sw.js').write_text(f"""const C='sundesk-{ver}',F={['./']+files};
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(F)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('sundesk-')&&n!==C).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin)return;
if(u.pathname.endsWith('/config.js')){{e.respondWith(fetch(e.request).then(r=>{{if(r.ok){{const y=r.clone();caches.open(C).then(c=>c.put(e.request,y))}}return r}}).catch(()=>caches.match(e.request,{{ignoreSearch:true}})));return}}e.respondWith(caches.match(e.request,{{ignoreSearch:true}}).then(r=>r||fetch(e.request)))}});
""")
(web/'_headers').write_text('/sw.js\n  Cache-Control: no-cache\n')
print(len(files),'files, version',ver)
