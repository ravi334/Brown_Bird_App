-- SunDesk cloud: multi-organisation database for Supabase.
-- Run once, in the SQL editor of a NEW Supabase project.
-- Rule of thumb: the apps can only READ tables (filtered by row security). Every WRITE goes through a function below.
begin;

create schema if not exists private;

create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 2 and 120),
  status text not null default 'active' check (status in ('active','suspended')),
  created_at timestamptz not null default now()
);
-- One organisation per user account.
create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  org_id uuid not null references public.organisations(id) on delete cascade,
  role text not null check (role in ('owner','admin','sales','engineer','technician','accounts')),
  full_name text not null default '',
  email text not null default '',
  active boolean not null default true,
  joined_at timestamptz not null default now()
);
create index on public.members(org_id);
create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  email text not null,
  role text not null check (role in ('owner','admin','sales','engineer','technician','accounts')),
  code text not null unique,
  created_by uuid,
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz
);
create table public.records (
  org_id uuid not null references public.organisations(id) on delete cascade,
  collection text not null,
  id text not null,
  data jsonb not null,
  deleted boolean not null default false,
  created_by uuid,
  updated_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  primary key (org_id, collection, id)
);
create index on public.records(org_id, updated_at);
create index on public.records(org_id, collection, (data->>'projectId'));
create table public.activity (
  n bigint generated always as identity primary key,
  org_id uuid not null references public.organisations(id) on delete cascade,
  actor uuid,
  action text not null,
  collection text,
  record_id text,
  detail text,
  at timestamptz not null default clock_timestamp()
);
create index on public.activity(org_id, n desc);
create table private.platform_admins (user_id uuid primary key references auth.users(id) on delete cascade);

-- ---------- who is asking ----------
create function private.my_org() returns uuid language sql stable security definer set search_path = public, pg_temp as
$$ select m.org_id from members m join organisations o on o.id = m.org_id
   where m.user_id = auth.uid() and m.active and o.status = 'active' $$;
create function private.my_role() returns text language sql stable security definer set search_path = public, pg_temp as
$$ select m.role from members m join organisations o on o.id = m.org_id
   where m.user_id = auth.uid() and m.active and o.status = 'active' $$;
create function private.is_platform() returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select exists (select 1 from private.platform_admins where user_id = auth.uid()) $$;
create function private.is_manager() returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select coalesce(private.my_role() in ('owner','admin'), false) $$;

-- ---------- role matrix ----------
-- w = all records, own = only their own or assigned, lim = assigned records and only some fields, r = read all
create function private.level(p_role text, p_coll text) returns text language sql immutable as $$
  select case
    when p_role in ('owner','admin') then 'w'
    when p_role = 'sales' then case
      when p_coll in ('leads','surveys','designs','proposals','loans','tasks') then 'own'
      when p_coll = 'config' then 'r' end
    when p_role = 'engineer' then case
      when p_coll in ('surveys','designs','projects','tasks','vendors','items','pos','moves','amcs','tickets','readings') then 'w'
      when p_coll in ('leads','config') then 'r' end
    when p_role = 'technician' then case
      when p_coll in ('projects','tasks','tickets','amcs') then 'lim'
      when p_coll = 'readings' then 'own'
      when p_coll = 'config' then 'r' end
    when p_role = 'accounts' then case
      when p_coll in ('vendors','items','pos','moves','invoices','payments','expenses','projectfin','amcfin') then 'w'
      when p_coll = 'tasks' then 'own'
      when p_coll in ('leads','proposals','loans','projects','amcs','config') then 'r' end
  end $$;

create function private.assigned_project(p_org uuid, p_project text) returns boolean language sql stable security definer set search_path = public, pg_temp as
$$ select coalesce(p_project, '') <> '' and exists (
     select 1 from records r where r.org_id = p_org and not r.deleted and (
       (r.collection = 'projects' and r.id = p_project and auth.uid()::text in (r.data->>'technician', r.data->>'manager'))
       or (r.collection in ('tasks','tickets') and r.data->>'projectId' = p_project and r.data->>'assignee' = auth.uid()::text))) $$;

