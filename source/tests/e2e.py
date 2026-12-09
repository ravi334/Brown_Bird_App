"""End to end: real web app + real supabase-js + real PostgREST + real schema. Only the login service is a small stand-in.
Usage: reset_db.sh, then: python3 e2e.py <path to postgrest binary>"""
import json, sys, time, subprocess, pathlib, urllib.request, urllib.error, uuid, re, mimetypes
from urllib.parse import urlparse, parse_qs
import psycopg, jwt
from playwright.sync_api import sync_playwright
WEB = pathlib.Path(__file__).resolve().parent.parent / 'mobile/web'
SHOTS = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else '/tmp'); SECRET = 'test-secret-test-secret-test-secret-123456'
pathlib.Path('/tmp/pgrst.conf').write_text(f'db-uri="postgres://authenticator:test@127.0.0.1/sundesk"\ndb-schemas="public"\ndb-anon-role="anon"\njwt-secret="{SECRET}"\nserver-port=3999\n')
srv = subprocess.Popen([sys.argv[1], '/tmp/pgrst.conf'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(3)
db = psycopg.connect("host=127.0.0.1 dbname=sundesk user=postgres password=test", autocommit=True)
ANON = jwt.encode({'role': 'anon', 'exp': int(time.time()) + 36000}, SECRET, 'HS256')
passwords = {}
def session(uid, email):
    exp = int(time.time()) + 3600
    u = {'id': uid, 'email': email, 'aud': 'authenticated', 'role': 'authenticated'}
    return {'access_token': jwt.encode({'sub': uid, 'email': email, 'role': 'authenticated', 'aud': 'authenticated', 'exp': exp}, SECRET, 'HS256'),
            'refresh_token': 'r.' + uid, 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': exp, 'user': u}
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*'}
def backend(route):
    q = route.request; u = urlparse(q.url)
    if q.method == 'OPTIONS': return route.fulfill(status=204, headers=CORS)
    def reply(status, body): route.fulfill(status=status, headers={**CORS, 'content-type': 'application/json'}, body=json.dumps(body))
    if u.path.startswith('/auth/v1/'):
        b = json.loads(q.post_data or '{}'); what = u.path.split('/')[-1]
        if what == 'signup':
            uid = str(db.execute("insert into auth.users(email,email_confirmed_at) values(%s,now()) returning id", (b['email'],)).fetchone()[0])
            passwords[b['email']] = (b['password'], uid); return reply(200, {'id': uid, 'email': b['email'], 'aud': 'authenticated'})
        if what == 'token':
            if parse_qs(u.query)['grant_type'][0] == 'password':
                p = passwords.get(b.get('email'))
                if not p or p[0] != b['password']: return reply(400, {'error': 'invalid_grant', 'error_description': 'Invalid login credentials'})
                return reply(200, session(p[1], b['email']))
            uid = b['refresh_token'][2:]; return reply(200, session(uid, ''))
        if what == 'logout': return route.fulfill(status=204, headers=CORS)
        return reply(200, {})
    req = urllib.request.Request('http://127.0.0.1:3999' + u.path.removeprefix('/rest/v1') + ('?' + u.query if u.query else ''), method=q.method, data=q.post_data_buffer,
        headers={k: v for k, v in q.headers.items() if k.lower() in ('authorization', 'content-type', 'accept', 'prefer', 'range', 'range-unit', 'accept-profile', 'content-profile')})
    try: r = urllib.request.urlopen(req); status, body, h = r.status, r.read(), r.headers
    except urllib.error.HTTPError as e: status, body, h = e.code, e.read(), e.headers
    route.fulfill(status=status, headers={**CORS, 'content-type': h.get('content-type', 'application/json')}, body=body)
def static(route):
    p = urlparse(route.request.url).path.lstrip('/') or 'index.html'
    if p == 'config.js': return route.fulfill(content_type='application/javascript', body=f"window.SUNDESK_CONFIG={{url:'https://testproj.supabase.co',key:'{ANON}'}};")
    f = WEB / p
    if not f.is_file(): return route.fulfill(status=404, body='')
    route.fulfill(content_type={'.js': 'application/javascript', '.woff2': 'font/woff2'}.get(f.suffix) or mimetypes.guess_type(p)[0] or 'text/plain', body=f.read_bytes())

passed = 0; failed = []; errors = []
def check(name, cond, extra=''):
    global passed
    if cond: passed += 1
    else: failed.append(f'{name} {extra}')
with sync_playwright() as pw:
    browser = pw.chromium.launch()
    def page(tag, w=1280, h=900):
        c = browser.new_context(viewport={'width': w, 'height': h}); c.route('https://testproj.supabase.co/**', backend); c.route('https://app.test/**', static)
        p = c.new_page(); p.set_default_timeout(8000)
        p.on('pageerror', lambda e: errors.append(f'{tag}: {e.message}'))
        p.on('console', lambda m: m.type == 'error' and 'Failed to load resource' not in m.text and errors.append(f'{tag}: {m.text}'))
        p.goto('https://app.test/'); p.wait_for_selector('.authbox #af'); return p
    def idle(p, ms=900):
        p.wait_for_timeout(ms)
    def submit(p): p.click('#af button[type=submit]'); idle(p)
    def signup(p, email, code=''):
        p.click('button[data-act=cl-tab][data-id=up]'); p.fill('#fld_email', email); p.fill('#fld_password', 'password123'); p.fill('#fld_code', code); submit(p)
    def signin(p, email, pwd='password123'):
        p.wait_for_selector('#fld_password'); p.fill('#fld_email', email); p.fill('#fld_password', pwd); submit(p)
    def go(p, r): p.evaluate('r=>location.hash=r', r); idle(p, 350)
    def nav(p): return p.eval_on_selector_all('#links a', 'a=>a.filter(x=>!x.hidden).map(x=>x.hash.slice(1))')
    def text(p): return p.inner_text('#main')
    def count(coll, org=None): return db.execute("select count(*) from records where collection=%s and not deleted", (coll,)).fetchone()[0]
    def sync(p): p.evaluate('()=>ACT["cl-sync"]()'); idle(p, 1500)
    def joincode(p):
        p.wait_for_selector('#invtext'); code = re.search(r'invite code (\w+)', p.input_value('#invtext')).group(1); p.click('#dlg button[data-act=close]'); return code

    # platform admin
    P = page('platform'); signup(P, 'platform@x.test'); check('signup asks to confirm email', 'confirmation link' in text(P), text(P))
    db.execute("insert into private.platform_admins select id from auth.users where email='platform@x.test'")
    signin(P, 'platform@x.test', 'wrongpass1'); check('wrong password refused', 'Invalid login' in text(P), text(P))
    signin(P, 'platform@x.test'); idle(P)
    check('platform sees organisations only', nav(P) == ['company', 'platform'], nav(P))
    def neworg(name, email):
        P.click('button[data-act=cl-neworg]'); P.fill('#fld_name', name); P.fill('#fld_email', email); P.click('#dlg button[type=submit]'); return joincode(P)
    codeA = neworg('Alpha Solar', 'owner@a.test'); codeB = neworg('Beta Solar', 'owner@b.test')

    def onboard(tag, email, code, name, w=1280):
        p = page(tag, w); signup(p, email, code); signin(p, email); p.wait_for_selector('#fld_name'); check(f'{tag} code prefilled', p.input_value('#fld_code') == code)
        p.fill('#fld_name', name); submit(p); p.wait_for_selector('#main .head, #main .hero'); idle(p); return p
    O = onboard('owner', 'owner@a.test', codeA, 'Asha Owner')
    check('owner nav', {'team', 'books', 'procurement', 'company'} <= set(nav(O)) and 'platform' not in nav(O), nav(O))
    O.click('button[data-act=demo-load]'); idle(O, 5000)
    check('demo saved to cloud', count('leads') == 5 and count('projects') == 2 and count('projectfin') == 2 and count('amcfin') == 1, [count('leads'), count('projects'), count('projectfin'), count('amcfin')])
    check('money not stored on project', db.execute("select count(*) from records where collection='projects' and data ? 'value'").fetchone()[0] == 0)
    sync(O); check('owner still sees contract value', O.evaluate("all('projects').every(p=>p.value>0)"))
    roles = {'sales': 'Sam Sales', 'engineer': 'Esha Engineer', 'technician': 'Tariq Tech', 'accounts': 'Anu Accounts'}
    pages = {}
    for r, n in roles.items():
        go(O, 'team'); O.click('button[data-act=cl-invite]'); O.fill('#fld_email', f'{r}@a.test'); O.select_option('#fld_role', r); O.click('#dlg button[type=submit]')
        pages[r] = onboard(r, f'{r}@a.test', joincode(O), n, 390 if r == 'technician' else 1280)
    S, E, T, C = (pages[r] for r in roles)
    uid = lambda r: passwords[f'{r}@a.test'][1]
    # owner assigns work through the app
    sync(O)
    go(O, 'leads'); O.click('button.t:has-text("Ravi Patil")'); O.click('#dlg button[data-act=lead-edit]'); O.select_option('#fld_owner', uid('sales')); O.click('#dlg button[type=submit]'); idle(O)
    go(O, 'projects'); O.click('tr[data-act=proj-open]:has-text("Anita")'); O.click('button[data-act=proj-edit]'); O.select_option('#fld_technician', uid('technician')); O.fill('#fld_siteAddress', 'Plot 4, Pune'); O.click('#dlg button[type=submit]'); idle(O)
    go(O, 'tasks'); O.click('tr[data-act=task-open]:has-text("DISCOM")'); O.select_option('#fld_assignee', uid('technician')); O.click('#dlg button[type=submit]'); idle(O, 1500)
    for p in pages.values(): sync(p)
    expect = {'sales': ['dashboard', 'leads', 'surveys', 'design', 'proposals', 'loans', 'tasks', 'calculators', 'company'],
              'engineer': ['dashboard', 'leads', 'surveys', 'design', 'projects', 'tasks', 'procurement', 'om', 'customer', 'calculators', 'company'],
              'technician': ['dashboard', 'projects', 'tasks', 'om', 'calculators', 'company'],
              'accounts': ['dashboard', 'leads', 'proposals', 'loans', 'projects', 'tasks', 'procurement', 'books', 'om', 'customer', 'calculators', 'company']}
    for r, p in pages.items():
        check(f'{r} nav', nav(p) == expect[r], nav(p))
        for route in nav(p):
            go(p, route); t = text(p); check(f'{r} {route} renders', len(t) > 40 and not re.search(r'NaN|undefined|\[object', t), t[:200])
            check(f'{r} {route} fits', p.evaluate('document.documentElement.scrollWidth-innerWidth') <= 0)
        go(p, 'team'); check(f'{r} cannot open team', 'Invite person' not in text(p))
        go(p, 'company'); check(f'{r} no settings or backup', p.locator('#cfg').count() == 0 and p.locator('button[data-act=backup]:visible').count() == 0)
    # sales
    go(S, 'leads'); check('sales sees only own lead', S.evaluate("all('leads').map(l=>l.name)") == ['Ravi Patil (example)'], S.evaluate("all('leads').map(l=>l.name)"))
    check('sales holds no costs', S.evaluate("all('items').length+all('expenses').length+all('invoices').length+all('projects').length") == 0)
    S.click('.head button[data-act=lead-new]'); S.fill('#fld_name', 'Sales New Lead'); S.fill('#fld_kw', '4'); S.click('#dlg button[type=submit]'); idle(S)
    S.click('button.t:has-text("Sales New Lead")'); S.click('#dlg button[data-act=prop-for]'); S.click('#dlg button[type=submit]'); idle(S, 1500)
    check('sales proposal has no start-project button', S.locator('#dlg button[data-act=prop-accept]:visible').count() == 0)
    S.screenshot(path=str(SHOTS / 'e-sales.png')); S.click('#dlg button[data-act=close]')
    check('sales records saved', count('leads') == 6 and count('proposals') == 2)
    sync(O); check('owner sees sales lead with owner', O.evaluate("all('leads').some(l=>l.name==='Sales New Lead'&&who(l.owner)==='Sam Sales')"))
    # technician
    check('tech only assigned', T.evaluate("all('projects').length") == 1 and T.evaluate("all('leads').length+all('invoices').length+all('items').length+all('projectfin'===1?[]:'proposals').length") == 0)
    go(T, 'projects'); T.click('tr[data-act=proj-open]'); idle(T, 300); t = text(T)
    check('tech sees no money', '₹' not in t and 'Plot 4' in t, t[:300])
    check('tech no edit button', T.locator('button[data-act=proj-edit]:visible').count() == 0)
    T.check('input[data-act=step][data-id=material]'); idle(T, 1500)
    check('tech progress saved', db.execute("select data->'steps'->>'material' is not null from records where collection='projects' and id='ex-j1'").fetchone()[0])
    T.screenshot(path=str(SHOTS / 'e-tech.png'), full_page=False)
    go(T, 'dashboard'); T.screenshot(path=f'{sys.argv[2]}/e-tech-home.png')
    tabs = T.eval_on_selector_all('#tabs a', 'a=>a.filter(x=>x.offsetParent).map(x=>x.hash.slice(1))'); check('tech tabs limited by role', 'leads' not in tabs and 'tasks' in tabs, tabs)
    shown = T.eval_on_selector_all('.quick button', 'a=>a.filter(x=>x.offsetParent).map(x=>x.dataset.act)'); check('tech has no create shortcuts', shown == [], shown)
    LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
    O.evaluate("l=>put('config',{...S.data.config.main,id:'main',logo:l})", LOGO); idle(O, 2500); sync(T)
    check('team sees company logo', T.evaluate('cfg().logo') == LOGO and T.locator('nav .logo img').count() == 1)
    check('logo save keeps prices', O.evaluate('cfg().pricePerW') > 0 and db.execute("select count(*) from records where collection='config' and id='main' and data ? 'pricePerW'").fetchone()[0] == 0)
    pid = T.evaluate("all('projects')[0].id"); T.evaluate('i=>ACT["proj-open"](i)', pid); idle(T, 500)
    check('tech sees no balance', T.locator('.owe').count() == 0 and '₹' not in text(T), text(T)[:300])
    T.click('#main [data-act=wa]'); idle(T, 300); kinds = T.eval_on_selector_all('#dlg .row button[data-act^=wa-]', 'a=>a.map(x=>x.dataset.act)')
    check('tech can send progress only', kinds == ['wa-progress', 'wa-copy'] or kinds == ['wa-progress'], kinds)
    T.evaluate("i=>ACT['wa-balance'](i)", pid); idle(T, 300); check('tech cannot build money message', '₹' not in T.input_value('#wa-msg'), T.input_value('#wa-msg'))
    T.click('#dlg [data-act=close]')
    sync(O); O.evaluate('i=>ACT["proj-open"](i)', pid); idle(O, 500); check('owner sees balance', 'Pending from customer' in text(O))
    go(T, 'tasks'); T.click('tr[data-act=task-open]:has-text("DISCOM")'); T.check('#fld_done'); T.click('#dlg button[type=submit]'); idle(T, 1500)
    check('tech completes task', db.execute("select (data->>'done')::boolean from records where id='ex-t1'").fetchone()[0])
    T.click('tr[data-act=task-open]:has-text("DISCOM")'); check('tech has no delete', T.locator('#delbtn:visible').count() == 0); T.fill('#fld_title', 'changed by tech'); T.click('#dlg button[type=submit]'); idle(T, 2500)
    check('tech title change refused by server', db.execute("select data->>'title' from records where id='ex-t1'").fetchone()[0].startswith('Follow up'))
    check('refused change rolled back on screen', 'changed by tech' not in text(T), text(T)[:300])
    # accounts
    go(C, 'books'); C.click('tr[data-act=inv-open]'); C.click('#dlg button[data-act=pay-new]'); C.fill('#fld_amount', '1000'); C.click('#dlg button[type=submit]'); idle(C, 1500)
    check('accounts records payment', count('payments') == 2)
    C.evaluate("$('#dlg').close()"); go(C, 'proposals'); check('accounts proposals read only', C.locator('button[data-act=prop-new]:visible').count() == 0)
    # engineer
    check('engineer holds no money', E.evaluate("all('invoices').length+all('expenses').length+all('proposals').length+all('projects').filter(p=>'value' in p).length") == 0)
    go(E, 'projects'); E.click('tr[data-act=proj-open]:has-text("Sunrise")'); check('engineer no rupee on project', '₹' not in text(E), text(E)[:200])
    E.click('button[data-act=proj-edit]'); check('engineer has no value field', E.locator('#fld_value').count() == 0); E.fill('#fld_discom', 'MSEDCL 123'); E.click('#dlg button[type=submit]'); idle(E, 1500)
    check('engineer edit keeps money', db.execute("select (data->>'value')::numeric from records where collection='projectfin' and id='ex-j2'").fetchone()[0] == 900000)
    # conflict between two people
    sync(O); sync(E)
    O.evaluate("put('projects',{...get('projects','ex-j2'),discom:'owner version'})"); idle(O, 1500)
    E.evaluate("put('projects',{...get('projects','ex-j2'),discom:'engineer version'})"); idle(E, 2500)
    check('conflict protects first save', db.execute("select data->>'discom' from records where collection='projects' and id='ex-j2'").fetchone()[0] == 'owner version')
    check('loser sees latest', E.evaluate("get('projects','ex-j2').discom") == 'owner version')
    # settings
    go(O, 'company'); O.fill('#fld_company', 'Alpha Solar Pvt Ltd'); O.fill('#fld_pricePerW', '58'); O.click('#cfg button[type=submit]'); idle(O, 1500); sync(S); sync(T)
    check('settings shared', S.evaluate('[cfg().company,cfg().pricePerW]') == ['Alpha Solar Pvt Ltd', 58])
    check('technician gets no pricing', T.evaluate("raw=>cfg().pricePerW") != 58)
    # team page, deactivation
    go(O, 'team'); idle(O, 1200); t = text(O); check('team lists people and log', all(n in t for n in roles.values()) and 'created' in t, t[:300])
    O.screenshot(path=str(SHOTS / 'e-team.png'))
    O.click('tr[data-act=cl-member]:has-text("Sam Sales")'); O.uncheck('#fld_active'); O.click('#dlg button[type=submit]'); idle(O, 1500)
    sync(S); check('deactivated user locked out', 'Access paused' in text(S), text(S)[:200]); check('deactivated data cleared', S.evaluate("all('leads').length") == 0)
    # second organisation
    B = onboard('ownerB', 'owner@b.test', codeB, 'Bela Owner')
    check('org B is empty', B.evaluate("COLLS.filter(c=>c!=='config').reduce((n,c)=>n+all(c).length,0)") == 0)
    check('org B own name', B.evaluate('cfg().company') == 'Beta Solar')
    B.click('button[data-act=demo-load]'); idle(B, 5000); sync(O)
    check('same ids stay separate', count('leads') == 11 and O.evaluate("all('leads').length") == 6 and B.evaluate("all('leads').length") == 5)
    go(B, 'team'); idle(B, 1000); check('org B team has no A people', 'Asha' not in text(B))
    # suspend, sign out, session persistence
    sync(P); P.click('tr:has-text("Beta Solar") button[data-act=cl-orgstatus]'); P.click('tr:has-text("Beta Solar") button[data-act=cl-orgstatus]'); idle(P, 1200)
    sync(B); check('suspended org locked', 'suspended' in text(B), text(B)[:200])
    P.screenshot(path=str(SHOTS / 'e-platform.png'))
    O.reload(); idle(O, 2500); check('session survives reload', O.evaluate("all('leads').length") == 6)
    check('cloud data not copied to device storage', O.evaluate("!Object.values(localStorage).some(v=>v.includes('Ravi Patil'))"))
    go(O, 'design'); O.evaluate("ED.d=newDesign(all('leads')[0].id)"); O.evaluate("render()")
    go(O, 'company'); O.click('button[data-act=cl-out]'); idle(O, 2500); check('sign out clears', O.locator('.authbox').count() == 1 and O.evaluate("all('leads').length") == 0)
    check('drafts do not carry to next user', O.evaluate("ED.d===null"))
    O.screenshot(path=str(SHOTS / 'e-login.png'))
    browser.close()
srv.terminate()
print(f'passed {passed}, failed {len(failed)}'); [print(' FAIL', f[:400]) for f in failed]; print('page errors:', errors[:15])
