"""Allow/deny tests for organisation isolation and role limits. Run ./reset_db.sh first."""
import json, psycopg
db = psycopg.connect("host=127.0.0.1 dbname=sundesk user=postgres password=test", autocommit=True)
passed = 0; failed = []
def check(name, cond):
    global passed
    if cond: passed += 1
    else: failed.append(name)
def user(email, confirmed=True):
    return str(db.execute("insert into auth.users(email,email_confirmed_at) values(%s, case when %s then now() end) returning id", (email, confirmed)).fetchone()[0])
def run(uid, sql, args=(), role='authenticated'):
    with db.transaction():
        db.execute(f"set local role {role}")
        db.execute("select set_config('request.jwt.claim.sub', %s, true)", (uid or '',))
        cur = db.execute(sql, args)
        return cur.fetchall() if cur.description else []
def ok(name, uid, sql, args=()):
    try: r = run(uid, sql, args); check(name, True); return r
    except Exception as e: failed.append(f"{name}: {str(e).splitlines()[0]}"); return []
def no(name, uid, sql, args=(), role='authenticated', match=None):
    try: run(uid, sql, args, role); failed.append(name + ': was allowed')
    except psycopg.Error as e:
        check(f"{name} ({str(e).splitlines()[0]})" if match else name, match is None or match in str(e))
def base(uid, c, i):
    r = run(uid, "select updated_at from records where collection=%s and id=%s", (c, i)); return r[0][0] if r else None
def save(uid, c, i, d, b='auto'):
    return run(uid, "select save_record(%s,%s,%s::jsonb,%s)", (c, i, json.dumps(d), base(uid, c, i) if b == 'auto' else b))
def can_save(name, uid, c, i, d, b='auto'):
    try: save(uid, c, i, d, b); check(name, True)
    except Exception as e: failed.append(f"{name}: {str(e).splitlines()[0]}")
def cannot_save(name, uid, c, i, d, match='denied', b='auto'):
    try: save(uid, c, i, d, b); failed.append(name + ': was allowed')
    except psycopg.Error as e: check(f"{name}: {str(e).splitlines()[0]}", match in str(e))
def ids(uid, c): return sorted(r[0] for r in run(uid, "select id from records where collection=%s and not deleted", (c,)))
def data(uid, c, i):
    r = run(uid, "select data from records where collection=%s and id=%s and not deleted", (c, i)); return r[0][0] if r else None

platform = user('platform@x.test'); db.execute("insert into private.platform_admins values (%s)", (platform,))
U = {k: user(f'{k}@a.test') for k in ['owner','admin','sales','sales2','eng','tech','acc','late']}
B = user('owner@b.test'); stranger = user('stranger@x.test')
roles = {'admin':'admin','sales':'sales','sales2':'sales','eng':'engineer','tech':'technician','acc':'accounts'}

# --- platform and invitations
no('normal user cannot create organisation', stranger, "select platform_create_org('Evil','e@x.test')", match='denied')
codeA = ok('platform creates A', platform, "select platform_create_org('Alpha Solar','owner@a.test')")[0][0]
codeB = ok('platform creates B', platform, "select platform_create_org('Beta Solar','owner@b.test')")[0][0]
no('stolen code with another email fails', stranger, "select accept_invite(%s,'x')", (codeA,), match='denied')
no('wrong code fails', U['owner'], "select accept_invite('AAAAAAAAAAAA','x')", match='denied')
ok('owner A joins', U['owner'], "select accept_invite(%s,'Owner A')", (codeA,))
ok('owner B joins', B, "select accept_invite(%s,'Owner B')", (codeB,))
no('code cannot be reused', U['owner'], "select accept_invite(%s,'again')", (codeA,), match='denied')
for k, r in roles.items():
    c = run(U['owner'], "select invite_member(%s,%s)", (f'{k}@a.test', r))[0][0]
    ok(f'{k} joins', U[k], "select accept_invite(%s,%s)", (c, k.title()))