-- Does this particular record belong to the signed-in user?
create function private.is_mine(p_org uuid, p_coll text, p_id text, p_data jsonb, p_creator uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare me text := auth.uid()::text;
begin
  if p_coll = 'leads' then return coalesce(p_data->>'owner' = me, false); end if;
  if p_coll in ('surveys','designs','proposals','loans') then
    if coalesce(p_data->>'leadId','') = '' then return coalesce(p_creator = auth.uid(), false); end if;
    return exists (select 1 from records r where r.org_id = p_org and r.collection = 'leads' and r.id = p_data->>'leadId' and not r.deleted and r.data->>'owner' = me);
  end if;
  if p_coll = 'tasks' then
    if private.my_role() = 'technician' then return coalesce(p_data->>'assignee' = me, false); end if;
    return coalesce(p_data->>'assignee' = me, false) or coalesce(p_creator = auth.uid(), false);
  end if;
  if p_coll = 'tickets' then return coalesce(p_data->>'assignee' = me, false); end if;
  if p_coll = 'projects' then return private.assigned_project(p_org, p_id); end if;
  if p_coll in ('amcs','readings') then return private.assigned_project(p_org, p_data->>'projectId'); end if;
  return false;
end $$;

create function private.can_read(p_org uuid, p_coll text, p_id text, p_data jsonb, p_creator uuid) returns boolean
language plpgsql stable security definer set search_path = public, pg_temp as $$
declare r text := private.my_role(); l text;
begin
  if r is null or p_org is distinct from private.my_org() then return false; end if;
  if p_coll = 'config' and p_id = 'pricing' and r = 'technician' then return false; end if;
  l := private.level(r, p_coll);
  if l is null then return false; end if;
  if l in ('w','r') then return true; end if;
  return private.is_mine(p_org, p_coll, p_id, p_data, p_creator);
end $$;

-- ---------- row security ----------
alter table public.organisations enable row level security;
alter table public.members enable row level security;
alter table public.invitations enable row level security;
alter table public.records enable row level security;
alter table public.activity enable row level security;

create policy records_read on public.records for select to authenticated
  using (org_id = (select private.my_org()) and private.can_read(org_id, collection, id, data, created_by));
create policy activity_read on public.activity for select to authenticated
  using (org_id = (select private.my_org()) and (select private.is_manager()));
-- organisations, members and invitations have no policy: they are reachable only through the functions below.

-- ---------- writing records ----------
create function private.changed_keys(a jsonb, b jsonb) returns text[] language sql immutable as $$
  select coalesce(array_agg(k order by k), '{}') from (
    select jsonb_object_keys(coalesce(a,'{}')) k union select jsonb_object_keys(coalesce(b,'{}'))) s
  where (case when coalesce(a->k,'null') in ('null','""','false','{}') then 'null'::jsonb else a->k end)
        is distinct from (case when coalesce(b->k,'null') in ('null','""','false','{}') then 'null'::jsonb else b->k end) $$;

create function private.check_collection(p_coll text, p_id text) returns void language plpgsql immutable as $$
begin
  if p_coll is null or p_coll not in ('leads','surveys','designs','proposals','loans','projects','projectfin','tasks','vendors','items','pos','moves','invoices','payments','expenses','amcs','amcfin','tickets','readings','config')
    then raise exception 'invalid: unknown collection'; end if;
  if p_id is null or p_id !~ '^[A-Za-z0-9_.~:@+-]{1,150}$' then raise exception 'invalid: bad record id'; end if;
end $$;

-- rejects values that could break other people's screens
create function private.check_shape(p_coll text, d jsonb) returns void language plpgsql immutable as $$
declare k text;
begin
  if d::text ~ '"(toString|valueOf|toLocaleString|__proto__)"[[:space:]]*:' then raise exception 'invalid: reserved field name'; end if;
  foreach k in array array['name','title','due','date','month','followUp','status','closed','opened','lastClean','start','end','resolution','target','phone','city','assignee','owner','leadId','projectId','technician','manager'] loop
    if jsonb_typeof(d->k) not in ('string','null') then raise exception 'invalid: % must be text', k; end if;
  end loop;
  if p_coll = 'tasks' and jsonb_typeof(d->'notes') not in ('string','null') then raise exception 'invalid: notes must be text'; end if;
  if jsonb_typeof(d->'done') not in ('boolean','null') then raise exception 'invalid: done must be true or false'; end if;
  if jsonb_typeof(d->'steps') not in ('object','null') or jsonb_typeof(d->'docs') not in ('object','null') then raise exception 'invalid: checklist has the wrong shape'; end if;
  if p_coll = 'readings' and (coalesce(d->>'month','') !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' or coalesce(d->>'projectId','') = '') then raise exception 'invalid: a reading needs a project and a month'; end if;
end $$;

create function public.save_record(p_collection text, p_id text, p_data jsonb, p_base timestamptz default null)
returns timestamptz language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_org uuid := private.my_org(); v_role text := private.my_role(); l text; old records%rowtype; exists_ boolean;
  d jsonb := p_data; now_ timestamptz := clock_timestamp(); keys text[]; allowed text[];
begin
  if v_org is null then raise exception 'denied: no active organisation'; end if;
  perform private.check_collection(p_collection, p_id);
  if d is null or jsonb_typeof(d) <> 'object' or length(d::text) > 262144 then raise exception 'invalid: record is not an object or is too large'; end if;
  -- money fields live in their own collections, so they can never ride along on records that more roles can read
  if p_collection = 'projects' then d := d - 'value' - 'gstPct'; end if;
  if p_collection = 'amcs' then d := d - 'fee'; end if;
  if p_collection = 'config' then
    if v_role not in ('owner','admin') then raise exception 'denied: only owner or admin can change settings'; end if;
    if p_id = 'main' then d := d - 'pricePerW' - 'gstPct' - 'om' - 'terms'; end if;
  end if;
  l := private.level(v_role, p_collection);
  if l is null or l = 'r' then raise exception 'denied: your role cannot change %', p_collection; end if;

  -- serialises concurrent writers of the same record, including two first-time creations
  perform pg_advisory_xact_lock(hashtextextended(v_org::text || '/' || p_collection || '/' || p_id, 0));
  -- "for update" makes a save wait for, and then see, a reassignment or deletion that is in progress
  select * into old from records where org_id = v_org and collection = p_collection and id = p_id for update;
  exists_ := found and not old.deleted;
  if exists_ and p_base is distinct from old.updated_at then raise exception 'conflict: this record was changed by someone else'; end if;
  if found and old.deleted then
    if p_base is not null then raise exception 'conflict: this record was deleted by someone else'; end if;
    -- restricted roles must not revive deleted records (a technician may log a deleted month again)
    if l in ('own','lim') and not (p_collection = 'readings' and private.is_mine(v_org, p_collection, p_id, old.data, old.created_by))
      then raise exception 'denied: this record was deleted'; end if;
  elsif not found and l = 'own' and p_collection = 'leads'
     and exists (select 1 from records where org_id = v_org and data->>'leadId' = p_id) then
    raise exception 'denied: that lead id is already referenced';
  end if;

  if l = 'own' then
    if exists_ and not private.is_mine(v_org, p_collection, p_id, old.data, old.created_by) then raise exception 'denied: not your record'; end if;
    if p_collection = 'leads' then d := d || jsonb_build_object('owner', auth.uid()::text); end if;
    if not private.is_mine(v_org, p_collection, p_id, d, case when exists_ then old.created_by else auth.uid() end)
      then raise exception 'denied: you can only save your own records'; end if;
  elsif l = 'lim' then
    if not exists_ then raise exception 'denied: your role cannot create %', p_collection; end if;
    if not private.is_mine(v_org, p_collection, p_id, old.data, old.created_by) then raise exception 'denied: not assigned to you'; end if;
    allowed := case p_collection when 'projects' then array['steps','docs'] when 'tasks' then array['done','notes']
                    when 'tickets' then array['status','resolution','closed'] when 'amcs' then array['lastClean'] end;
    keys := private.changed_keys(old.data, d);
    if not keys <@ allowed then raise exception 'denied: your role can only change %', array_to_string(allowed, ', '); end if;
    d := old.data;
    for i in 1 .. coalesce(array_length(keys,1),0) loop d := jsonb_set(d, array[keys[i]], coalesce(p_data->keys[i], 'null'::jsonb)); end loop;
  end if;

  if p_collection = 'invoices' and coalesce(d->>'no','') <> '' then
    perform pg_advisory_xact_lock(hashtextextended(v_org::text || '/invoice-number', 0));
    if exists (select 1 from records where org_id = v_org and collection = 'invoices' and not deleted and id <> p_id and data->>'no' = d->>'no')
      then raise exception 'invalid: invoice number % is already used, please save again', d->>'no'; end if;
  end if;

  perform private.check_shape(p_collection, d);
  -- giving a technician project work opens that project to them, so only roles that run projects may do it
  if p_collection in ('tasks','tickets') and v_role not in ('owner','admin','engineer') and coalesce(d->>'projectId','') <> ''
     and (not exists_ or d->>'projectId' is distinct from old.data->>'projectId' or d->>'assignee' is distinct from old.data->>'assignee')
     and exists (select 1 from members where org_id = v_org and user_id::text = d->>'assignee' and role = 'technician')
    then raise exception 'denied: only an owner, admin or engineer can give a technician project work'; end if;

  insert into records as r (org_id, collection, id, data, deleted, created_by, updated_by, updated_at)
  values (v_org, p_collection, p_id, d, false, auth.uid(), auth.uid(), now_)
  on conflict (org_id, collection, id) do update
    set data = excluded.data, deleted = false, updated_by = excluded.updated_by, updated_at = excluded.updated_at,
        created_by = case when r.deleted then excluded.created_by else r.created_by end;
  insert into activity (org_id, actor, action, collection, record_id, detail)
  values (v_org, auth.uid(), case when exists_ then 'changed' else 'created' end, p_collection, p_id,
          case when exists_ then array_to_string(private.changed_keys(old.data, d), ', ') else coalesce(d->>'name', d->>'title', d->>'no', '') end);
  return now_;
end $$;

create function public.delete_record(p_collection text, p_id text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid := private.my_org(); v_role text := private.my_role(); old records%rowtype; ok boolean; seen boolean;
begin
  if v_org is null then raise exception 'denied: no active organisation'; end if;
  perform private.check_collection(p_collection, p_id);
  ok := coalesce(p_collection <> 'config' and (
        v_role in ('owner','admin')
     or (v_role = 'accounts' and p_collection in ('invoices','payments','expenses','pos'))
     or (v_role = 'engineer' and p_collection in ('surveys','designs','tasks','tickets','readings'))
     or (v_role = 'sales' and p_collection = 'designs')), false);
  if not ok then raise exception 'denied: your role cannot delete this'; end if; -- same answer whether or not it exists
  select * into old from records where org_id = v_org and collection = p_collection and id = p_id and not deleted for update;
  seen := found;
  if v_role = 'sales' and not (seen and private.is_mine(v_org, p_collection, p_id, old.data, old.created_by))
    then raise exception 'denied: your role cannot delete this'; end if;
  if not seen then return; end if;
  update records set deleted = true, updated_by = auth.uid(), updated_at = clock_timestamp(),
     data = (select coalesce(jsonb_object_agg(key, value), '{}') from jsonb_each(old.data) where key in ('owner','assignee','leadId','projectId','technician','manager','month'))
   where org_id = v_org and collection = p_collection and id = p_id;
  insert into activity (org_id, actor, action, collection, record_id, detail)
  values (v_org, auth.uid(), 'deleted', p_collection, p_id, coalesce(old.data->>'name', old.data->>'title', old.data->>'no', ''));
end $$;

-- ---------- accounts, invitations, members ----------
create function public.my_context() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare m members%rowtype; o organisations%rowtype;
begin
  if auth.uid() is null then raise exception 'denied: sign in first'; end if;
  select * into m from members where user_id = auth.uid();
  if found then select * into o from organisations where id = m.org_id; end if;
  return jsonb_build_object('user_id', auth.uid(), 'platform', private.is_platform(),
    'member', case when m.user_id is null then null else jsonb_build_object('role', m.role, 'name', m.full_name, 'active', m.active, 'org_id', o.id, 'org', o.name, 'status', o.status) end);
end $$;

create function private.new_invite(p_org uuid, p_email text, p_role text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare c text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)); e text := lower(trim(p_email));
begin
  if e is null or e !~ '^[^@ ]+@[^@ ]+\.[^@ ]+$' then raise exception 'invalid: enter a valid email'; end if;
  delete from invitations where org_id = p_org and email = e and accepted_at is null;
  insert into invitations (org_id, email, role, code, created_by) values (p_org, e, p_role, c, auth.uid());
  insert into activity (org_id, actor, action, detail) values (p_org, auth.uid(), 'invited', e || ' as ' || p_role);
  return c;
end $$;

create function private.lock_org() returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  -- "no key" so that ordinary saves (whose foreign keys touch this row) cannot deadlock with it
  perform 1 from organisations where id = (select org_id from members where user_id = auth.uid()) for no key update;
end $$;

create function public.invite_member(p_email text, p_role text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.lock_org();
  if not private.is_manager() then raise exception 'denied: only owner or admin can invite'; end if;
  if p_role is null or p_role not in ('owner','admin','sales','engineer','technician','accounts') then raise exception 'invalid: unknown role'; end if;
  if p_role = 'owner' and private.my_role() <> 'owner' then raise exception 'denied: only an owner can invite an owner'; end if;
  if private.my_role() <> 'owner' and exists (select 1 from invitations where org_id = private.my_org() and email = lower(trim(p_email)) and role = 'owner' and accepted_at is null and expires_at > now())
    then raise exception 'denied: only an owner can replace an owner invitation'; end if;
  return private.new_invite(private.my_org(), p_email, p_role);
end $$;

create function public.accept_invite(p_code text, p_name text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare i invitations%rowtype; v_email text; v_ok boolean;
begin
  select lower(email), email_confirmed_at is not null into v_email, v_ok from auth.users where id = auth.uid();
  if v_email is null or not v_ok then raise exception 'denied: confirm your email first'; end if;
  if private.is_platform() then raise exception 'denied: a platform administrator account cannot join an organisation'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then raise exception 'denied: this account already belongs to an organisation'; end if;
  select * into i from invitations where code = upper(trim(p_code)) and email = v_email and accepted_at is null and expires_at > now() for update;
  if not found then raise exception 'denied: the invite code is wrong, expired, or for a different email'; end if;
  if not exists (select 1 from organisations where id = i.org_id and status = 'active') then raise exception 'denied: organisation is suspended'; end if;
  insert into members (user_id, org_id, role, full_name, email) values (auth.uid(), i.org_id, i.role, coalesce(nullif(left(trim(p_name),80),''), v_email), v_email);
  update invitations set accepted_at = now() where id = i.id;
  insert into activity (org_id, actor, action, detail) values (i.org_id, auth.uid(), 'joined', v_email || ' as ' || i.role);
end $$;

create function public.team() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
declare v_org uuid := private.my_org(); mgr boolean := private.is_manager();
begin
  if v_org is null then raise exception 'denied: no active organisation'; end if;
  return jsonb_build_object(
    'members', (select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'name', full_name, 'role', role, 'active', active,
                 'email', case when mgr then email end) order by joined_at), '[]') from members where org_id = v_org),
    'invites', case when mgr then (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'email', email, 'role', role, 'expires_at', expires_at,
                 'code', case when role <> 'owner' or private.my_role() = 'owner' then code end)), '[]')
                 from invitations where org_id = v_org and accepted_at is null and expires_at > now()) else '[]'::jsonb end);
