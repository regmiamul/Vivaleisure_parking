# Vivaleisure Parking

Staff photograph parking receipts on their phone, the app reads the date and
amount off them, and at the end of a period it bundles them into a reimbursement
claim with a PDF and a spreadsheet.

React + Vite on the front end, Supabase (Postgres, Auth, Storage, Edge
Functions) on the back.

---

## Running it locally

```bash
npm install
cp .env.example .env.local   # then fill in the two values
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on http://localhost:5173 |
| `npm run build` | Production build into `build/` |
| `npm run preview` | Serve the production build locally |
| `npm test` | Run the test suite once |
| `npm run test:watch` | Tests in watch mode |
| `npm run lint` | ESLint |
| `npm run check` | Lint, test and build — run before deploying |

`VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are compiled into the bundle
and are public by design. Row Level Security is what protects the data. The
**service_role key must never be committed or put in a `VITE_` variable** — it
bypasses RLS completely.

---

## Setting up Supabase

### 1. Schema

Run `supabase/migrations/0001_initial_schema.sql` in the SQL editor. It creates
the tables, enables RLS with a policy per operation, adds the reimbursement
functions, and creates the three storage buckets as **private**.

### 2. Edge Functions

```bash
supabase functions deploy login --no-verify-jwt
supabase functions deploy admin-users
supabase secrets set ALLOWED_ORIGINS="https://your-site.example"
```

`login` runs without JWT verification on purpose — callers do not have a token
yet. `admin-users` requires one and checks the caller is an admin.

> **Check the auth rate limit before you go live.** Because sign-in goes through
> an Edge Function, every attempt reaches Supabase Auth from that function's IP
> rather than the user's. Supabase's default is 30 token requests per 5 minutes
> per IP, which is now a limit on the whole organisation rather than per person.
> That is ample for a team of a few dozen; if you are larger, raise it under
> **Authentication → Rate Limits**. The per-account lockout in
> `public.login_attempts` is what actually stops brute force, and it is
> unaffected.

### 3. The first admin

Create a user in **Authentication → Users**, then insert their profile:

```sql
insert into public.profiles (id, email, name, username, role)
values (
  '<the uuid from Authentication -> Users>',
  'admin@vivaleisure.group',
  'Admin',
  'admin',
  'admin'
);
```

A trigger refuses to demote, deactivate or delete the last active admin, so this
account cannot lock everyone out by accident.

---

## Migrating an existing deployment

The old version stored its own bcrypt hashes in a `users` table. Those cannot be
imported into Supabase Auth, so everyone needs a new password once.

```bash
# 1. Schema
#    run supabase/migrations/0001_initial_schema.sql

# 2. Accounts (invites by default; --temp-passwords if SMTP isn't configured)
SUPABASE_URL=https://your-project.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=<service_role key> \
node scripts/migrate-users.mjs --dry-run     # check first
node scripts/migrate-users.mjs

# 3. Receipts and claims
#    run supabase/migrations/0002_migrate_legacy_data.sql
```

Step 3 refuses to run until every legacy user has a profile, so nobody's
receipts get orphaned. Old tables are renamed to `*_legacy` rather than dropped;
the drop statements are commented at the bottom of the file for once you have
verified the result.

With `--temp-passwords` the script writes `migrated-users.csv` (mode 0600).
Distribute it over a channel you trust, then delete it. It is gitignored.

### Storage

The legacy buckets were public and one was misspelled `eimbursement-pdfs`. The
new schema creates correctly-named private buckets. Copy the old objects across
with the Supabase CLI or the dashboard, then delete the old buckets — while they
exist and are public, every receipt image is readable by anyone with the URL.

---

## How it fits together

```
src/
  lib/          supabase client, money (integer cents), row mappers, logging
  services/     auth, tickets, reimbursements — all return {success, ...}
  hooks/        useAuth, useTickets, useOnlineStatus
  features/     one folder per screen
  components/   Modal, Toast, ErrorBoundary
  utils/        OCR parsing, dates, image resizing, PDF and Excel
  offline/      IndexedDB outbox for receipts captured with no signal
supabase/
  migrations/   schema and data migration
  functions/    login, admin-users
scripts/        one-off migration tooling
```

A few conventions worth knowing before changing anything:

- **Money is integer cents** everywhere except the UI edge. `parseAmount` and
  `formatCents` in `lib/money.js` are the only conversions.
- **Dates are ISO `YYYY-MM-DD`** internally; `DD/MM/YY` is display only. Date
  arithmetic uses `Date.UTC` so it doesn't shift a day in Australian timezones.
- **Rows are mapped once**, in `lib/mappers.js`. Nothing outside a service
  should see `snake_case`.
- **RLS is the security boundary.** `isAdmin()` in the client decides what to
  render; the database decides what is allowed.

---

## Security model

Authentication is Supabase Auth, so passwords are verified server-side and the
session is a JWT. Sign-in goes through the `login` Edge Function, which maps a
username to an email without exposing that mapping, and applies a per-account
lockout after five failed attempts.

Every table has RLS enabled with an explicit policy per operation. A user can
only reach their own receipts and claims; admins can see everything. `role` and
`is_active` are pinned by a trigger, so a user cannot promote themselves even
with a crafted request.

`is_finalized` on a receipt is what stops the same parking being claimed twice,
so it is not writable by an ordinary update — only the reimbursement functions
can change it, and they authorise themselves with a transaction-local flag that
cannot be set over the REST API. Finalizing takes row locks, so two concurrent
submissions cannot both claim the same receipts.

Storage buckets are private. The client mints one-hour signed URLs on demand
rather than storing permanent public links.

---

## Testing

```bash
npm test
```

The suite covers the two places where a silent bug costs money: `utils/ocr.js`
(reading amounts and dates off a receipt) and `lib/money.js` (cent conversion
and rounding). `utils/dateUtils.js` is covered for timezone and calendar edge
cases.

The OCR tests include explicit regressions for a previous bug where a leading
`3` or `5` was treated as a misread `$` and stripped — turning a real `$35.00`
receipt into `$5.00`. If you touch the amount parser, those cases must keep
passing.
