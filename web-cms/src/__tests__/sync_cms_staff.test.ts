import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../core/firebase', () => ({
  getFirebaseAuth: () => ({
    currentUser: {
      getIdToken: vi.fn().mockResolvedValue('fake-firebase-id-token'),
    },
  }),
  getAppCheckTokenHeader: vi.fn().mockResolvedValue({}),
}));

describe('syncCmsStaffPermissionsToSupabase', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.supabase.co');
    vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'anon-key-test');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('memanggil Edge Function sync-cms-staff hanya dengan targetUid tanpa mengirim role/permissions dari browser', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ synced: true }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { syncCmsStaffPermissionsToSupabase } = await import('../core/supabase');
    await syncCmsStaffPermissionsToSupabase('target-uid-123');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://example.supabase.co/functions/v1/sync-cms-staff');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      apikey: 'anon-key-test',
      Authorization: 'Bearer fake-firebase-id-token',
    });
    expect(JSON.parse(String(init.body))).toEqual({ targetUid: 'target-uid-123' });
  });

  it('melempar error ketika Edge Function mengembalikan status non-OK', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({ error: 'Hanya super_admin yang diizinkan.' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const { syncCmsStaffPermissionsToSupabase } = await import('../core/supabase');
    await expect(syncCmsStaffPermissionsToSupabase('target-uid-123')).rejects.toThrow(
      'Hanya super_admin yang diizinkan.',
    );
  });
});
