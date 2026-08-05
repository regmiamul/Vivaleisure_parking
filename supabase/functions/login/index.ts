// =============================================================================
// login — username-or-email sign-in with per-account lockout
//
// Why this is a function rather than a client-side call:
//
// Staff sign in with a username, but Supabase Auth authenticates by email, so
// something has to map one to the other. Exposing that mapping as an RPC would
// let anyone confirm which usernames exist and read the matching address. Here
// the lookup happens with the service_role key and the email never leaves the
// server unless the password was correct.
//
// It also gives us somewhere to enforce a lockout. Supabase's own rate limit is
// per IP; every request from this function shares one, so the count is kept per
// account in public.login_attempts instead.
//
// Deploy: supabase functions deploy login --no-verify-jwt
//         (--no-verify-jwt is required: callers have no JWT yet.)
// =============================================================================
import { createClient } from 'jsr:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;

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
 * One message for every failure mode. A distinct "no such user" would hand an
 * attacker a username oracle, which is the thing this function exists to avoid.
 */
const GENERIC_FAILURE = 'Incorrect username or password.';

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

  let body: { identifier?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400, origin);
  }

  const identifier = String(body.identifier ?? '').trim().toLowerCase();
  const password = String(body.password ?? '');

  if (!identifier || !password) {
    return json({ error: 'Enter your username and password' }, 400, origin);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // --- Lockout check ---------------------------------------------------------
  const { data: throttle } = await admin.rpc('check_login_throttle', {
    p_identifier: identifier,
  });
  const throttleRow = Array.isArray(throttle) ? throttle[0] : throttle;

  if (throttleRow?.locked) {
    const minutes = Math.ceil((throttleRow.retry_after_seconds ?? 60) / 60);
    return json(
      {
        error: `Too many failed attempts. Try again in ${minutes} minute${
          minutes === 1 ? '' : 's'
        }.`,
      },
      429,
      origin
    );
  }

  const fail = async () => {
    await admin.rpc('record_login_attempt', {
      p_identifier: identifier,
      p_success: false,
    });
    return json({ error: GENERIC_FAILURE }, 401, origin);
  };

  // --- Resolve username -> email --------------------------------------------
  let email: string | null = null;
  let isActive = false;

  if (identifier.includes('@')) {
    const { data } = await admin
      .from('profiles')
      .select('email, is_active')
      .ilike('email', identifier)
      .maybeSingle();
    email = data?.email ?? null;
    isActive = data?.is_active ?? false;
  } else {
    const { data } = await admin
      .from('profiles')
      .select('email, is_active')
      .ilike('username', identifier)
      .maybeSingle();
    email = data?.email ?? null;
    isActive = data?.is_active ?? false;
  }

  if (!email) {
    // Still spend a password verification against a throwaway address so the
    // response time doesn't reveal whether the account exists.
    const anonClient = createClient(SUPABASE_URL, ANON_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    await anonClient.auth
      .signInWithPassword({
        email: 'timing-equaliser@invalid.local',
        password,
      })
      .catch(() => {});
    return fail();
  }

  if (!isActive) {
    await admin.rpc('record_login_attempt', {
      p_identifier: identifier,
      p_success: false,
    });
    return json({ error: 'This account has been deactivated.' }, 403, origin);
  }

  // --- Verify the password ---------------------------------------------------
  const anonClient = createClient(SUPABASE_URL, ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: signIn, error: signInError } =
    await anonClient.auth.signInWithPassword({ email, password });

  if (signInError || !signIn.session) {
    return fail();
  }

  await admin.rpc('record_login_attempt', {
    p_identifier: identifier,
    p_success: true,
  });

  // The client hands these to supabase.auth.setSession(), after which it holds
  // a normal Supabase session and talks to PostgREST directly.
  return json(
    {
      session: {
        access_token: signIn.session.access_token,
        refresh_token: signIn.session.refresh_token,
      },
    },
    200,
    origin
  );
});
