#!/usr/bin/env node
/**
 * Create Supabase Auth accounts + profiles rows for a list of people.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... \
 *     node scripts/migrate-users.mjs --from-file backup-pre-reset/users.json
 *
 *   --from-file <path> read accounts from a JSON array instead of the database
 *
 * Existing bcrypt hashes cannot be imported into Supabase Auth, so each account
 * gets either an emailed invite (default) or a generated temporary password.
 *
 *   --temp-passwords   issue temp passwords instead of invites and write them
 *                      to migrated-users.csv (mode 0600)
 *   --dry-run          report what would happen, change nothing
 *
 * Invites need SMTP configured under Authentication -> Emails in the Supabase
 * dashboard. Without it, use --temp-passwords.
 *
 * Safe to re-run: accounts that already exist are skipped.
 */
import { createClient } from '@supabase/supabase-js';
import { randomBytes } from 'node:crypto';
import { writeFileSync, chmodSync, readFileSync } from 'node:fs';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const DRY_RUN = process.argv.includes('--dry-run');
const TEMP_PASSWORDS = process.argv.includes('--temp-passwords');

if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
  console.error(
    'Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.\n' +
      'Find them under Project Settings -> API. The service_role key bypasses\n' +
      'RLS — keep it out of the client bundle and out of version control.'
  );
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

/**
 * Temporary password: 20 URL-safe characters, comfortably over 100 bits of
 * entropy. base64url output is random, so it may happen to contain no digit or
 * no uppercase letter; one of each is appended so it always satisfies the same
 * policy validatePasswordStrength() enforces in the app.
 */
function tempPassword() {
  const body = randomBytes(15).toString('base64url');
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const pick = (set) => set[randomBytes(1)[0] % set.length];
  return `${body}${pick(upper)}${pick(lower)}${pick(digits)}`;
}

/**
 * Accounts are keyed by username. Supabase Auth still needs an email to attach
 * the password to, so one is synthesised on the reserved `.invalid` TLD when
 * there is no real mailbox — see supabase/functions/admin-users/index.ts.
 */
const INTERNAL_EMAIL_DOMAIN =
  process.env.INTERNAL_EMAIL_DOMAIN ?? 'parking.invalid';

function usernameFor(user) {
  const raw = user.username || String(user.email || '').split('@')[0];
  return raw.toLowerCase().trim().replace(/[^a-z0-9._-]/g, '');
}

/** A real address if one was given, otherwise the internal form. */
function emailFor(user, username) {
  const supplied = String(user.email || '').toLowerCase().trim();
  const isPlaceholder =
    !supplied ||
    !supplied.includes('@') ||
    supplied.endsWith(`@${INTERNAL_EMAIL_DOMAIN}`);
  return isPlaceholder ? `${username}@${INTERNAL_EMAIL_DOMAIN}` : supplied;
}

async function findExistingAuthUser(email) {
  // listUsers is paginated; walk it rather than assuming page 1 covers everyone.
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const hit = data.users.find(
      (u) => u.email?.toLowerCase() === email.toLowerCase()
    );
    if (hit) return hit;
    if (data.users.length < 200) return null;
  }
  return null;
}

/**
 * Where the account list comes from.
 *
 * The reset migration drops the old `users` table, so on a fresh install the
 * source is the JSON snapshot taken beforehand. Pass `--from-file <path>`, or
 * leave it out and the script falls back to reading a `users` table if one is
 * still present.
 */
async function readSourceUsers() {
  const fileFlagIndex = process.argv.indexOf('--from-file');
  if (fileFlagIndex !== -1) {
    const path = process.argv[fileFlagIndex + 1];
    if (!path) throw new Error('--from-file needs a path');
    const rows = JSON.parse(readFileSync(path, 'utf8'));
    if (!Array.isArray(rows)) throw new Error(`${path} is not a JSON array`);
    return { source: path, users: rows };
  }

  for (const table of ['users_legacy', 'users']) {
    const { data, error } = await admin
      .from(table)
      .select('id, email, name, username, role, is_active, created_at')
      .order('created_at', { ascending: true });

    if (!error) return { source: `public.${table}`, users: data ?? [] };
    // 42P01 = undefined_table; anything else is a real problem.
    if (error.code !== '42P01' && !/does not exist/i.test(error.message)) {
      throw new Error(`Could not read public.${table}: ${error.message}`);
    }
  }
  return null;
}

async function main() {
  const source = await readSourceUsers();

  if (!source) {
    console.error(
      'No account source found.\n' +
        'Pass --from-file backup-pre-reset/users.json, or point SUPABASE_URL at\n' +
        'a project that still has a public.users table.'
    );
    process.exit(1);
  }

  const legacyUsers = source.users;
  console.log(`Reading accounts from ${source.source}.`);

  if (!legacyUsers?.length) {
    console.log('No accounts in the source. Nothing to do.');
    return;
  }

  console.log(
    `${legacyUsers.length} account(s) to create. Mode: ${
      DRY_RUN ? 'dry run' : TEMP_PASSWORDS ? 'temporary passwords' : 'email invites'
    }\n`
  );

  const issued = [];
  let created = 0;
  let skipped = 0;
  let failed = 0;

  for (const user of legacyUsers) {
    const username = usernameFor(user);
    if (!username) {
      console.warn(`  ! skipping ${user.name ?? user.id}: no usable username`);
      failed++;
      continue;
    }
    const email = emailFor(user, username);
    const label = `${user.name || '(no name)'} (${username})`;

    if (DRY_RUN) {
      console.log(`  would create ${label} as ${user.role || 'user'}`);
      continue;
    }

    try {
      let authUser = await findExistingAuthUser(email);

      if (authUser) {
        console.log(`  = ${label} already has an auth account`);
        skipped++;
      } else if (TEMP_PASSWORDS) {
        const password = tempPassword();
        const { data, error: createError } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { name: user.name },
        });
        if (createError) throw createError;
        authUser = data.user;
        issued.push({ username, name: user.name, password });
        created++;
        console.log(`  + ${label}`);
      } else {
        const { data, error: inviteError } =
          await admin.auth.admin.inviteUserByEmail(email, {
            data: { name: user.name },
          });
        if (inviteError) throw inviteError;
        authUser = data.user;
        created++;
        console.log(`  + ${label} (invite sent)`);
      }

      // Profile row. upsert keeps the script re-runnable.
      const { error: profileError } = await admin.from('profiles').upsert(
        {
          id: authUser.id,
          email,
          name: user.name || email,
          username,
          role: user.role === 'admin' ? 'admin' : 'user',
          is_active: user.is_active !== false,
          created_at: user.created_at || new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
      if (profileError) throw profileError;
    } catch (err) {
      failed++;
      console.error(`  ! ${label}: ${err.message}`);
    }
  }

  if (issued.length) {
    const csv = [
      'name,username,temporary_password',
      ...issued.map(
        (r) => `"${(r.name || '').replace(/"/g, '""')}","${r.username}","${r.password}"`
      ),
    ].join('\n');
    writeFileSync('migrated-users.csv', csv + '\n', { mode: 0o600 });
    chmodSync('migrated-users.csv', 0o600);
    console.log(
      '\nTemporary passwords written to migrated-users.csv (mode 0600).\n' +
        'Distribute them over a channel you trust, tell everyone to change their\n' +
        'password at first login, then delete the file. It is already gitignored.'
    );
  }

  console.log(
    `\nDone. created ${created}, skipped ${skipped}, failed ${failed}.` +
      (DRY_RUN ? ' (dry run — nothing was written)' : '')
  );
  console.log('Next: sign in as an admin and confirm the account list.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