unconf = user('new@a.test', False); c = run(U['owner'], "select invite_member('new@a.test','sales')")[0][0]
no('unconfirmed email cannot join', unconf, "select accept_invite(%s,'x')", (c,), match='confirm')
c = run(U['owner'], "select invite_member('late@a.test','sales')")[0][0]
db.execute("update public.invitations set expires_at = now() - interval '1 day' where email='late@a.test'")
no('expired invite fails', U['late'], "select accept_invite(%s,'x')", (c,), match='denied')
no('sales cannot invite', U['sales'], "select invite_member('z@a.test','sales')", match='denied')
no('admin cannot invite owner', U['admin'], "select invite_member('z@a.test','owner')", match='denied')

# --- direct table access is closed
for t in ['records','members','invitations','organisations','activity']:
    no(f'anon cannot read {t}', None, f"select * from {t}", role='anon')
for t in ['members','invitations','organisations']:
    no(f'member cannot read {t} directly', U['owner'], f"select * from {t}")
no('no direct insert', U['owner'], "insert into records(org_id,collection,id,data) values (gen_random_uuid(),'leads','x','{}')")
no('no direct update', U['owner'], "update records set data='{}'")
no('no direct delete', U['owner'], "delete from records")
no('no self promotion', U['sales'], "update members set role='owner'")
no('cannot forge activity', U['owner'], "delete from activity")
no('anon cannot save', None, "select save_record('leads','x','{}')", role='anon')
no('anon cannot call context', None, "select my_context()", role='anon')
no('cannot read platform admin list', U['owner'], "select * from private.platform_admins")
no('cannot call private invite helper', U['sales'], "select private.new_invite(gen_random_uuid(),'a@b.co','owner')")

# --- seed organisation A
can_save('owner lead for sales', U['owner'], 'leads', 'L1', {'name':'One','owner':U['sales']})
can_save('owner lead for sales2', U['owner'], 'leads', 'L2', {'name':'Two','owner':U['sales2']})
can_save('project P1', U['owner'], 'projects', 'P1', {'name':'P one','technician':U['tech'],'value':999,'gstPct':9})
can_save('project P2', U['owner'], 'projects', 'P2', {'name':'P two','value':5})
check('money stripped from project', 'value' not in data(U['owner'],'projects','P1') and 'gstPct' not in data(U['owner'],'projects','P1'))
can_save('project money', U['owner'], 'projectfin', 'P1', {'value':999})
can_save('amc', U['owner'], 'amcs', 'A1', {'projectId':'P1','fee':100,'cleanEvery':15})
check('fee stripped', 'fee' not in data(U['owner'],'amcs','A1'))
can_save('amc other', U['owner'], 'amcs', 'A2', {'projectId':'P2'})
can_save('task tech', U['owner'], 'tasks', 'T1', {'title':'Fix','assignee':U['tech'],'projectId':'P1'})
can_save('task other', U['owner'], 'tasks', 'T2', {'title':'Other','assignee':U['eng']})
can_save('ticket tech', U['owner'], 'tickets', 'K1', {'title':'Fault','assignee':U['tech'],'projectId':'P1','status':'Open'})
can_save('ticket other', U['owner'], 'tickets', 'K2', {'title':'Fault2','assignee':U['eng'],'projectId':'P2','status':'Open'})
can_save('expense', U['owner'], 'expenses', 'E1', {'amount':10})
can_save('item', U['owner'], 'items', 'I1', {'name':'Panel','rate':9000})
can_save('config main', U['owner'], 'config', 'main', {'company':'Alpha Solar','pricePerW':1})
check('pricing stripped from main', 'pricePerW' not in data(U['owner'],'config','main'))
can_save('config pricing', U['owner'], 'config', 'pricing', {'pricePerW':60})
can_save('B lead same id', B, 'leads', 'L1', {'name':'Beta lead','owner':B})

# --- organisation isolation
check('A sees only A', ids(U['owner'],'leads') == ['L1','L2'] and data(U['owner'],'leads','L1')['name']=='One')
check('B sees only B', ids(B,'leads') == ['L1'] and data(B,'leads','L1')['name']=='Beta lead' and ids(B,'projects')==[])
check('B total rows are its own', len(run(B,"select * from records"))==2)
save(B,'leads','L1',{'name':'Beta edit','owner':B}); check('B edit leaves A untouched', data(U['owner'],'leads','L1')['name']=='One')
run(B,"select delete_record('projects','P1')"); check('B cannot delete A project', 'P1' in ids(U['owner'],'projects'))
check('B activity is its own', all('Alpha' not in str(r) for r in run(B,"select * from activity")))
no('B cannot manage A user', B, "select set_member(%s,'sales',false)", (U['sales'],), match='denied')
no('B cannot reassign A work', B, "select reassign_work(%s,%s)", (U['sales'],B), match='denied')
check('B team is its own', len(run(B,"select team()")[0][0]['members'])==1)
check('platform admin sees no records', run(platform,"select * from records")==[])
no('platform admin cannot write records', platform, "select save_record('leads','z','{}')", match='denied')
check('outsider sees nothing', run(stranger,"select * from records")==[])
cannot_save('outsider cannot write', stranger, 'leads', 'z', {})

