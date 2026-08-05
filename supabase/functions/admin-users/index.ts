// =============================================================================
// admin-users — privileged user management
//
// Creating and deleting accounts needs the service_role key, which must never
// reach the browser. The client calls this function with its own JWT; the
// function verifies the caller is an active admin before doing anything.
//
// Deploy:  supabase functions deploy admin-users
// Secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SUPABASE_ANON_KEY are
//          injected automatically by the platform.
// =============================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

// Comma-separated list of allowed browser origins, e.g.
//   supabase secrets set ALLOWED_ORIGINS="https://parking.vivaleisure.group"
const ALLOWED_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

/**
 * Match an origin against the allow-list.
 *
 * Entries are exact origins, except that a leading `*` in the hostname is a
 * wildcard for one label — `https://*--vivaparking.netlify.app` matches the
 * per-PR deploy previews, which get a fresh subdomain each time and would
 * otherwise need the secret updating on every pull request. The wildcard
 * cannot span a dot, so it stays scoped to that one site.
 */
function isAllowedOrigin(origin: string): boolean {
  return ALLOWED_ORIGINS.some((pattern) => {
    if (pattern === origin) return true;
    if (!pattern.includes('*')) return false;

    const escaped = pattern
      .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')  // escape regex metacharacters
      .replace(/\\\*/g, '[^.]+');               // then re-open the wildcard
    return new RegExp(`^${escaped}$`).test(origin);
  });
}

function corsHeaders(
  origin: string | null,
  requestedHeaders?: string | null
): Record<string, string> {
  const allowed =
    origin && (ALLOWED_ORIGINS.length === 0 || isAllowedOrigin(origin))
      ? origin
      : (ALLOWED_ORIGINS[0] ?? '');

  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Headers':
      // Reflect what the browser asked for. supabase-js sends x-client-info and
      // may add more over time; a hand-written list silently breaks the client
      // when it does, and the failure looks like a network outage rather than a
      // CORS rejection.
      requestedHeaders?.trim() ||
      'authorization, content-type, apikey, x-client-info, x-supabase-api-version',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function json(body: unknown, status: number, origin: string | null) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(origin), 'Content-Type': 'application/json' },
  });
}

/**
 * Accounts are identified by username, not email.
 *
 * Supabase Auth requires an email to hang a password on, but staff here sign in
 * with a username and there is no mailbox behind it. So when no email is given
 * we synthesise one from the username using a reserved TLD — `.invalid` is set
 * aside by RFC 2606 precisely so it can never resolve, which makes it obvious
 * the address is an internal key rather than a contact detail.
 *
 * Consequence worth knowing: there is no self-service password reset, because
 * there is nowhere to send it. An admin resets passwords from the Users screen.
 */
const INTERNAL_EMAIL_DOMAIN =
  Deno.env.get('INTERNAL_EMAIL_DOMAIN') ?? 'parking.invalid';

const USERNAME_PATTERN = /^[a-z0-9](?:[a-z0-9._-]{1,30}[a-z0-9])$/;

function internalEmailFor(username: string) {
  return `${username}@${INTERNAL_EMAIL_DOMAIN}`;
}

const MIN_PASSWORD_LENGTH = 12;

