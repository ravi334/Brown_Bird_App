-- Run AFTER you have created your own account in the app and confirmed your email.
-- Replace the address with yours.
insert into private.platform_admins (user_id)
select id from auth.users where lower(email) = lower('you@example.com')
on conflict do nothing;
select u.email from private.platform_admins p join auth.users u on u.id = p.user_id;
