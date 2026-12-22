# Dhanvaani

*Dhanvan(tari), the god of health, + vaani, voice: the healer's voice.*

Voice-first prescriptions for small clinics: the doctor speaks, the app fills in medicines, tests and the review date, the doctor confirms, then prints on their letterpad.

## Run locally

Needs Node 20+ (`nvm use`) and PostgreSQL (Postgres.app locally).

```bash
nvm use
npm install
cp .env.example .env        # set DATABASE_URL
createdb dhanvaani
npm run db:migrate          # tables + pg_trgm / fuzzystrmatch
npm run db:seed             # demo clinic, doctor, placeholder drugs and tests
npm test                    # parser tests
npm run try -- "A to Z NS morning 1 night 1 for 10 days, tests CBC, review after 5 days"
npm run dev                 # http://localhost:3000
```

## Deploy

Free demo hosting on Render + Supabase: see [docs/deploy.md](docs/deploy.md). GitHub Pages cannot host this
app: it needs a server (database, secret Deepgram key, live updates).

## Demo data

```bash
npm run demo        # 18 made-up patients: past visits over the last months + today's queue (5 waiting, 2 seen, 1 no-show)
npm run demo:clear  # remove only the demo patients
```

Demo patients are marked `patients.is_demo`; only they (and their visits, vitals and prescriptions) are ever
removed, so real patients are safe. Running `npm run demo` again replaces the demo data, which also moves
"today" to the current day. For the online demo, run it from your laptop against the hosted database:
`DATABASE_URL="<Supabase session pooler URL>" npm run demo`.

## Layout

