# Deploy Dhanvaani for a demo (free): Render + Supabase

The app runs on **Render** (free web service). The database is **Supabase** (free Postgres, Mumbai region).
Every push to `main` redeploys automatically. About 15 minutes of setup.

## 1. Database: Supabase

1. Sign up at <https://supabase.com> and click **New project**.
2. Name `dhanvaani`, region **South Asia (Mumbai)**. Choose a database password and keep it safe.
3. When the project is ready, click **Connect** (top of the page) and copy the **Session pooler** connection string.
   - Not "Direct connection": Render cannot reach it.
   - Not "Transaction pooler": live updates need a session connection.
4. In that string, replace `[YOUR-PASSWORD]` with your password, and add `?sslmode=no-verify` at the end.
   If the password has symbols like `@ # / ?`, write them URL-encoded (`@` becomes `%40`).

It looks like:
`postgresql://postgres.abcd1234:YOUR-PASSWORD@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=no-verify`

## 2. App: Render

1. Sign up at <https://render.com> with your GitHub account.
2. **New → Blueprint**, pick the app's repository. Render reads `render.yaml`.
3. It asks for two values:
   - `DATABASE_URL`: the Supabase string from step 1
   - `DEEPGRAM_API_KEY`: your Deepgram key
   - `ANTHROPIC_API_KEY` (optional): your Claude API key for the AI reader. Leave it empty to use only the rule-based parser. `AI_MODEL` (optional) picks the model, default `claude-opus-5-5`.
   - `OWNER_KEY`: a long random key (16+ characters) that opens the super admin area at `/owner/enter`. You need it to invite each hospital's first admin.
   - `BETTER_AUTH_SECRET` is made by Render; `BETTER_AUTH_URL` is the site address in `render.yaml` (change it there if the address changes).
   - `RESEND_API_KEY` and `MAIL_FROM` (optional): send invite and password-reset emails. Empty = admins copy the links and send them (WhatsApp works).
4. Click **Apply**. The first build takes about 5 minutes. It creates the tables and the demo hospital and catalogue
   on its own (nothing is added twice on later deploys).

## 3. Use it

1. Open `/owner/enter` on the address Render shows (`https://….onrender.com`) and enter `OWNER_KEY`.
2. Under **Hospital admins**, invite the hospital's admin (link their doctor record if they also prescribe). Send them the link.
3. They open it, set a password and are signed in. They invite the rest of the staff from **Staff & access**.
4. **Settings**: enter the hospital, doctor and letterpad details.
3. The mic works there because the address is `https`.

## Demo patients (optional)

To show a busy clinic, load 18 made-up patients with past visits and today's queue into the online database.
On your laptop, in the project folder:

```bash
DATABASE_URL="<the same Supabase string as in Render>" npm run demo
```

Run it again on the morning of the demo so "today's queue" is for that day. `npm run demo:clear` removes them.

## Good to know (free plans)

- **Render sleeps** after about 15 minutes with no visitors. The next visit takes 30–60 seconds. Open the link a couple of minutes before a demo.
- **Supabase pauses** a project after about a week without use. Open the Supabase dashboard and click **Restore**.
- **Demo data only.** Free plans are not meant for real patient records.
- Keys live only in the Render dashboard (Environment). Never put them in the repository. If a key leaks, create a new one (in Deepgram or the Claude Console) and replace it there.
- To redeploy: push to `main`, or **Manual Deploy** in Render.
- Problems: Render → the service → **Logs**. A database error during the build usually means a wrong `DATABASE_URL` (password, or `?sslmode=no-verify` missing).