end $$;

create function public.revoke_invite(p_id uuid) returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform private.lock_org();
  if not private.is_manager() then raise exception 'denied: only owner or admin'; end if;
  delete from invitations where id = p_id and org_id = private.my_org() and (role <> 'owner' or private.my_role() = 'owner');
end $$;

create function public.set_member(p_user uuid, p_role text, p_active boolean) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid; me text; m members%rowtype;
begin
  perform private.lock_org(); -- one user change at a time, judged on the latest roles
  v_org := private.my_org(); me := private.my_role();
  if me is null or me not in ('owner','admin') then raise exception 'denied: only owner or admin can manage users'; end if;
  if p_role is null or p_active is null or p_role not in ('owner','admin','sales','engineer','technician','accounts') then raise exception 'invalid: unknown role'; end if;
  select * into m from members where user_id = p_user and org_id = v_org;
  if not found then raise exception 'denied: no such user in your organisation'; end if;
  if me <> 'owner' and (m.role = 'owner' or p_role = 'owner') then raise exception 'denied: only an owner can change owners'; end if;
  if m.role = 'owner' and m.active and (p_role <> 'owner' or not p_active)
     and (select count(*) from members where org_id = v_org and role = 'owner' and active) <= 1
    then raise exception 'denied: the organisation needs at least one active owner'; end if;
  update members set role = p_role, active = p_active where user_id = p_user;
  -- invitations die with the authority that created them
  delete from invitations where org_id = v_org and created_by = p_user and accepted_at is null
     and (not p_active or p_role not in ('owner','admin') or (role = 'owner' and p_role <> 'owner'));
  insert into activity (org_id, actor, action, detail) values (v_org, auth.uid(), 'user changed', m.email || ': ' || p_role || case when p_active then '' else ' (deactivated)' end);