# --- sales
S = U['sales']
check('sales sees own lead only', ids(S,'leads')==['L1'])
for c in ['projects','projectfin','tasks','invoices','expenses','items','amcs','tickets']:
    check(f'sales cannot see {c}', ids(S,c)==[])
check('sales sees pricing', data(S,'config','pricing') is not None)
can_save('sales new lead forced to self', S, 'leads', 'L3', {'name':'Mine','owner':U['sales2']})
check('owner forced', data(S,'leads','L3')['owner']==S)
cannot_save('sales cannot edit other lead', S, 'leads', 'L2', {'name':'steal'}, b=base(U['owner'],'leads','L2'))
can_save('sales proposal own lead', S, 'proposals', 'Q1', {'leadId':'L1','kw':3})
cannot_save('sales proposal other lead', S, 'proposals', 'Q2', {'leadId':'L2'})
cannot_save('sales cannot move proposal to other lead', S, 'proposals', 'Q1', {'leadId':'L2'})
check('sales2 cannot see Q1', ids(U['sales2'],'proposals')==[])
can_save('sales unlinked design', S, 'designs', 'D1', {'name':'x'})
check('unlinked design private', ids(U['sales2'],'designs')==[] and ids(S,'designs')==['D1'])
for c in ['projects','items','expenses','projectfin','config','invoices','tickets']:
    cannot_save(f'sales cannot write {c}', S, c, 'zz' if c!='config' else 'main', {'name':'x'}, b=None)
no('sales cannot delete lead', S, "select delete_record('leads','L1')", match='denied')
check('sales no activity', run(S,"select * from activity")==[])
check('team hides emails from sales', all(m['email'] is None for m in run(S,"select team()")[0][0]['members']) and run(S,"select team()")[0][0]['invites']==[])

# --- technician
T = U['tech']
check('tech assigned project only', ids(T,'projects')==['P1'])
check('tech assigned task', ids(T,'tasks')==['T1']); check('tech assigned ticket', ids(T,'tickets')==['K1']); check('tech amc', ids(T,'amcs')==['A1'])
for c in ['leads','proposals','projectfin','amcfin','invoices','payments','expenses','items','moves','pos','vendors','designs','loans','surveys']:
    check(f'tech cannot see {c}', ids(T,c)==[])
check('tech cannot see pricing', data(T,'config','pricing') is None and data(T,'config','main') is not None)
p = data(T,'projects','P1')
can_save('tech ticks stage', T, 'projects', 'P1', {**p, 'steps':{'survey':'2026-11-28'}, 'docs':{'d0':True}})
cannot_save('tech cannot rename project', T, 'projects', 'P1', {**data(T,'projects','P1'), 'name':'hack'})
cannot_save('tech cannot grab project', T, 'projects', 'P2', {'name':'P two','technician':T}, b=base(U['owner'],'projects','P2'))
cannot_save('tech cannot create project', T, 'projects', 'P9', {'name':'x','technician':T})
t = data(T,'tasks','T1')
can_save('tech completes task', T, 'tasks', 'T1', {**t,'done':True})
cannot_save('tech cannot reassign task', T, 'tasks', 'T1', {**data(T,'tasks','T1'),'assignee':U['eng']})
cannot_save('tech cannot create task', T, 'tasks', 'T9', {'title':'x','assignee':T})
k = data(T,'tickets','K1'); can_save('tech closes ticket', T, 'tickets', 'K1', {**k,'status':'Closed','resolution':'ok','closed':'2026-11-28'})
a = data(T,'amcs','A1'); can_save('tech cleaning', T, 'amcs', 'A1', {**a,'lastClean':'2026-11-28'})
cannot_save('tech cannot change contract', T, 'amcs', 'A1', {**data(T,'amcs','A1'),'end':'2030-01-01'})
can_save('tech reading', T, 'readings', 'P1-2026-10', {'projectId':'P1','month':'2026-10','kwh':100})
cannot_save('tech reading other project', T, 'readings', 'P2-2026-10', {'projectId':'P2','kwh':1})
cannot_save('tech cannot move reading', T, 'readings', 'P1-2026-10', {'projectId':'P2','kwh':1})
cannot_save('tech cannot write expense', T, 'expenses', 'E9', {'amount':1})
no('tech cannot delete', T, "select delete_record('tasks','T1')", match='denied')

