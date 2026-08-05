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

```bash
supabase link --project-ref YOUR_PROJECT_REF
supabase db push
```

Two migrations run, in order:

| File | What it does |
| --- | --- |
| `20260805000000_reset_legacy_schema.sql` | **Destructive.** Drops the pre-rewrite `users`, `tickets` and `reimbursements` tables. A no-op on a fresh project. |
| `20260805000100_initial_schema.sql` | Creates the new tables, enables RLS with a policy per operation, adds the reimbursement functions, and creates the three storage buckets as **private**. |

The reset step exists because several table names are reused with different
columns. Without it, `create table if not exists` matches the old table and
silently skips creating the new one, leaving the app pointed at columns that no
longer mean what it thinks.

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

### 3. Accounts

**Sign-in is by username. Email is optional and never used to authenticate.**

Supabase Auth needs an email to attach a password to, so accounts without a real
mailbox get a synthetic one on the reserved `.invalid` TLD (RFC 2606, which can
never resolve) — `jsmith@parking.invalid`. Nobody sees or types it. Override the
domain with the `INTERNAL_EMAIL_DOMAIN` secret on the `admin-users` function.

The trade-off: **there is no self-service password reset**, because there is
nowhere to send one. An admin resets passwords from the Users screen instead.
Add a real email to a profile if you want that person to have one on record; it
still is not used for signing in.

Accounts can be created in bulk from a JSON array of
`{ username, name, role, is_active }` (`email` optional):

```bash
SUPABASE_URL=https://your-project.supabase.co \
SUPABASE_SERVICE_ROLE_KEY=<service_role key> \
node scripts/migrate-users.mjs --from-file people.json --dry-run
```

```json
[
  { "username": "jsmith", "name": "J Smith", "role": "user" },
  { "username": "admin",  "name": "Admin",   "role": "admin" }
]
```

Drop `--dry-run` to apply. Use `--temp-passwords` to generate passwords and write them to
`migrated-users.csv` (mode 0600, gitignored) — distribute that over a channel
you trust, then delete it. The default invite-by-email mode only works for
accounts that have a real address and SMTP configured under
**Authentication → Emails**.

Or create one by hand — a user in **Authentication → Users**, then:

```sql
insert into public.profiles (id, email, name, username, role)
values (
  '<the uuid from Authentication -> Users>',
  'admin@parking.invalid',
  'Admin',
  'admin',
  'admin'
);
```

A trigger refuses to demote, deactivate or delete the last active admin, so the
account cannot lock everyone out by accident.

### 4. Storage

`db push` creates the three buckets private. If you are replacing an older
deployment, delete its buckets afterwards — the previous `ticket-images` was
public, meaning every receipt image was readable by anyone holding the URL, and
`eimbursement-pdfs` was a misspelling of `reimbursement-pdfs`.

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
  migrations/   schema, RLS, workflow functions
  functions/    login, admin-users
scripts/        bulk account creation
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