end $$;

create function public.reassign_work(p_from uuid, p_to uuid) returns integer
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid := private.my_org(); n integer := 0; c integer; k text;
begin
  perform private.lock_org();
  v_org := private.my_org();
  if not private.is_manager() then raise exception 'denied: only owner or admin'; end if;
  if not exists (select 1 from members where user_id = p_from and org_id = v_org)
     or not exists (select 1 from members where user_id = p_to and org_id = v_org and active) then raise exception 'denied: both users must be in your organisation'; end if;
  foreach k in array array['owner','assignee','surveyor','manager','technician'] loop
    update records set data = jsonb_set(data, array[k], to_jsonb(p_to::text)), updated_by = auth.uid(), updated_at = clock_timestamp()
     where org_id = v_org and not deleted and data->>k = p_from::text;
    get diagnostics c = row_count; n := n + c;
  end loop;
  insert into activity (org_id, actor, action, detail) values (v_org, auth.uid(), 'work reassigned', n || ' assignments');
  return n;
end $$;

create function public.activity_log() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.is_manager() then raise exception 'denied: only owner or admin'; end if;
  return (select coalesce(jsonb_agg(x), '[]') from (
    select a.at, coalesce(m.full_name, 'Platform') as who, a.action, a.collection, a.record_id, a.detail
    from activity a left join members m on m.user_id = a.actor and m.org_id = a.org_id
    where a.org_id = private.my_org() order by a.n desc limit 100) x);
