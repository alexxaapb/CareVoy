# CareVoy staging environment

Staging is a full second copy of CareVoy that runs on its own database, API, web portal and test app, with fake data only. Use it to try every change before real users see it. Nothing in staging can reach live data, and real people are never emailed or texted from it.

| | Live | Staging |
|---|---|---|
| Database | Supabase `byflpckbjjumxxjxoplk` | a new Supabase project, "carevoy-staging" |
| API | `care-voy-api-server.vercel.app` | a new Vercel project, "carevoy-api-staging" |
| Web portal | `partners.carevoy.co` | a new Vercel project, "carevoy-portal-staging" (address contains `staging`) |
| Phone app | CareVoy (`co.carevoy.app`) | CareVoy Staging (`co.carevoy.app.staging`), installs next to the real app |
| Payments | Stripe live | Stripe test mode |

The code already switches between the two. Nothing changes on live until you fill in the staging values below.

## 1. Supabase (about 10 minutes)
1. supabase.com > New project > name `carevoy-staging`, same region as live. Save the database password.
2. Copy the structure of the live database (structure only, **no real data**). On your computer, with the Supabase CLI installed and logged in:
   `supabase link --project-ref byflpckbjjumxxjxoplk` then `supabase db dump -f staging-schema.sql`
   (If you prefer: Supabase dashboard > Database > Schema Visualizer won't export; use the CLI above.)
3. In the **staging** project, open SQL Editor, paste `staging-schema.sql`, run it.
   Why a dump and not the files in `database/`: the live database has columns that were added by hand and are not in `schema.sql`, so the repo files alone build an incomplete copy.
4. Authentication > Providers: turn on Email. Authentication > URL configuration: set Site URL to your staging portal address (step 3).
5. Authentication > Users > Add user (tick **Auto Confirm User**) three times: an admin, a coordinator and a driver, each with a staging email and password you will remember (`+` addresses like `you+coordinator@gmail.com` all reach your inbox).
6. SQL Editor: open `database/staging/seed.sql`, change the three emails at the top to match, run it. You now have a demo facility, a transport partner, a resident with a family contact, and rides in every status.
7. Project Settings > API: copy the **Project URL**, the **publishable key** and the **service role key** (secret, never put it in code).

## 2. API on Vercel (about 10 minutes)
1. Vercel > Add New Project > the CareVoy repo > name `carevoy-api-staging`, Root Directory `api-server`.
2. Environment variables (copy each name from the live API project, then change these to staging values):
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` = from step 1.7
   - `API_BASE_URL` = this project's own address, for example `https://carevoy-api-staging.vercel.app`
   - `PORTAL_URL` = the staging portal address (section 3)
   - `STRIPE_SECRET_KEY` and the Stripe price/portal ids = Stripe **test mode** values (create the same products in test mode)
   - `CRON_SECRET` = a new random value
   - `RESEND_API_KEY` = same key is fine. **Safety:** staging only ever emails the fake `@example.com` addresses in the seed data plus the staging users you create. Use your own addresses for test people.
   - `TWILIO_*` = leave unset (texts are skipped) or use Twilio test credentials. Do not reuse the live number.
3. Deploy.

## 3. Web portal on Vercel (about 5 minutes)
1. Add New Project > same repo > name `carevoy-portal-staging`, Root Directory `partners-portal`. The project address contains `staging`, which is how the pages know to use staging.
2. Open `partners-portal/env.js` and replace the three `YOUR-...` values in the STAGING block with the values from step 1.7 and your API address. Commit that through a PR as usual. Until you do, staging addresses safely keep using live.
3. Staging pages show a brown "STAGING: test data only" bar at the bottom so nobody mistakes them for live.
4. Google reCAPTCHA (used on login and forgot-password): add the staging address to your reCAPTCHA site's allowed domains.

## 4. Phone app (about 5 minutes)
1. In `artifacts/carevoy/eas.json`, the `staging` profile has three `YOUR-...` values. Fill them in (same values as above) through a PR.
2. expo.dev > Build from GitHub > Base directory `artifacts/carevoy`, Platform iOS, Git ref `main`, Build profile **staging**.
3. This is a separate app ("CareVoy Staging"). The first build asks you to register your iPhone with Apple for internal distribution; follow the prompts. Install from the link expo.dev gives you. It does not go to the App Store.

## 5. How to use it
- Test each PR in staging first, then merge to `main` for live.
- Database changes: run the new file from `database/migrations/` in the **staging** SQL editor first, test, then run it on live.
- Reset demo data any time: delete the rides and run `seed.sql` again.
- Never paste live keys into staging or staging keys into live. The service role key is the sensitive one.

## What staging does not cover
- Apple review and TestFlight (those are for the live app only).
- Real text messages (Twilio A2P is registered for the live number).
- Real payments. Use Stripe test cards such as `4242 4242 4242 4242`.