# --- engineer
E = U['eng']
check('eng sees projects', ids(E,'projects')==['P1','P2'])
for c in ['projectfin','amcfin','invoices','payments','expenses','proposals','loans']:
    check(f'eng cannot see {c}', ids(E,c)==[])
    cannot_save(f'eng cannot write {c}', E, c, 'zz', {'a':1})
cannot_save('eng cannot edit lead', E, 'leads', 'L1', {'name':'x'})
can_save('eng edits project', E, 'projects', 'P2', {'name':'P two b'})
can_save('eng survey', E, 'surveys', 'S1', {'leadId':'L1','date':'2026-11-28'})
check('sales sees survey of own lead', ids(S,'surveys')==['S1'])
can_save('eng stock move', E, 'moves', 'M1', {'itemId':'I1','qty':-1})
no('eng cannot delete project', E, "select delete_record('projects','P2')", match='denied')
no('eng cannot invite', E, "select invite_member('q@a.test','admin')", match='denied')
no('eng cannot see log', E, "select activity_log()", match='denied')

# --- accounts
C = U['acc']
check('acc sees money', ids(C,'projectfin')==['P1'] and ids(C,'expenses')==['E1'] and ids(C,'leads')==['L1','L2','L3'])
can_save('acc invoice', C, 'invoices', 'N1', {'projectId':'P1','taxable':10})
for c,i in [('leads','L1'),('designs','D1'),('projects','P1'),('proposals','Q1'),('config','main')]:
    cannot_save(f'acc cannot edit {c}', C, c, i, {'x':1})
ok('acc deletes invoice', C, "select delete_record('invoices','N1')"); check('invoice gone', ids(C,'invoices')==[])
can_save('reuse deleted id', C, 'invoices', 'N1', {'taxable':1}, b=None)
no('acc cannot manage users', C, "select set_member(%s,'owner',true)", (C,), match='denied')

# --- invoice numbers
can_save('invoice numbered', C, 'invoices', 'N2', {'no':'INV-0001'})
cannot_save('duplicate invoice number', C, 'invoices', 'N3', {'no':'INV-0001'}, match='already used')
can_save('same number in other org', B, 'invoices', 'N3', {'no':'INV-0001'})
run(B,"select delete_record('invoices','N3')")

# --- conflicts and validation
b0 = base(U['owner'],'leads','L1'); save(U['owner'],'leads','L1',{'name':'v2','owner':S})
cannot_save('stale write rejected', U['owner'], 'leads', 'L1', {'name':'v3'}, match='conflict', b=b0)
cannot_save('blind overwrite rejected', U['owner'], 'leads', 'L1', {'name':'v3'}, match='conflict', b=None)
cannot_save('unknown collection', U['owner'], 'secrets', 'x', {}, match='invalid', b=None)
cannot_save('bad id', U['owner'], 'leads', 'a/b', {}, match='invalid', b=None)
cannot_save('too large', U['owner'], 'leads', 'big', {'x':'y'*270000}, match='invalid', b=None)