end $$;

-- ---------- platform administrator (you): manages organisations, cannot read their business records ----------
create function public.platform_create_org(p_name text, p_owner_email text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid;
begin
  if not private.is_platform() then raise exception 'denied: platform administrators only'; end if;
  insert into organisations (name) values (trim(p_name)) returning id into v_org;
  insert into records (org_id, collection, id, data, created_by, updated_by) values (v_org, 'config', 'main', jsonb_build_object('company', trim(p_name)), auth.uid(), auth.uid());
  return private.new_invite(v_org, p_owner_email, 'owner');
end $$;
create function public.platform_invite_owner(p_org uuid, p_email text) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not private.is_platform() then raise exception 'denied: platform administrators only'; end if;
  perform 1 from organisations where id = p_org for no key update;
  if exists (select 1 from members where org_id = p_org and role = 'owner' and active)
    then raise exception 'denied: this organisation already has an owner, who can invite more'; end if;
  return private.new_invite(p_org, p_email, 'owner');
end $$;
create function public.platform_orgs() returns jsonb language plpgsql stable security definer set search_path = public, pg_temp as $$
begin
  if not private.is_platform() then raise exception 'denied: platform administrators only'; end if;
  return (select coalesce(jsonb_agg(x), '[]') from (
    select o.id, o.name, o.status, o.created_at,
      (select count(*) from members m where m.org_id = o.id and m.active) as users,
      (select string_agg(m.email, ', ') from members m where m.org_id = o.id and m.role = 'owner' and m.active) as owners
    from organisations o order by o.created_at desc) x);
end $$;
create function public.platform_set_status(p_org uuid, p_status text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not private.is_platform() then raise exception 'denied: platform administrators only'; end if;
  update organisations set status = p_status where id = p_org;
end $$;

-- ---------- privileges: Supabase grants broadly by default, so take everything back first ----------
revoke all on public.organisations, public.members, public.invitations, public.records, public.activity from anon, authenticated, public;
grant select on public.records, public.activity to authenticated;
revoke all on schema private from public, anon;
revoke all on all tables in schema private from public, anon, authenticated;
revoke execute on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.my_org(), private.is_manager(), private.can_read(uuid,text,text,jsonb,uuid) to authenticated;
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('save_record','delete_record','my_context','invite_member','accept_invite','team','revoke_invite','set_member','reassign_work','activity_log','platform_create_org','platform_invite_owner','platform_orgs','platform_set_status')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
commit;
