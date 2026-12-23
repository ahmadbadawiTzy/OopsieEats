import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { isSafeCmsStoragePath, isSignedUrlExpired } from '../core/supabase';
import { CmsAuthError, FirebaseCmsDataService } from '../services/cmsRepository';
import { CmsUserRecord } from '../types/models';

// In-memory Firestore & Auth store untuk menguji FirebaseCmsDataService secara deterministik
const mockFirestoreStore = new Map<string, Record<string, unknown>>();
let mockAuthCurrentUser: { uid: string; email: string; emailVerified: boolean; getIdTokenResult: () => Promise<{authTime:string; signInSecondFactor: string | null}>; getIdToken: () => Promise<string> } | null = null;
let mockSecondFactor: string | null = 'totp';
let mockSimulateNetworkError = false;

vi.mock('firebase/auth', () => ({
  inMemoryPersistence: {},
  browserSessionPersistence: { type: 'SESSION' },
  browserPopupRedirectResolver: { type: 'popupRedirectResolver' },
  initializeAuth: vi.fn(() => ({
    languageCode: 'id',
    authStateReady: vi.fn(async () => undefined),
    get currentUser() {
      return mockAuthCurrentUser;
    },
    onAuthStateChanged: (cb: (u: unknown) => void) => {
      cb(mockAuthCurrentUser);
      return () => {};
    },
  })),
  onAuthStateChanged: vi.fn((_auth: unknown, cb: (u: unknown) => void) => {
    cb(mockAuthCurrentUser);
    return () => {};
  }),
  onIdTokenChanged: vi.fn((_auth: unknown, cb: (u: unknown) => void) => {
    cb(mockAuthCurrentUser);
    return () => {};
  }),
  signInWithEmailAndPassword: vi.fn(async (_auth: unknown, email: string) => {
    for (const [key, val] of mockFirestoreStore.entries()) {
      if (key.startsWith('users/') && String(val.email).toLowerCase() === email.toLowerCase()) {
        const uid = key.replace('users/', '');
        mockAuthCurrentUser = {
          uid,
          emailVerified: true,
          getIdTokenResult: async () => ({
            authTime: new Date().toISOString(),
            expirationTime: new Date(Date.now() + 3600_000).toISOString(),
            signInSecondFactor: mockSecondFactor,
          }),
          email: String(val.email),
          getIdToken: async () => `mock-firebase-jwt-${uid}`,
        };
        return { user: mockAuthCurrentUser };
      }
    }
    throw new Error('Firebase: Error (auth/invalid-credential).');
  }),
  signOut: vi.fn(async () => {
    mockAuthCurrentUser = null;
  }),
  GoogleAuthProvider: vi.fn(() => ({
    setCustomParameters: vi.fn(),
  })),
  signInWithPopup: vi.fn(),
  reauthenticateWithPopup: vi.fn(),
  getAdditionalUserInfo: vi.fn(() => ({ isNewUser: false })),
  deleteUser: vi.fn(async () => undefined),
  sendEmailVerification: vi.fn(async () => undefined),
  sendPasswordResetEmail: vi.fn(async () => undefined),
  EmailAuthProvider: { credential: vi.fn((email: string, password: string) => ({ email, password })) },
  reauthenticateWithCredential: vi.fn(async () => undefined),
  updatePassword: vi.fn(async () => undefined),
  getMultiFactorResolver: vi.fn(),
  multiFactor: vi.fn(() => ({ enrolledFactors: [] })),
  TotpMultiFactorGenerator: {
    FACTOR_ID: 'totp',
    assertionForSignIn: vi.fn(),
    assertionForEnrollment: vi.fn(),
    generateSecret: vi.fn(),
  },
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn((_db: unknown, name: string) => ({ __col: name })),
  doc: vi.fn((_db: unknown, col: string, id: string) => ({ __path: `${col}/${id}`, id })),
  documentId: vi.fn(() => '__name__'),
  Timestamp: { fromMillis: vi.fn((value: number) => new Date(value)) },
  where: vi.fn(() => ({})),
  query: vi.fn((colRef: { __col: string }) => colRef),
  orderBy: vi.fn(() => ({})),
  limit: vi.fn(() => ({})),
  serverTimestamp: vi.fn(() => new Date().toISOString()),
  getDoc: vi.fn(async (ref: { __path: string; id: string }) => {
    if (mockSimulateNetworkError) throw new Error('Network failure: Firestore unreachable');
    const data = mockFirestoreStore.get(ref.__path);
    return {
      id: ref.id,
      exists: () => Boolean(data),
      data: () => data,
    };
  }),
  getDocFromServer: vi.fn(async (ref: { __path: string; id: string }) => {
    if (mockSimulateNetworkError) throw new Error('Network failure: Firestore unreachable');
    const data = mockFirestoreStore.get(ref.__path);
    return {
      id: ref.id,
      exists: () => Boolean(data),
      data: () => data,
    };
  }),
  getDocs: vi.fn(async (colRef: { __col: string }) => {
    if (mockSimulateNetworkError) throw new Error('Network failure: Firestore unreachable');
    const docs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
    for (const [k, v] of mockFirestoreStore.entries()) {
      if (k.startsWith(`${colRef.__col}/`)) {
        docs.push({ id: k.slice(colRef.__col.length + 1), data: () => v });
      }
    }
    return { docs, size: docs.length };
  }),
  setDoc: vi.fn(async (ref: { __path: string }, payload: Record<string, unknown>, opts?: { merge?: boolean }) => {
    if (mockSimulateNetworkError) throw new Error('Network failure: Firestore write failed');
    const prev = opts?.merge ? mockFirestoreStore.get(ref.__path) ?? {} : {};
    mockFirestoreStore.set(ref.__path, { ...prev, ...payload });
  }),
  updateDoc: vi.fn(async (ref: { __path: string }, payload: Record<string, unknown>) => {
    if (mockSimulateNetworkError) throw new Error('Network failure: Firestore update failed');
    const prev = mockFirestoreStore.get(ref.__path);
    if (!prev) throw new Error('NOT_FOUND');
    mockFirestoreStore.set(ref.__path, { ...prev, ...payload });
  }),
  writeBatch: vi.fn(() => {
    const writes = new Map<string, Record<string, unknown>>();
    return {
      update: (ref: {__path: string}, fields: Record<string, unknown>) =>
        writes.set(ref.__path, { ...mockFirestoreStore.get(ref.__path), ...fields }),
      set: (ref: {__path: string}, fields: Record<string, unknown>) => writes.set(ref.__path, fields),
      commit: async () => { for (const [key, value] of writes) mockFirestoreStore.set(key, value); },
    };
  }),
  deleteDoc: vi.fn(async (ref: { __path: string }) => {
    if (mockSimulateNetworkError) throw new Error('Network failure: Firestore delete failed');
    mockFirestoreStore.delete(ref.__path);
  }),
}));

