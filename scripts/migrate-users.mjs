#!/usr/bin/env node
/**
 * Create Supabase Auth accounts + profiles rows for every user in the legacy
 * `users` table.
 *
 *   SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/migrate-users.mjs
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
import { writeFileSync, chmodSync } from 'node:fs';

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

/** Temporary password: 18 URL-safe chars, ~107 bits of entropy. */
function tempPassword() {
  return randomBytes(18).toString('base64url');
}

function usernameFor(user) {
  const raw = user.username || String(user.email || '').split('@')[0];
  return raw.toLowerCase().trim();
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
 * Read the legacy accounts.
 *
 * 0000_rename_legacy.sql renames `users` to `users_legacy`, and this script is
 * meant to run after it — but try both, so it also works if someone runs it
 * before the rename.
 */
async function readLegacyUsers() {
  for (const table of ['users_legacy', 'users']) {
    const { data, error } = await admin
      .from(table)
      .select('id, email, name, username, role, is_active, created_at')
      .order('created_at', { ascending: true });

    if (!error) return { table, users: data ?? [] };
    // 42P01 = undefined_table; anything else is a real problem.
    if (error.code !== '42P01' && !/does not exist/i.test(error.message)) {
      throw new Error(`Could not read public.${table}: ${error.message}`);
    }
  }
  return null;
}

async function main() {
  const legacy = await readLegacyUsers();

  if (!legacy) {
    console.error(
      'Found neither public.users_legacy nor public.users.\n' +
        'Run supabase/migrations/0000_rename_legacy.sql first, or check that\n' +
        'SUPABASE_URL points at the right project.'
    );
    process.exit(1);
  }

  const legacyUsers = legacy.users;
  console.log(`Reading from public.${legacy.table}.`);

  if (!legacyUsers?.length) {
    console.log('No legacy users found. Nothing to do.');
    return;
  }

  console.log(
    `${legacyUsers.length} legacy user(s). Mode: ${
      DRY_RUN ? 'dry run' : TEMP_PASSWORDS ? 'temporary passwords' : 'email invites'
    }\n`
  );

  const issued = [];
  let created = 0;
  let skipped = 0;
  let failed = 0;

  for (const user of legacyUsers) {
    const email = String(user.email || '').toLowerCase().trim();
    if (!email) {
      console.warn(`  ! skipping user ${user.id}: no email`);
      failed++;
      continue;
    }

    const label = `${user.name || '(no name)'} <${email}>`;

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
        issued.push({ email, name: user.name, password });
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
          username: usernameFor(user),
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
      'name,email,temporary_password',
      ...issued.map(
        (r) => `"${(r.name || '').replace(/"/g, '""')}","${r.email}","${r.password}"`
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
  console.log('Next: run supabase/migrations/0002_migrate_legacy_data.sql.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