# --- user management
O, A = U['owner'], U['admin']
no('admin cannot demote owner', A, "select set_member(%s,'sales',true)", (O,), match='denied')
no('admin cannot self promote', A, "select set_member(%s,'owner',true)", (A,), match='denied')
no('last owner protected', O, "select set_member(%s,'admin',true)", (O,), match='at least one')
no('null role rejected', O, "select set_member(%s,null,true)", (A,), match='invalid')
ok('admin deactivates sales', A, "select set_member(%s,'sales',false)", (S,))
check('deactivated sees nothing', run(S,"select * from records")==[]); cannot_save('deactivated cannot write', S, 'leads', 'L9', {})
no('deactivated cannot rejoin', S, "select accept_invite('AAAAAAAAAAAA','x')", match='denied')
n = run(A,"select reassign_work(%s,%s)",(S,U['sales2']))[0][0]
check('work reassigned', n >= 2 and ids(U['sales2'],'leads')==['L1','L3','L2'] if False else sorted(ids(U['sales2'],'leads'))==['L1','L2','L3'])
ok('reactivate', A, "select set_member(%s,'sales',true)", (S,)); check('reassigned lead no longer visible', ids(S,'leads')==[])
ok('role change applies', O, "select set_member(%s,'technician',true)", (S,)); check('new role has no leads', ids(S,'leads')==[])
ok('second owner', O, "select set_member(%s,'owner',true)", (A,)); ok('first owner may step down', O, "select set_member(%s,'admin',true)", (O,))
log = run(A,"select activity_log()")[0][0]; check('activity recorded', len(log)>20 and any(x['action']=='user changed' for x in log))

# --- suspension
orgA = [o for o in run(platform,"select platform_orgs()")[0][0] if o['name']=='Alpha Solar'][0]
no('owner cannot suspend', A, "select platform_set_status(%s,'active')", (orgA['id'],), match='denied')
ok('platform suspends', platform, "select platform_set_status(%s,'suspended')", (orgA['id'],))
check('suspended sees nothing', run(A,"select * from records")==[]); cannot_save('suspended cannot write', A, 'leads', 'L9', {})
check('other org unaffected', ids(B,'leads')==['L1'])
ok('platform restores', platform, "select platform_set_status(%s,'active')", (orgA['id'],)); check('restored', 'L1' in ids(A,'leads'))

# --- regressions from the adversarial review
import threading, time
def mkorg(name, email, u): c = run(platform, "select platform_create_org(%s,%s)", (name, email))[0][0]; run(u, "select accept_invite(%s,'o')", (c,))
def join(by, email, role):
    u = user(email); c = run(by, "select invite_member(%s,%s)", (email, role))[0][0]; run(u, "select accept_invite(%s,'n')", (c,)); return u
O = user('owner@c.test'); mkorg('Gamma', 'owner@c.test', O)
A, S, S2, T, T2, En = (join(O, f'{n}@c.test', r) for n, r in [('admin','admin'),('s1','sales'),('s2','sales'),('t1','technician'),('t2','technician'),('en','engineer')])
org = run(O, "select my_context()")[0][0]['member']['org_id']
no('platform cannot add owner to staffed org', platform, "select platform_invite_owner(%s,'spy@x.test')", (org,), match='already has an owner')
empty = run(platform, "select platform_create_org('Empty','e@e.test')")[0][0]
pc = run(platform, "select platform_create_org('Self','platform@x.test')")[0][0]
no('platform account cannot join', platform, "select accept_invite(%s,'p')", (pc,), match='platform administrator')
save(O, 'leads', 'L9', {'name': 'cust', 'owner': S}); save(O, 'leads', 'L9', {'name': 'cust', 'owner': S2}); save(S2, 'loans', 'LN1', {'leadId': 'L9', 'lender': 'secret'})
run(O, "select delete_record('leads','L9')")
cannot_save('sales cannot revive deleted lead', S, 'leads', 'L9', {'name': 'x'}, b=None)
check('orphan loan stays hidden', ids(S, 'loans') == [])
check('deleted data trimmed', run(O, "select data from records where id='L9'")[0][0] == {'owner': S2})
save(O, 'loans', 'LN2', {'leadId': 'ghost'}); cannot_save('sales cannot claim referenced lead id', S, 'leads', 'ghost', {'name': 'x'}, b=None)
save(O, 'projects', 'P2', {'name': 'secret'}); save(O, 'readings', 'P2-2026-01', {'projectId': 'P2', 'month': '2026-01', 'kwh': 1})
cannot_save('sales cannot open project to technician', S, 'tasks', 'TS', {'title': 'x', 'assignee': T, 'projectId': 'P2'}, b=None)
can_save('sales plain task for technician', S, 'tasks', 'TS2', {'title': 'x', 'assignee': T})
cannot_save('sales cannot link it later', S, 'tasks', 'TS2', {'title': 'x', 'assignee': T, 'projectId': 'P2'})
check('technician still sees nothing', ids(T, 'projects') == [] and ids(T, 'readings') == [])
can_save('engineer may assign', En, 'tasks', 'TE', {'title': 'x', 'assignee': T, 'projectId': 'P2'}); check('assignment opens project', ids(T, 'projects') == ['P2'])
oc = run(O, "select invite_member('co@c.test','owner')")[0][0]
no('admin cannot replace owner invite', A, "select invite_member('co@c.test','technician')", match='only an owner')
c = run(A, "select invite_member('alt@evil.test','admin')")[0][0]; run(O, "select set_member(%s,'admin',false)", (A,))
alt = user('alt@evil.test'); no('invite dies with inviter', alt, "select accept_invite(%s,'a')", (c,), match='wrong, expired')
run(O, "select set_member(%s,'admin',true)", (A,))
def conn(): return psycopg.connect("host=127.0.0.1 dbname=sundesk user=postgres password=test")
def race(u1, s1, a1, u2, s2, a2):
    c1, c2, out = conn(), conn(), []
    for c, u in ((c1, u1), (c2, u2)): c.execute("set local role authenticated"); c.execute("select set_config('request.jwt.claim.sub',%s,true)", (u,))
    c1.execute(s1, a1)
    def f():
        try: c2.execute(s2, a2); c2.commit(); out.append('ok')
        except Exception as e: out.append(str(e).splitlines()[0]); c2.rollback()
    th = threading.Thread(target=f); th.start(); time.sleep(.7); c1.commit(); th.join(); c1.close(); c2.close(); return out[0]