const mockStorageFiles = new Set<string>();
let mockSignCounter = 0;

vi.hoisted(() => {
  vi.stubEnv('VITE_SUPABASE_URL', 'https://rnfvudxqcwcwilcyicow.supabase.co');
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key');
});

function mockSignedUrl(path: string, expiresIn: number): string {
  mockSignCounter++;
  return `https://rnfvudxqcwcwilcyicow.supabase.co/storage/v1/object/sign/food-history-images/${path}?token=signed-${mockSignCounter}&exp=${expiresIn}`;
}

function jsonRes(body: unknown, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

// Emulasi Edge Function `cms-media-access` (semua operasi Storage CMS lewat server-side)
vi.stubGlobal(
  'fetch',
  vi.fn(async (url: string, init?: { body?: string; headers?: Record<string, string> }) => {
    if (!String(url).includes('/functions/v1/cms-media-access')) {
      return jsonRes({ synced: true });
    }
    if (!init?.headers?.Authorization?.startsWith('Bearer mock-firebase-jwt-')) {
      return jsonRes({ error: 'Missing Firebase Authorization Bearer token' }, 401);
    }
    const body = JSON.parse(init.body ?? '{}') as Record<string, unknown>;
    const path = String(body.storagePath ?? '');
    switch (body.action) {
      case 'upload-media':
        if (mockSimulateNetworkError) return jsonRes({ error: 'Storage network failure' }, 500);
        mockStorageFiles.add(path);
        return jsonRes({
          storagePath: path,
          signedUrl: mockSignedUrl(path, 3600),
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        });
      case 'sign-media-batch': {
        const paths = Array.isArray(body.storagePaths) ? (body.storagePaths as string[]) : [];
        const expiresAt = new Date(Date.now() + 3600_000).toISOString();
        const urls: Record<string, { signedUrl: string; expiresAt: string }> = {};
        for (const p of paths) {
          if (mockStorageFiles.has(p)) {
            urls[p] = { signedUrl: mockSignedUrl(p, 3600), expiresAt };
          }
        }
        return jsonRes({ urls });
      }
      case 'sign-media': {
        if (!mockStorageFiles.has(path)) return jsonRes({ error: 'Object not found' }, 500);
        const exp = Number(body.expiresInSeconds ?? 3600);
        return jsonRes({
          signedUrl: mockSignedUrl(path, exp),
          expiresAt: new Date(Date.now() + exp * 1000).toISOString(),
        });
      }
      case 'sign-profile-photos-batch': {
        const items = Array.isArray(body.items)
          ? (body.items as Array<{ targetUserId: string; storagePath: string }>)
          : [];
        const expiresAt = new Date(Date.now() + 3600_000).toISOString();
        const urls: Record<string, { signedUrl: string; expiresAt: string }> = {};
        for (const t of items) {
          if (mockStorageFiles.has(t.storagePath)) {
            urls[t.targetUserId] = { signedUrl: mockSignedUrl(t.storagePath, 3600), expiresAt };
          }
        }
        return jsonRes({ urls });
      }
      case 'delete-media':
        mockStorageFiles.delete(path);
        return jsonRes({ deleted: true, storagePath: path });
      default:
        return jsonRes({ error: 'unknown action' }, 400);
    }
  }),
);

function seedLiveFirestore() {
  mockFirestoreStore.clear();
  mockStorageFiles.clear();
  mockSimulateNetworkError = false;
  mockAuthCurrentUser = null;
  mockSecondFactor = 'totp';

  mockFirestoreStore.set('users/sa-live', {
    email: 'super@oopsieeats.com',
    full_name: 'Super Live',
    role: 'super_admin',
    status: 'active',
    is_active: true,
    is_profile_complete: true,
    created_at: '2026-01-01T00:00:00.000Z',
  });
  mockFirestoreStore.set('users/adm-live', {
    email: 'admin@oopsieeats.com',
    full_name: 'Admin Live',
    role: 'admin',
    status: 'active',
    is_active: true,
    is_profile_complete: true,
    created_at: '2026-01-02T00:00:00.000Z',
  });
  mockFirestoreStore.set('users/ed-live', {
    email: 'editor@oopsieeats.com',
    full_name: 'Editor Live',
    role: 'content_editor',
    status: 'active',
    is_active: true,
    is_profile_complete: true,
    permissions: [],
    created_at: '2026-01-03T00:00:00.000Z',
  });
  mockFirestoreStore.set('users/usr-live', {
    email: 'consumer@gmail.com',
    full_name: 'Consumer Live',
    role: 'user',
    status: 'active',
    is_active: true,
    is_profile_complete: true,
    created_at: '2026-01-04T00:00:00.000Z',
  });
  mockFirestoreStore.set('cms_config/global', {
    maintenance_mode: false,
    atwater_max_deviation_percent: 30,
    global_banner_message: 'Normal',
    updated_at: '2026-01-01T00:00:00.000Z',
    updated_by: 'sa-live',
  });
}

describe('FirebaseCmsDataService & Supabase Private Storage Integration Tests', () => {
  beforeEach(() => {
    seedLiveFirestore();
  });

  it('menolak user biasa (role: user) dan akun suspended saat login Firebase', async () => {
    const svc = new FirebaseCmsDataService();
    await expect(svc.loginStaff('consumer@gmail.com', 'password123')).rejects.toThrow(
      /akses tidak tersedia/i,
    );

    mockFirestoreStore.set('users/adm-susp', {
      email: 'susp@oopsieeats.com',
      full_name: 'Susp',
      role: 'admin',
      status: 'suspended',
      is_active: false,
      created_at: '2026-01-01T00:00:00.000Z',
    });
    await expect(svc.loginStaff('susp@oopsieeats.com', 'password123')).rejects.toThrow(/akses tidak tersedia/i);
  });

  it('menjalankan full CRUD Firestore untuk Foods, Categories, Articles, Announcements, Config, dan Audit Logs', async () => {
    const svc = new FirebaseCmsDataService();
    const superAdmin = await svc.loginStaff('super@oopsieeats.com', 'password123');
    expect(superAdmin.name).toBe('Super Live');

    // Create & Read Food (dengan validasi Atwater)
    const food = await svc.upsertFood(superAdmin, {
      name: 'Soto Ayam',
      category: 'Hidangan Utama',
      yolo_class: 'soto_ayam',
      calories_per_100g: 112,
      protein_per_100g: 12,
      carbs_per_100g: 8,
      fat_per_100g: 3.5,
      is_active: true,
    });
    expect((await svc.listFoods(superAdmin)).some((f) => f.id === food.id)).toBe(true);

    // Update & Delete Food
    const updatedFood = await svc.upsertFood(superAdmin, { ...food, calories_per_100g: 115 });
    expect(updatedFood.calories_per_100g).toBe(115);
    await svc.deleteFood(superAdmin, food.id);
    expect((await svc.listFoods(superAdmin)).length).toBe(0);

    // Category & Article CRUD
    const cat = await svc.upsertCategory(superAdmin, {
      name: 'Gizi Seimbang',
      slug: 'gizi-seimbang',
      description: 'Artikel nutrisi',
    });
    const art = await svc.upsertArticle(superAdmin, {
      title: 'Panduan Kalori',
      slug: 'panduan-kalori',
      category_id: cat.id,
      summary: 'Ringkas',
      content_markdown: '# Konten',
      status: 'published',
    });
    expect((await svc.listArticles(superAdmin))[0].status).toBe('published');
    await svc.deleteArticle(superAdmin, art.id);
    await svc.deleteCategory(superAdmin, cat.id);

    // Announcement CRUD
    const ann = await svc.upsertAnnouncement(superAdmin, {
      title: 'Info Rilis',
      body: 'Versi baru tersedia',
      severity: 'info',
      is_active: true,
    });
    expect((await svc.listAnnouncements(superAdmin)).length).toBe(1);
    await svc.deleteAnnouncement(superAdmin, ann.id);

    // System Config & Immutable Audit Log
    const cfg = await svc.updateSystemConfig(superAdmin, { atwater_max_deviation_percent: 25 });
    expect(cfg.atwater_max_deviation_percent).toBe(25);
    const logs = await svc.listAuditLogs(superAdmin);
    expect(logs.some((l) => l.action === 'FOOD_UPSERT' && l.entity_type === 'food')).toBe(true);
    expect(logs.some((l) => l.action === 'SYSTEM_CONFIG_UPDATE')).toBe(true);
  });

  it('menegakkan RBAC: admin dilarang ubah super_admin, editor dilarang publish tanpa izin', async () => {
    const svc = new FirebaseCmsDataService();
    const admin = await svc.loginStaff('admin@oopsieeats.com', 'password123');
    await expect(svc.setUserSuspension(admin, 'sa-live', true, 'Uji ilegal')).rejects.toThrow(/Otorisasi ditolak/i);

    const editor = await svc.loginStaff('editor@oopsieeats.com', 'password123');
    await expect(
      svc.upsertArticle(editor, {
        title: 'Bypass',
        slug: 'bypass',
        category_id: 'cat-1',
        summary: 'S',
        content_markdown: 'M',
        status: 'published',
      }),
    ).rejects.toThrow(/articles:publish/i);
  });

  it('mengunggah media ke Supabase private bucket dengan Signed URL, refresh URL expired, dan hapus media', async () => {
    const svc = new FirebaseCmsDataService();
    const admin = await svc.loginStaff('admin@oopsieeats.com', 'password123');

    // Valid WEBP magic bytes: RIFF....WEBP
    const webpBytes = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20]);
    const blob = new Blob([webpBytes], { type: 'image/webp' });
    const uploaded = await svc.uploadMedia(admin, {
      name: 'piring-sehat.webp',
      type: 'image/webp',
      size: 2048,
      file: blob,
    });

    expect(mockFirestoreStore.get('cms_media/' + uploaded.id)).not.toHaveProperty('signed_url');
    expect(uploaded.storage_path.startsWith(`cms-media/${admin.id}/`)).toBe(true);
    expect(uploaded.signed_url).toContain('/storage/v1/object/sign/food-history-images/');
    expect(uploaded.signed_url).not.toContain('/object/public/');
    expect(isSafeCmsStoragePath(uploaded.storage_path, admin.id)).toBe(true);
    expect(isSafeCmsStoragePath('cms-media/../other/evil.png', admin.id)).toBe(false);

    // Simulasikan signed URL kedaluwarsa di Firestore lalu cek auto-refresh di listMedia & refreshMediaSignedUrl
    expect(isSignedUrlExpired('2020-01-01T00:00:00.000Z')).toBe(true);
    mockFirestoreStore.set(`cms_media/${uploaded.id}`, {
      ...uploaded,
      signed_url: undefined,
      signed_url_expires_at: '2020-01-01T00:00:00.000Z',
    });

    const refreshedList = await svc.listMedia(admin);
    expect(refreshedList[0].signed_url).toContain('token=signed-');
    expect(isSignedUrlExpired(refreshedList[0].signed_url_expires_at)).toBe(false);

    const refreshedOne = await svc.refreshMediaSignedUrl(admin, uploaded.id);
    expect(refreshedOne.signed_url).toContain('token=signed-');
    expect(mockFirestoreStore.get(`cms_media/${uploaded.id}`)?.signed_url).toBeUndefined();

    await svc.deleteMedia(admin, uploaded.id);
    expect((await svc.listMedia(admin)).length).toBe(0);
  });

  it('menangani session expiration dan network failure dengan error eksplisit', async () => {
    const svc = new FirebaseCmsDataService();
    const admin = await svc.loginStaff('admin@oopsieeats.com', 'password123');

    // Simulasikan network failure
    mockSimulateNetworkError = true;
    await expect(svc.listFoods(admin)).rejects.toThrow(/Network failure/i);
    mockSimulateNetworkError = false;

    // Simulasikan session expired
    svc.expireSession();
    await expect(svc.listFoods(admin)).rejects.toThrow(CmsAuthError);
  });

  it('denies access on the first request after a role change, or after logout', async () => {
    const svc = new FirebaseCmsDataService();
    const actor = await svc.loginStaff('admin@oopsieeats.com', 'test-password');
    mockFirestoreStore.get('users/adm-live')!.role = 'staff';
    await expect(svc.listUsers(actor)).rejects.toThrow(/Akses akun berubah/);
    expect(svc.getCurrentActor()).toBeNull();
    const limited = await svc.loginStaff('admin@oopsieeats.com', 'test-password');
    await svc.logoutStaff();
    await expect(svc.listFoods(limited)).rejects.toThrow(CmsAuthError);
  });

  it('demands a provider second factor for super_admin when mfa_enforced is true', async () => {
    mockFirestoreStore.get('users/sa-live')!.mfa_enforced = true;
    mockSecondFactor = null;
    const svc = new FirebaseCmsDataService();
    await expect(svc.loginStaff('super@oopsieeats.com', 'test-password')).rejects.toThrow(/akses tidak tersedia/i);
    expect(mockAuthCurrentUser).toBeNull();
  });

  it('links a role update and its audit record in one commit', async () => {
    const svc = new FirebaseCmsDataService();
    const actor = await svc.loginStaff('super@oopsieeats.com', 'test-password');
    await svc.updateStaffRoleAndPermissions(actor, 'ed-live', 'staff', []);
    const target = mockFirestoreStore.get('users/ed-live')!;
    expect(target.role).toBe('staff');
    const log = mockFirestoreStore.get('cms_audit_logs/' + target.last_admin_audit_id);
    expect(log).toMatchObject({ action: 'STAFF_ROLE_UPDATE', user_id: 'ed-live', new_role: 'staff', new_permissions: [] });
  });

  it('merender empty state MediaPage saat bucket kosong', async () => {
    const svc = new FirebaseCmsDataService();
    const admin: CmsUserRecord = await svc.loginStaff('admin@oopsieeats.com', 'password123');

    render(<App service={svc} initialActor={admin} />);
    fireEvent.click(screen.getByTestId('nav-media'));

    await waitFor(() => {
      expect(screen.getByTestId('media-empty')).toBeInTheDocument();
    });
  });

  it('mempromosikan konsumen legacy tanpa status menjadi active dan menjaga akun suspended tetap suspended (#7)', async () => {
    mockFirestoreStore.set('users/legacy-active', {
      email: 'legacy-active@gmail.com',
      full_name: 'Legacy Active',
      role: 'user',
      is_active: true,
      is_profile_complete: false,
      created_at: '2025-12-01T00:00:00.000Z',
    });
    mockFirestoreStore.set('users/legacy-suspended', {
      email: 'legacy-susp@gmail.com',
      full_name: 'Legacy Suspended',
      role: 'user',
      is_active: false,
      is_profile_complete: true,
      created_at: '2025-12-02T00:00:00.000Z',
    });

    const svc = new FirebaseCmsDataService();
    const superAdmin = await svc.loginStaff('super@oopsieeats.com', 'password123');

    const promoted = await svc.updateStaffRoleAndPermissions(superAdmin, 'legacy-active', 'content_editor', []);
    expect(promoted.status).toBe('active');
    expect(promoted.is_profile_complete).toBe(true);
    expect(mockFirestoreStore.get('users/legacy-active')?.status).toBe('active');

    const keptSuspended = await svc.updateStaffRoleAndPermissions(superAdmin, 'legacy-suspended', 'content_editor', []);
    expect(keptSuspended.status).toBe('suspended');
    expect(mockFirestoreStore.get('users/legacy-suspended')?.status).toBe('suspended');
  });

  it('menormalisasi Firestore Timestamp ke ISO string dan mempertahankan category_id non-numerik (#14)', async () => {
    const tsIso = '2026-10-15T07:30:00.000Z';
    const tsLike = {
      seconds: Math.floor(new Date(tsIso).getTime() / 1000),
      nanoseconds: 0,
      toDate: () => new Date(tsIso),
    };
    mockFirestoreStore.set('cms_audit_logs/log-ts-1', {
      action: 'TEST_TS',
      entity_type: 'article',
      entity_id: 'art-ts',
      user_id: 'sa-live',
      user_email: 'super@oopsieeats.com',
      performed_by: 'sa-live',
      details: 'Timestamp check',
      created_at: tsLike,
    });
    mockFirestoreStore.set('cms_articles/art-ts', {
      title: 'Artikel TS',
      slug: 'artikel-ts',
      category_id: 'cat-nutrisi-harian',
      summary: 'Ringkasan',
      content_markdown: '# TS',
      status: 'draft',
      author_id: 'sa-live',
      author_name: 'Super Live',
      updated_at: tsLike,
    });

    const svc = new FirebaseCmsDataService();
    const superAdmin = await svc.loginStaff('super@oopsieeats.com', 'password123');

    const logs = await svc.listAuditLogs(superAdmin);
    expect(logs.find((l) => l.id === 'log-ts-1')?.created_at).toBe(tsIso);

    const saved = await svc.upsertArticle(superAdmin, {
      id: 'art-non-numeric-cat',
      title: 'Artikel Kategori String',
      slug: 'artikel-kategori-string',
      category_id: 'cat-nutrisi-harian',
      summary: 'Ringkasan',
      content_markdown: '# Isi',
      status: 'draft',
    });
    expect(saved.category_id).toBe('cat-nutrisi-harian');
    expect(mockFirestoreStore.get('cms_articles/art-non-numeric-cat')?.category_id).toBe('cat-nutrisi-harian');
  });

  it('melakukan batch sign foto profil lewat repository dan mencatat audit log (#15)', async () => {
    const avatarPath = 'users/usr-live/profile/avatar_1.webp';
    mockStorageFiles.add(avatarPath);

    const svc = new FirebaseCmsDataService();
    const superAdmin = await svc.loginStaff('super@oopsieeats.com', 'password123');

    const urls = await svc.getUserProfilePhotoUrlsBatch(superAdmin, [
      { targetUserId: 'usr-live', storagePath: avatarPath },
    ]);
    expect(urls['usr-live']?.url).toContain('token=signed-');

    const logs = await svc.listAuditLogs(superAdmin);
    expect(logs.some((l) => l.action === 'USER_PROFILE_PHOTO_VIEW' && l.entity_id === 'batch')).toBe(true);
  });

  it('menggabungkan query staf & pengguna terbaru di listUsers, serta bulkUpsertFoods memakai writeBatch dan tidak menelan SESSION_EXPIRED (#18)', async () => {
    const { query, where, orderBy, limit, writeBatch } = await import('firebase/firestore');
    const svc = new FirebaseCmsDataService();
    const superAdmin = await svc.loginStaff('super@oopsieeats.com', 'password123');

    vi.mocked(query).mockClear();
    vi.mocked(where).mockClear();
    vi.mocked(orderBy).mockClear();
    vi.mocked(limit).mockClear();

    const users = await svc.listUsers(superAdmin);
    expect(users.some((u) => u.id === 'sa-live')).toBe(true);
    expect(users.some((u) => u.id === 'usr-live')).toBe(true);
    expect(where).toHaveBeenCalledWith('role', 'in', ['super_admin', 'admin', 'content_editor', 'staff']);
    expect(orderBy).toHaveBeenCalledWith('created_at', 'desc');
    expect(limit).toHaveBeenCalledWith(200);

    vi.mocked(writeBatch).mockClear();
    const bulkResult = await svc.bulkUpsertFoods(superAdmin, [
      {
        name: 'Gado-Gado',
        category: 'Hidangan Utama',
        yolo_class: 'gado_gado',
        calories_per_100g: 130,
        protein_per_100g: 6,
        carbs_per_100g: 12,
        fat_per_100g: 6.5,
        is_active: true,
      },
      {
        name: 'Bakso',
        category: 'Hidangan Utama',
        yolo_class: 'bakso',
        calories_per_100g: 125,
        protein_per_100g: 10,
        carbs_per_100g: 9,
        fat_per_100g: 5.5,
        is_active: true,
      },
    ]);
    expect(bulkResult).toEqual({ imported: 2, failed: 0 });
    expect(writeBatch).toHaveBeenCalled();

    svc.expireSession();
    await expect(
      svc.bulkUpsertFoods(superAdmin, [
        {
          name: 'Rendang',
          category: 'Hidangan Utama',
          yolo_class: 'rendang',
          calories_per_100g: 193,
          protein_per_100g: 22,
          carbs_per_100g: 4,
          fat_per_100g: 10,
          is_active: true,
        },
      ]),
    ).rejects.toThrow(CmsAuthError);
  });
});