| Path | What |
|---|---|
| `src/db/schema.ts` | All tables. Every clinic-owned row has `clinic_id` |
| `src/db/seed-data.ts` | Placeholder drug and test catalogue (replace with the doctor's list) |
| `src/lib/rx-parser/parse.ts` | Rule-based parser: text -> medicines, dose, duration, food, tests, review |
| `src/lib/rx-parser/matcher.ts` | Finds the catalogue drug/test: saved correction -> exact -> fuzzy/sound-alike |
| `scripts/try-dictation.ts` | Prints what the confirm screen would show for a dictation |
| `drizzle/` | SQL migrations |
| `src/app/(app)/*` | Every signed-in page (sidebar layout); `src/app/(auth)/*` sign-in, forgot / reset password, accept invite |
| `src/app/(app)/page.tsx` | Home: search patient by phone/name, quick add |
| `src/app/(app)/patients/[id]/page.tsx` | Patient screen: mic, confirm screen, previous visits + Repeat |
| `src/app/(app)/prescriptions/[id]/print/page.tsx` | Print on the letterpad (adjustable header space) |
| `src/app/actions.ts` | All writes: patient, save prescription (+ learn corrections, audit), add catalogue item |
| `src/app/api/transcribe` | Audio -> Deepgram -> parsed draft (key stays on the server) |
| `src/app/api/parse`, `src/app/api/catalogue` | Typed text -> draft; search box for the picker |
| `src/lib/stt/deepgram.ts` | The only file that knows the speech-to-text provider |
| `src/lib/ai/read-prescription.ts` | The AI reader (Claude): dictation -> medicines, tests, review, doctor's notes; the only file that calls Claude |
| `src/lib/ai/prescription-schema.ts` | The AI reader's answer format and how it becomes the parser's result |
| `src/app/(app)/settings/page.tsx`, `src/components/settings/*` | Hospital settings: name, logo, colour, doctor, letterpad or plain paper, footer, time zone |
| `src/lib/current-clinic.ts` | The one place that decides who is signed in, their hospital and role (`getCurrentContext`, `requireAdmin`, `requirePrescriber`, `apiContext`) |
| `src/lib/auth/auth.ts`, `staff.ts`, `email.ts` | Logins (Better Auth), invites and the staff list, optional email through Resend |
| `src/app/(app)/staff/*`, `src/components/staff/*` | Staff & access: invite, change role, remove / restore, reset links |
| `render.yaml`, `docs/deploy.md` | Free demo hosting (Render app + Supabase database) |
| `scripts/demo-data.ts` | Loads or clears the made-up demo patients |
| `scripts/create-clinic.ts` | Sets up a new hospital and its first doctor |
| `src/components/shell/*`, `src/components/ui/*` | App frame (sidebar with the hospital's brand) and shared UI pieces |
| `src/app/(app)/vitals/*`, `src/components/vitals/*`, `src/lib/vitals/*` | Nurse's vitals entry, the doctor's waiting list, normal-range flags |
| `src/app/(app)/training/page.tsx` | Training: save corrected example dictations; score how well the reader reads them |
| `src/lib/rx/habits.ts`, `evaluate.ts`, `compare.ts` | Usual dose per drug; re-read and score all examples |
| `src/lib/rx/apply.ts` | Applies a dictation to the on-screen list: continue same, update, remove |
| `src/components/rx/*` | Recorder, picker, confirm screen, print controls |
| `src/lib/billing/money.ts` | Billing arithmetic: rates -> cost and charge, billing months (Indian time), estimates |
| `src/lib/billing/usage.ts` | Records each paid call (voice seconds, AI tokens); monthly totals, bill, budget gate |
| `src/lib/billing/owner.ts` | Super admin area: `OWNER_KEY` entry, every hospital's cost and profit, reconciliation |
| `src/app/(app)/usage/*` | Hospital admin: Usage & bill, invoice, Budget & alerts |
| `src/app/owner/*` | Super admin: all hospitals, hospital admins (invite), platform costs, rates, provider check, issue invoices |

## Safety rules

- Nothing is saved until the doctor presses Confirm. Every medicine and test must be a catalogue item.
- Not-found and low-confidence names are never auto-selected; the doctor picks or adds them.
- A heard strength that differs from the match (Thyronorm 25 vs 50), or no strength when several exist, is "check", never auto-selected.
- Every confirm is in `audit_log`; corrections are learned per clinic in `aliases`.
- The AI reader only fills the confirm screen. Its names go through the same catalogue matcher, so it can never select a medicine that is not on the list, and the doctor checks every row and the notes before Confirm.

## How a dictation is read

**AI reader first (when `ANTHROPIC_API_KEY` is set).** Every dictation (spoken or typed) is sent to Claude
(`AI_MODEL`, default `claude-opus-5-5`, low effort) with the clinic's medicine and test list. It returns the rows in a fixed
format: medicines with dose, frequency, food, days or "continue", quantity and form; tests; review days; repeat and remove
commands; and the **doctor's notes** on the patient's current condition (complaints, findings, impression, advice), only
from what was said. Only the dictated text and the catalogue are sent, never the patient's name, phone or ID. The
catalogue part of the prompt is cached between calls. If there is no key, or the call fails, times out (20 s) or is
declined, the rule-based parser below reads it instead, so the app never stops. Either way the names then go through
the same matcher, usual-dose filling and confirm screen; the screen shows "Read by AI" when the AI read it. The Training
page's scoring always uses the rule-based parser (no AI cost).

**Rule-based parser (fallback, and the Training page):**

1. Normalise (`normalize.ts`): lowercase, number words to digits ("one zero one" -> "1 0 1").
2. Take out the review phrase ("review after 5 days").
3. Split on commas / full stops / "next". A piece with only dose words joins the previous medicine.
4. Per piece, cut out duration, quantity, dose pattern (1-0-1, morning/night, OD/BD/TDS/HS/SOS), food and form. What is left is the drug name.
5. Pieces after "tests" / "investigations" / "do" / "get", or naming a scan, become investigations. Plain English around a test name ("do", "test", "done", "please") is dropped.
6. Commands about the list (`parse.ts` `readCommands`): "continue same tablets for 2 weeks" copies the last prescription's medicines with the new duration ("same prescription" also copies tests), "remove / stop / delete Dolo 650" takes a row off, "... except Dolo 650" does both.
7. The matcher maps each name to the catalogue; anything not found is shown to the doctor, never guessed.
8. The confirm screen applies it all (`src/lib/rx/apply.ts`): repeat, then new rows (a medicine already on the list is updated, not added twice), then removes. A remove that could mean several rows ("remove pan" with Pan 40 and Pan D) removes nothing and asks. Each dictation's changes can be undone.

## How it gets smarter

Every confirmed prescription and every Training example teaches it, with no AI model to retrain:

- **Names**: a corrected name ("2 Z NS" -> A to Z NS) is remembered per clinic (`aliases`).
- **Usual dose**: a medicine said without dose / days / food gets the doctor's usual ones once he has used them at least twice the same way (`habits.ts`). The row is marked "usual".
- **Hearing**: up to 88 names are sent to Deepgram as hints (keyterms): the medicines and tests used in the last
  120 days, names misheard before ranked higher, and a quarter of the slots kept for tests (`vocabulary()` in `catalogue.ts`).
- **Word fixes**: when the doctor corrects the heard text and presses Read again, small word replacements
  ("bede" -> "BD") are suggested; kept on the Training page, or by themselves after the same correction 3 times, they
  are applied to every dictation (`speech_fixes`, `src/lib/stt/`). Changes of dose, days, food timing or one catalogue
  medicine for another are never learned as fixes.
- **Could not understand**: names that matched nothing are counted (`heard_misses`) and listed on the Training page,
  where one click teaches them; correcting them in a prescription clears them too. Wrong learnings can be forgotten there.
- **Wording**: new ways of saying things need a parser rule. The Training page re-reads every saved example and lists the ones still read wrong; those sentences are the to-do list for `parse.ts`, and each fix is checked against all the others.

## One engine, many hospitals

Everything a hospital makes its own is one row in `clinics` (name, tagline, address, phone, email, logo,
brand colour, time zone, letterpad mode, header and footer space, footer line) plus its `doctors`. The parser, matcher,
screens and print layout are shared. Each hospital's patients, prescriptions, added medicines/tests,
learned corrections and training examples carry its `clinic_id`, so nothing leaks between hospitals.

- The brand colour drives the whole UI through CSS variables (`--brand`, Tailwind `bg-brand` etc.) and the printed header.
- Printing: on the hospital's own pre-printed letterpad (blank space kept at the top and bottom for its header and footer, set in Settings or on the print page) or on plain paper with our header.
- Which hospital: `getCurrentContext()` only. It is the signed-in person's hospital (one person works at one hospital). Row-Level Security in Postgres is a possible second guard later.
- New hospital: `npm run clinic:create -- "Hospital name" "Doctor name"`, then invite its admin from the super admin area (**Hospital admins**), who fills in Settings.

## Logins and roles

Email + password through Better Auth (`src/lib/auth/auth.ts`); sessions live in Postgres (`auth_*` tables) and last
30 days with "Keep me signed in". Nobody signs up on their own: the super admin invites each hospital's first admin,
and admins invite everyone else from **Staff & access**. An invite link (7 days) lets the person set a name and
password; a `staff` row ties their login to the hospital, a role and (for doctors) a `doctors` row.

| Role | Can | Cannot |
|---|---|---|
| Admin | Everything, plus Staff & access, Settings, Usage & bill | - |
| Doctor (or an admin linked to a doctor row) | Patients, dictation, prescriptions, Training | Staff, Settings, the bill |
| Front desk | Queue, new patients, vitals, printing | The prescription screen (goes to vitals), dictation APIs |

- Pages check with `requireAdmin()` / `requirePrescriber()`; API routes answer 401 / 403 through `apiContext()`.
- Removing someone signs them out everywhere at once; the last admin can't be removed or demoted.
- Forgot password: a 30-minute link by email, or an admin copies a reset link from Staff & access when email is off.
- Wrong passwords: 8 tries per email in 15 minutes, then wait. Errors never say whether an email has an account.
- `audit_log.actor_user_id` records who was signed in.
- Phone OTP sign-in is planned after launch (needs an SMS provider and DLT template registration).

## Today's queue (visits) and vitals

A **visit** (`visits`) is one patient's day: token, status and times. Vitals are optional and belong to a visit.

- **Front desk** finds or adds the patient and either presses **Add to queue without vitals** or saves vitals; both give a token.
- Status: **Waiting → With doctor** (doctor presses **Call in**) **→ Seen** (Confirm & Print), or **No-show** (and **Back to queue**). A finished visit is never reopened.
- A patient the doctor sees without going through the front desk still gets a visit when the prescription is confirmed, so the day's counts stay right.
- Home shows today's counts (patients today, waiting, seen, no-show) and the queue in sections; everything updates live.
- The patient screen shows the token, the patient ID in large brand colour, **First visit** or **Nth visit · last seen …**, and the visit status with its actions.
- Vitals values outside the usual adult range are marked high / low (children are not flagged for pulse, BP or breathing) and print under the patient's name.

## Patient ID and token

- **Patient ID**: a permanent number per hospital (`patients.patient_no`), shown as `PREFIX-0042`. The prefix is set in Settings (empty = the hospital's initials). Search accepts the ID (`SC-0042`, `42`, `#42`), phone or name.
- **Token**: the day's queue number (`visits.token_no` for `visits.visit_date`), given when the patient joins the queue. It starts at 1 each day and shows large in the queue and on the patient screen.
- Both are handed out in `src/lib/numbering.ts` under a per-hospital lock, with unique indexes as a second guard.

## Usage and billing

Every paid call is recorded in `usage_events` as it happens: one row per recording (seconds, from
Deepgram) and one per AI read (input, cache and output tokens, from Claude's answer). Each row stores
what it cost us and what the hospital pays (cost + markup), priced with the rates of that moment, so a
rate change never rewrites an old bill.

- **Hospital admin** (`/usage`): the month's voice minutes, AI reads and tokens, the bill with the
  service fee (per doctor), an estimate for the month, the invoice, and a budget. When the budget is
  used up the hospital chooses: keep going, pause the AI reader (the rule-based parser takes over), or
  pause voice too (doctors type). Our costs and hosting are never shown here.
- **Super admin** (`/owner`, entered with `OWNER_KEY`): every hospital's bill, our provider cost and
  profit, platform costs (hosting, database...), provider prices, dollar rate and markup, the monthly
  check against the Deepgram and Anthropic consoles, issuing invoices and marking them paid.
- The token plan (`clinics.plan = token`) has no voice or AI reader.
- `/usage` and its pages are for the hospital's admins only.

## Live updates

Every open screen updates by itself when anything changes for its hospital (a patient added, vitals or a
token saved, a prescription confirmed, settings changed). The sidebar shows a green **Live** dot.

1. Database triggers (`drizzle/0007_live_notify.sql`) send `NOTIFY dhanvaani` with the hospital and table on every change, from any source, on commit.
2. `src/lib/live/bus.ts` keeps one `LISTEN` connection per server and fans events out.
3. `GET /api/live` streams them to the browser as Server-Sent Events (one-way push over plain HTTP, auto-reconnecting).
4. `src/components/live/live-updates.tsx` re-fetches the page's data (`router.refresh()`), keeping whatever is being typed.

SSE rather than WebSockets: the screens only need server-to-browser pushes, and SSE works through ordinary
proxies and load balancers without a separate socket server. Because the signal comes from Postgres, it
also works with several app servers.
