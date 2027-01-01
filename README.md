# Kizbo

Chapter tests for Class 8 Computer & AI at Kameshwar International School, Gandhinagar.

Students log in with section, roll number and a 4-digit PIN, and take 15-minute tests. The teacher watches live, sees marks, and exports them. Built with Next.js, Supabase and Tailwind CSS, and hosted on Vercel.

> **This repository is public.** Never commit question files, student lists, PINs or `.env` files. Question files contain the correct answers. `.gitignore` blocks `questions/`, `chapter-*.json`, `extra/` and `.env*`, but it cannot recognise a student list.

## For the teacher

Teacher pages are at `/admin`.

### Create your admin account (once)

1. In the Supabase dashboard, open **Authentication > Users** and choose **Add user > Create new user**.
2. Enter your email and a strong password of 12 or more characters. Tick **Auto Confirm User**.
3. Copy the new user's ID.
4. Open **SQL Editor** and run this with your ID:
   ```sql
   insert into public.admins (user_id) values ('PASTE-USER-ID-HERE');
   ```

A login that is not in the `admins` table has no access to anything.

### Log in with your phone

Open **Login** in the teacher area, type your current password, and scan the QR code with Google Authenticator. From then on:

- You log in with the 6-digit code from the app. There is no email and no password to remember.
- The old password stops working. You get a **backup code** once: write it down and keep it at home. It logs you in when you do not have your phone.
- After 5 wrong codes, new computers have to wait 15 minutes, then longer each time. Computers you have used before are counted separately, so students cannot lock you out of them.
- New phone or lost backup code? Connect again on the same page.

If both the phone and the backup code are lost: delete your row in the `teacher_app` table in Supabase, and set a new password for your user with `auth.admin.updateUserById` or in **Authentication > Users**.

### Before the first real test

1. **Students > Import a class list.** Use a CSV with the columns `section,roll_no,name`. The PINs then show next to each name, and **Print PIN slips** makes slips to hand out.
2. **Tests > Import questions.** Choose a chapter file. Tests arrive as drafts.
3. Open the test, check the questions, choose **Publish**, then open it for a section.
4. Each student sees only their score after submitting. When everyone has finished, choose **Let 8-A see the answers** on the test page. This also closes the test. If another section still has to take the same test, wait for them too.

The order of the questions depends on the roll number. In a test of 15 questions, two students of the same section have the same question under the same number only if their rolls are 15, 30, ... apart. So seat students in roll number order, and keep rolls 1 and 16 away from each other.

### Student activity

The **Activity** page shows every student with a colour and updates by itself every 5 seconds. The buttons at the top show one group at a time.

| Colour | Meaning |
|---|---|
| Green | Doing well: average 75% or more |
| Yellow | Average: 40 to 74% |
| Red | Needs help: below 40% |
| Blue | Learning: has started, but finished no class test yet |
| Grey | Not started: no lesson and no test opened |
| Black flag | Check for cheating: a test was stopped, or left twice, or the same wrong answers as the same neighbour in 3 tests, or two weaker signs together. The reasons are always listed. They are not proof |

**Gone quiet** means nothing for 7 days. The average uses the best score in each class test, so look at the number of tests too.

**Unfinished test** means that fewer than half of the questions were answered, for example because the bell rang. Such a test is kept, but it is in no average and turns nobody red. **Give a second chance** gives one more attempt for it. The test must be open as a class test before the student can use it.

To block students, tick them (or choose a group and **Select all shown**), then **Block**. They are logged out at once and cannot open lessons or tests. Marks are kept, and **Unblock** lets them back in with the same PIN. When you block the **Not started** group, anyone who has started in the meantime is left out.

### Opening tests

On the **Tests** page, **Open for all** opens a test for 8-A, 8-B and 8-C, and **Lock for all** locks it. Students who are already taking it can finish. **Options** gives more choice:

- **Class test** counts for marks. Choose for how long students can start, for example 40 minutes, and it locks by itself. A student who has started gets the full time.
- **Home practice** never counts for marks. It has no full screen and no warnings, students can try again, and they see the correct answers after each try. Use it only for tests that no section still has to take for marks.
- Tick only some sections to open it for those.

### Homework

On the **Homework** page, choose a lesson or a test, the sections, and when it is due. Students see it at the top of their page. You see who did it on time, late, or not yet. A locked test opens as home practice. A test counts as done when at least half of it was answered.

### What students see

