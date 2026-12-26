# KIS8

Chapter tests for Class 8 Computer & AI at Kameshwar International School, Gandhinagar.

Built with Next.js, Supabase and Tailwind CSS. **Status: Phase 1 of 5 (foundation).** Student login, tests and the admin area come next.

> **This repository is public.** Never commit question files, student lists, PINs or `.env` files. Question files contain the correct answers. `.gitignore` blocks `questions/`, `chapter-*.json`, `extra/` and `.env*`.

## Two Supabase projects

| Project | Used for |
|---|---|
| `kis8-test` | Development, sample data and load tests |
| `kis8` | Real students and marks only |

## Set up a project

You need Node.js 22 and a Supabase account.

1. Install the packages: `npm install`
2. Log in: `npx supabase login`
3. In the Supabase dashboard, create the project in the Mumbai region. Save the database password somewhere safe.
4. Connect this folder to it: `npx supabase link --project-ref YOUR_PROJECT_REF`
5. Create the tables and security rules: `npx supabase db push`
6. Turn off public sign-up: `npx supabase config push`. Read the changes it shows, then accept.
7. Copy `.env.example` to `.env.local` and fill it in. The URL and keys are in the dashboard under **Project Settings > API Keys**.
8. Make the two secrets by running this twice, once for `STUDENT_SESSION_SECRET` and once for `CRON_SECRET`:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
9. Check that the public key is locked out: `npm run check:public-key`. Every line should say `blocked`.
10. On `kis8-test` only, add the sample data: `npm run seed:test`. The PINs are saved in `seed-pins.local.txt`.
11. Start the site: `npm run dev`, then open http://localhost:3000

## Create the admin account

Do this in each project.

1. In the Supabase dashboard, open **Authentication > Users** and choose **Add user > Create new user**.
2. Enter your email and a strong password of 12 or more characters. Tick **Auto Confirm User**.
3. Copy the new user's ID.
4. Open **SQL Editor** and run this with your ID:
   ```sql
   insert into public.admins (user_id) values ('PASTE-USER-ID-HERE');
   ```

A login that is not in the `admins` table has no access to anything.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the site on this computer |
| `npm test` | Runs the tests. The database tests use a small PostgreSQL inside the test, not Supabase |
| `npm run typecheck` and `npm run lint` | Check the code |
| `npm run build` | Makes the production build |
| `npm run check:public-key` | Proves the public key cannot read or write any table |
| `npm run seed:test` | Adds 6 invented students and a sample test. Refuses to run unless `KIS8_ENV=test` |

## If Supabase pauses the project

The free plan pauses a project after about a week without activity. Open the project in the Supabase dashboard and choose **Restore project**, then wait a few minutes. A daily job that prevents this comes in a later phase.
