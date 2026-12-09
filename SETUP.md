# SunDesk 2.2: logins, roles and organisations

Without setup, SunDesk works as before: data stays on one device. Follow these steps to turn on shared team data.

## Quick start (one business, phone is enough, no email service or hosting)
1. Create a NEW project at supabase.com.
2. SQL Editor: paste all of `cloud/schema.sql` and press Run (once).
3. Authentication > Users > Add user > Create new user. Enter your email and a password and tick **Auto Confirm User**.
4. SQL Editor: paste `cloud/quick_start.sql`, change the email and company name at the top, press Run.
5. Copy the project URL (Connect button) and the **publishable** key (Settings > API Keys).
   NEVER use the secret or service_role key.
6. In the app: More > Set up team login, paste both, save, then sign in.

**Adding staff:** in the app, Team & access > invite (note the code). In Supabase, add that person under
Authentication > Users with Auto Confirm ticked. They enter the same URL and key, sign in and enter the code.

Password-reset and confirmation emails need your own email service and the hosted web app (sections 2 and 3).
Do not also do section 5 with the same email.

# Full setup (several organisations, web app, self sign-up)
Step 1 (database) is the same as above, so skip it if already done.

## 1. Create the database (once)
1. Create a NEW project at supabase.com.
2. Open SQL Editor, paste all of `cloud/schema.sql` and run it once. It is written for an empty project.

## 2. Email (needed before anyone else can sign up)
Supabase's built-in email only delivers to your own Supabase team's addresses and allows very few messages per hour.
1. Add your own SMTP provider under Authentication settings.
2. Keep "Confirm email" switched ON. Invitations rely on it.

## 3. Put the web app online
1. Unzip `SunDesk-web.zip`.
2. Open `config.js` and fill in the project URL and the **publishable** (or "anon") key.
   NEVER use the secret or service_role key.
3. Upload the folder to an HTTPS host (Netlify, Cloudflare Pages, GitHub Pages).
4. In Supabase, set Authentication > URL Configuration > Site URL to that web address.
   Email confirmation and password reset links open there.

## 4. Android app
Install `SunDesk.apk`. Open More > Set up team login, enter the same URL and publishable key.
Do this on each phone. (Back up local data first if you have any.)

## 5. Your platform administrator account
1. In the app, create an account with your email and confirm it.
2. Edit the email address in `cloud/make_platform_admin.sql` and run it in the SQL Editor.
3. Sign out and in again. You now see Organisations.

The platform account only creates and suspends organisations. It cannot join one.
To run your own solar business too, use a SECOND email address as that organisation's owner.

## 6. Organisations and staff
1. Platform account: create the organisation with the owner's email. Copy the invite code and send it to them.
2. Owner: creates an account with that exact email, confirms it, and enters the code.
3. Owner or admin: Team & access > invite staff, choose a role, send each person their code.
Codes expire after 7 days. The app does not email codes; you send them yourself.

## Roles
| Role | Access |
|---|---|
| Owner | Everything in their organisation, including other owners |
| Admin | Operations, settings and staff. Cannot change owners |
| Sales | Their own leads and the surveys, designs, proposals and loans for them. No costs or books |
| Project engineer | Surveys, designs, projects, tasks, stock. No books or user management |
| Technician | Assigned jobs, tasks and tickets. No prices, sales pipeline or finances |
| Accounts | Invoices, payments, expenses, purchases. Cannot edit designs or manage users |

## Try this before real customer data
Make two test organisations and one user per role. Check each sees only what it should.
This version was tested against a local PostgreSQL and PostgREST with a stand-in login service,
not a real Supabase project, and the APK has not been tried on a physical device.

## Limits
- Cloud mode needs internet. Other people's changes appear after about 20 seconds.
- One organisation per account.
- Data already on a device is not uploaded automatically: download a backup, sign in as owner, then Restore.
- Whoever controls the Supabase project can technically read all organisations' data.
- Check Supabase's current plan limits and backup options before relying on it.