- **Do this next** is the one thing to do now: homework, the lesson they started, its test, then the next one.
- **Practise your mistakes** asks the questions they got wrong again, without changing a mark. It works after home practice, and after you let a section see the answers of a class test.
- **Stars and badges** are for regular work and for getting better. Only the student sees them. There is no ranking.
- **Slow down** appears in a test when two questions in a row are answered in under 4 seconds.

### Report for parents

On the **Marks** page, **Parent reports** makes one page for each student of a section: marks, lessons, homework and what to do next. Print it, or save it as a PDF from the print window. For one student, open the student on the Marks page.

### Lessons

Students find the lessons under **Learn** in each chapter, next to the tests. **Do this next** opens the last place, also on another computer or phone.

- The **Lessons** page opens any lesson for teaching (**Teach**, then **Full screen**) and shows or hides it for each section.
- **Progress** on the same page lists who has not started, how far each student has got, and where they stopped. It shows what was opened, not what was understood.
- While a student takes a test, their lessons are locked. They open again when the test is submitted.

To add or change a lesson, put the HTML file in the `lessons` folder, list it in `lessons/list.json`, and run `npm run import:lessons`. Its chapter must exist already. Keep the same `slug` when you change a lesson, so students keep their place.

### Rules against cheating

Use Microsoft Edge or Google Chrome on the school computers.

- The test opens in full screen. Leaving it, or going to another tab, window or app, hides the questions while the timer runs.
- The first and second time give a warning. The third time submits the test. Short absences are recorded but not counted: up to 3 seconds in another tab or window, 10 seconds out of full screen, and 15 seconds to load the page again.
- The dashboard shows who is away now and how many warnings each student has. **Clear** removes the warnings. **Allow to continue** reopens a stopped test with the time it had left.
- Only the last tab or computer that opened the test can answer.
- Copying, printing and the right-click menu are blocked, and the student's name is faintly across the question.
- The **Fair play** page lists every absence, students with nearby rolls who chose the same wrong answers, and tests that were finished too fast. These are reasons to look closer, not proof.

A website cannot see a second phone, a book or whispering, and it cannot lock the computer. For a real lock, use Safe Exam Browser.

### PINs

The **Students** page shows every PIN and updates by itself when one is reset. Use **Hide PINs** before you share your screen or use a projector. The backup file does not contain PINs.

PINs are encrypted in the database with `PIN_ENCRYPTION_KEY`, which is only in the server settings. Keep that key: without it, students can still log in, but PINs cannot be shown until they are reset, and you need your backup code to log in.

### Every week

Choose **Download full backup** on the dashboard. The free Supabase plan does not make backups that you can restore.

### If the site stops working after a holiday

The free Supabase plan pauses a project after about a week without activity. A daily job keeps it awake, but if it does pause, open the project in the Supabase dashboard, choose **Restore project**, and wait a few minutes. No data is lost.

### Do not update the site during a lesson

Every push to the `main` branch on GitHub updates the live site. Do it when nobody is taking a test. Answers and submitting keep working, but a page that was already open may ask the student to load it again.

### Add the school logo

Save it as `public/logo.png` and deploy again.

## Practice and live mode

The site is live: `KIS8_ENV=live` in Vercel and in `.env.local`. In this mode the browser tests refuse to run, so they cannot touch real marks.

To test big changes, use a separate Supabase project with `KIS8_ENV=test`, which shows a "Practice version" banner on every page.

## For developers

You need Node.js 22.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in. The URL and keys are in the Supabase dashboard under **Project Settings > API Keys**. Make each of the three secrets (`STUDENT_SESSION_SECRET`, `CRON_SECRET`, `PIN_ENCRYPTION_KEY`) with:
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
   ```
3. `npm run dev`, then open http://localhost:3000

To set up a new Supabase project:

```
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase db push --remote
npx supabase config push --remote
npm run check:public-key
```

`config push` turns off public sign-up. Every line of the last command should say `blocked`.

| Command | What it does |
|---|---|
| `npm test` | Logic and database tests, on a small PostgreSQL inside the test |
| `npm run build`, then `npm run test:e2e` | Browser tests in Microsoft Edge. Needs `KIS8_ENV=test` |
| `npm run typecheck`, `npm run lint` | Check the code |
| `npm run check:public-key` | Proves the public key cannot read or write any table |
| `npm run import:lessons` | Puts the lessons of the `lessons` folder into the database in `.env.local`. The folder stays out of Git |

Database changes go in `supabase/migrations`. Students' browsers never talk to the database: every student request goes through server code that takes the student from the signed cookie.
