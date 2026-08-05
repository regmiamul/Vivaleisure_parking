import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockInvoke = vi.fn();
const mockSetSession = vi.fn();
const mockSignOut = vi.fn();
const mockRpc = vi.fn(() => Promise.resolve({ data: null, error: null }));
const mockMaybeSingle = vi.fn();

vi.mock('../lib/supabase', () => {
  const client = {
    auth: {
      setSession: (...args) => mockSetSession(...args),
      signOut: (...args) => mockSignOut(...args),
      getSession: () => Promise.resolve({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    functions: { invoke: (...args) => mockInvoke(...args) },
    rpc: (...args) => mockRpc(...args),
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: () => mockMaybeSingle() }) }),
    }),
  };
  return {
    default: client,
    supabase: client,
    TABLES: { PROFILES: 'profiles' },
    STORAGE_BUCKETS: {},
    SIGNED_URL_TTL_SECONDS: 3600,
  };
});

const {
  default: authService,
  validatePasswordStrength,
  MIN_PASSWORD_LENGTH,
} = await import('./authService');

const PROFILE_ROW = {
  id: 'user-1',
  email: 'a@example.com',
  name: 'Ann Example',
  username: 'ann',
  role: 'user',
  is_active: true,
  created_at: '2024-01-01T00:00:00Z',
  last_login: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  mockRpc.mockResolvedValue({ data: null, error: null });
});

describe('authService.login', () => {
  it('installs the session the Edge Function returns', async () => {
    mockInvoke.mockResolvedValue({
      data: { session: { access_token: 'access', refresh_token: 'refresh' } },
      error: null,
    });
    mockSetSession.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: PROFILE_ROW, error: null });

    const result = await authService.login('ann', 'CorrectHorse1');

    expect(result.success).toBe(true);
    expect(result.user.username).toBe('ann');
    expect(mockSetSession).toHaveBeenCalledWith({
      access_token: 'access',
      refresh_token: 'refresh',
    });
  });

  it('passes the function’s own message through — including a lockout', async () => {
    mockInvoke.mockResolvedValue({
      data: null,
      error: {
        message: 'Edge Function returned a non-2xx status code',
        context: {
          json: async () => ({ error: 'Too many failed attempts. Try again in 2 minutes.' }),
        },
      },
    });

    const result = await authService.login('ann', 'wrong');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/Too many failed attempts.*2 minutes/);
  });

  // The regression: reporting an unreachable backend as a wrong password sends
  // someone off to reset a password that was correct all along.
  it('reports an unreachable server as a connection problem, not a bad password', async () => {
    mockInvoke.mockResolvedValue({
      data: null,
      error: Object.assign(
        new Error('Failed to send a request to the Edge Function'),
        { name: 'FunctionsFetchError', context: undefined }
      ),
    });

    const result = await authService.login('ann', 'CorrectHorse1');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/cannot reach the server/i);
    expect(result.error).not.toMatch(/password/i);
  });

  it('refuses a blank username or password without calling the server', async () => {
    expect((await authService.login('', 'pw')).success).toBe(false);
    expect((await authService.login('ann', '')).success).toBe(false);
    expect(mockInvoke).not.toHaveBeenCalled();
  });

  it('signs a deactivated account straight back out', async () => {
    mockInvoke.mockResolvedValue({
      data: { session: { access_token: 'a', refresh_token: 'r' } },
      error: null,
    });
    mockSetSession.mockResolvedValue({ data: { user: { id: 'user-1' } }, error: null });
    mockMaybeSingle.mockResolvedValue({
      data: { ...PROFILE_ROW, is_active: false },
      error: null,
    });

    const result = await authService.login('ann', 'CorrectHorse1');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/deactivated/i);
    expect(mockSignOut).toHaveBeenCalled();
  });

  it('signs out an account whose profile is missing', async () => {
    mockInvoke.mockResolvedValue({
      data: { session: { access_token: 'a', refresh_token: 'r' } },
      error: null,
    });
    mockSetSession.mockResolvedValue({ data: { user: { id: 'ghost' } }, error: null });
    mockMaybeSingle.mockResolvedValue({ data: null, error: null });

    const result = await authService.login('ghost', 'CorrectHorse1');

    expect(result.success).toBe(false);
    expect(result.error).toMatch(/no profile/i);
    expect(mockSignOut).toHaveBeenCalled();
  });
});

describe('validatePasswordStrength', () => {
  it('accepts a password meeting every rule', () => {
    expect(validatePasswordStrength('CorrectHorse1')).toBeNull();
  });

  it('names the specific rule that failed', () => {
    // Built from the constant so the test tracks the policy instead of
    // pinning a number that has to be edited whenever the policy moves.
    const tooShort = 'Ab1' + 'x'.repeat(MIN_PASSWORD_LENGTH - 4);
    expect(tooShort).toHaveLength(MIN_PASSWORD_LENGTH - 1);
    expect(validatePasswordStrength(tooShort)).toMatch(
      new RegExp(`at least ${MIN_PASSWORD_LENGTH}`, 'i')
    );

    expect(validatePasswordStrength('alllowercase1')).toMatch(/uppercase/i);
    expect(validatePasswordStrength('ALLUPPERCASE1')).toMatch(/lowercase/i);
    expect(validatePasswordStrength('NoDigitsInHere')).toMatch(/digit/i);
  });

  it('accepts a password of exactly the minimum length', () => {
    const exact = 'Ab1' + 'x'.repeat(MIN_PASSWORD_LENGTH - 3);
    expect(exact).toHaveLength(MIN_PASSWORD_LENGTH);
    expect(validatePasswordStrength(exact)).toBeNull();
  });

  it('rejects anything that is not a string', () => {
    expect(validatePasswordStrength(null)).toBeTruthy();
    expect(validatePasswordStrength(12345678901234)).toBeTruthy();
  });
});