function validatePassword(password: unknown): string | null {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters`;
  }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) {
    return 'Password must contain a lowercase letter, an uppercase letter and a digit';
  }
  return null;
}

Deno.serve(async (req) => {
  const origin = req.headers.get('Origin');

  if (req.method === 'OPTIONS') {
    return new Response(null, {
      status: 204,
      headers: corsHeaders(origin, req.headers.get('Access-Control-Request-Headers')),
    });
  }
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405, origin);
  }

  const authHeader = req.headers.get('Authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    return json({ error: 'Missing bearer token' }, 401, origin);
  }

  // Caller-scoped client: resolves the JWT to a user and is subject to RLS.
  const caller = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const {
    data: { user: callerUser },
    error: callerError,
  } = await caller.auth.getUser();

  if (callerError || !callerUser) {
    return json({ error: 'Invalid session' }, 401, origin);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: callerProfile } = await admin
    .from('profiles')
    .select('role, is_active')
    .eq('id', callerUser.id)
    .single();

  if (!callerProfile?.is_active || callerProfile.role !== 'admin') {
    return json({ error: 'Admin access required' }, 403, origin);
  }

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400, origin);
  }

  const action = String(payload.action ?? '');

  try {
    switch (action) {
      // -----------------------------------------------------------------------
      case 'create': {
        const name = String(payload.name ?? '').trim();
        const role = payload.role === 'admin' ? 'admin' : 'user';
        const username = String(payload.username ?? '').toLowerCase().trim();

        if (!name) {
          return json({ error: 'A name is required' }, 400, origin);
        }
        if (!USERNAME_PATTERN.test(username)) {
          return json(
            {
              error:
                'Username must be 3–32 characters: lowercase letters, digits, ' +
                'dot, dash or underscore, starting and ending with a letter or digit',
            },
            400,
            origin
          );
        }

        // Email is optional. Supplied only when there is a real mailbox worth
        // recording; otherwise the internal form is used.
        const suppliedEmail = String(payload.email ?? '').toLowerCase().trim();
        if (suppliedEmail && !suppliedEmail.includes('@')) {
          return json({ error: 'That email address is not valid' }, 400, origin);
        }
        const email = suppliedEmail || internalEmailFor(username);

        const passwordError = validatePassword(payload.password);
        if (passwordError) {
          return json({ error: passwordError }, 400, origin);
        }

        const { data: created, error: createError } = await admin.auth.admin.createUser({
          email,
          password: payload.password as string,
          email_confirm: true,
          user_metadata: { name },
        });
        if (createError) {
          return json({ error: createError.message }, 400, origin);
        }

        const { data: profile, error: profileError } = await admin
          .from('profiles')
          .insert({ id: created.user.id, email, name, username, role, is_active: true })
          .select()
          .single();

        if (profileError) {
          // Roll the auth user back so a failed insert doesn't strand an
          // account that can log in but has no profile.
          await admin.auth.admin.deleteUser(created.user.id);
          const conflict = profileError.code === '23505';
          return json(
            { error: conflict ? 'That username is already taken' : profileError.message },
            400,
            origin
          );
        }

        return json({ profile }, 200, origin);
      }

      // -----------------------------------------------------------------------
      case 'delete': {
        const userId = String(payload.userId ?? '');
        if (!userId) return json({ error: 'userId is required' }, 400, origin);
        if (userId === callerUser.id) {
          return json({ error: 'You cannot delete your own account' }, 400, origin);
        }

        // Deleting the profile cascades to tickets and reimbursements, and the
        // last-admin trigger fires here.
        const { error: profileError } = await admin
          .from('profiles')
          .delete()
          .eq('id', userId);
        if (profileError) return json({ error: profileError.message }, 400, origin);

        const { error: authError } = await admin.auth.admin.deleteUser(userId);
        if (authError) return json({ error: authError.message }, 400, origin);

        return json({ ok: true }, 200, origin);
      }

      // -----------------------------------------------------------------------
      case 'set_password': {
        const userId = String(payload.userId ?? '');
        if (!userId) return json({ error: 'userId is required' }, 400, origin);

        const passwordError = validatePassword(payload.password);
        if (passwordError) return json({ error: passwordError }, 400, origin);

        const { error } = await admin.auth.admin.updateUserById(userId, {
          password: payload.password as string,
        });
        if (error) return json({ error: error.message }, 400, origin);

        return json({ ok: true }, 200, origin);
      }

      // -----------------------------------------------------------------------
      case 'set_active': {
        const userId = String(payload.userId ?? '');
        const isActive = payload.isActive === true;
        if (!userId) return json({ error: 'userId is required' }, 400, origin);
        if (userId === callerUser.id && !isActive) {
          return json({ error: 'You cannot deactivate your own account' }, 400, origin);
        }

        const { data, error } = await admin
          .from('profiles')
          .update({ is_active: isActive })
          .eq('id', userId)
          .select()
          .single();
        if (error) return json({ error: error.message }, 400, origin);

        // A JWT already in the wild stays cryptographically valid until it
        // expires, so deactivation cannot rely on revoking it here — there is
        // no admin API that signs a user out by id. Instead every RLS policy
        // goes through public.is_active_user(), which re-reads the flag on each
        // request, so the existing token can no longer read or write anything.
        // Banning the auth user as well stops it being refreshed into a new one.
        if (!isActive) {
          const { error: banError } = await admin.auth.admin.updateUserById(userId, {
            ban_duration: '876000h', // ~100 years; lifted on reactivation
          });
          if (banError) {
            console.error('Could not ban the auth user:', banError.message);
          }
        } else {
          await admin.auth.admin
            .updateUserById(userId, { ban_duration: 'none' })
            .catch(() => {});
        }

        return json({ profile: data }, 200, origin);
      }

      // -----------------------------------------------------------------------
      case 'set_role': {
        const userId = String(payload.userId ?? '');
        const role = payload.role === 'admin' ? 'admin' : 'user';
        if (!userId) return json({ error: 'userId is required' }, 400, origin);
        if (userId === callerUser.id && role !== 'admin') {
          return json({ error: 'You cannot remove your own admin role' }, 400, origin);
        }

        const { data, error } = await admin
          .from('profiles')
          .update({ role })
          .eq('id', userId)
          .select()
          .single();
        if (error) return json({ error: error.message }, 400, origin);

        return json({ profile: data }, 200, origin);
      }

      default:
        return json({ error: `Unknown action: ${action}` }, 400, origin);
    }
  } catch (err) {
    console.error('admin-users failed:', err);
    // Don't echo internal errors back to the browser.
    return json({ error: 'Request failed' }, 500, origin);
  }
});
