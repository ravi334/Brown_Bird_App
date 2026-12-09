-- QUICK START for one business. Run AFTER schema.sql.
-- First create your login in Supabase: Authentication > Users > Add user > Create new user,
-- with "Auto Confirm User" ticked. Then change the two values below and press Run.
do $$
declare
  v_email   text := lower('you@example.com');     -- << your login email
  v_company text := 'My Solar Company';           -- << your company name
  v_user uuid; v_org uuid;
begin
  select id into v_user from auth.users where lower(email) = v_email and email_confirmed_at is not null;
  if v_user is null then raise exception 'No confirmed user %. Add it under Authentication > Users with Auto Confirm ticked.', v_email; end if;
  if exists (select 1 from public.members where user_id = v_user) then raise exception '% already belongs to a company.', v_email; end if;
  if exists (select 1 from private.platform_admins where user_id = v_user) then raise exception 'This is a platform administrator account. Use another email.'; end if;
  insert into public.organisations (name) values (trim(v_company)) returning id into v_org;
  insert into public.records (org_id, collection, id, data, created_by, updated_by)
    values (v_org, 'config', 'main', jsonb_build_object('company', trim(v_company)), v_user, v_user);
  insert into public.members (user_id, org_id, role, full_name, email) values (v_user, v_org, 'owner', split_part(v_email, '@', 1), v_email);
end $$;
select o.name as company, m.email, m.role from public.members m join public.organisations o on o.id = m.org_id order by o.created_at desc;