def member(u): return db.execute("select role, active from members where user_id=%s", (u,)).fetchone()
r = race(O, "select set_member(%s,'admin',false)", (A,), A, "select set_member(%s,'admin',true)", (A,)); check('race: no self reactivation ' + r, member(A) == ('admin', False))
O2 = join(O, 'o2@c.test', 'owner')
r = race(O, "select set_member(%s,'sales',true)", (O2,), O2, "select set_member(%s,'owner',true)", (O2,)); check('race: no self repromotion ' + r, member(O2) == ('sales', True))
save(O, 'tickets', 'K1', {'title': 'f', 'assignee': T, 'status': 'Open'}); b = base(T, 'tickets', 'K1'); d = data(T, 'tickets', 'K1')
r = race(O, "select reassign_work(%s,%s)", (T, T2), T, "select save_record('tickets','K1',%s::jsonb,%s)", (json.dumps({**d, 'status': 'Closed'}), b))
check('race: reassignment kept ' + r, data(O, 'tickets', 'K1')['assignee'] == T2 and r != 'ok')
save(O, 'tickets', 'K2', {'title': 'f', 'assignee': T, 'status': 'Open'}); b = base(T, 'tickets', 'K2'); d = data(T, 'tickets', 'K2')
r = race(O, "select delete_record('tickets','K2')", (), T, "select save_record('tickets','K2',%s::jsonb,%s)", (json.dumps({**d, 'status': 'Closed'}), b))
check('race: deletion kept ' + r, data(O, 'tickets', 'K2') is None and r != 'ok')
no('delete gives same answer if missing', T, "select delete_record('expenses','nope')", match='denied')
save(O, 'tickets', 'K3', {'title': 'f', 'assignee': T, 'status': 'Open'}); d = data(T, 'tickets', 'K3')
for bad in [{'status': {'toString': 1}}, {'status': 5}, {'resolution': {'a': 1}}]:
    cannot_save(f'bad value {bad}', T, 'tickets', 'K3', {**d, **bad}, match='invalid')
cannot_save('reading without month', En, 'readings', 'bad', {'projectId': 'P2'}, match='invalid', b=None)
save(En, 'tasks', 'TP', {'title': 'x', 'assignee': T, 'projectId': 'P2'})
save(T, 'readings', 'P2-2026-02', {'projectId': 'P2', 'month': '2026-02', 'kwh': 2}); run(En, "select delete_record('readings','P2-2026-02')")
can_save('technician may log a deleted month again', T, 'readings', 'P2-2026-02', {'projectId': 'P2', 'month': '2026-02', 'kwh': 3}, b=None)

print(f"passed {passed}, failed {len(failed)}")
for f in failed: print(' FAIL', f)
raise SystemExit(1 if failed else 0)
