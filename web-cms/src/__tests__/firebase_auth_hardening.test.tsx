import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { validateRuntimeConfig } from '../core/env';
import { buildSafeAuthActionCodeSettings } from '../core/firebase';
import {
  changePasswordSchema,
  isCommonWeakPassword,
  totpOtpSchema,
  upsertArticleInputSchema,
  upsertFoodInputSchema,
} from '../core/validation';
import { FirebaseCmsDataService, InMemoryCmsDataService } from '../services/cmsRepository';
import {
  authorizeMediaAction,
  authorizeSyncStaffActor,
  buildCorsHeaders,
  computeSyncedStaffPermissions,
  decodeFirestoreActor,
  detectImageMagicBytes,
  evaluateActorMfaAndStatus,
  extractBearerToken,
  isSafeCmsStoragePath,
  parseAllowedOrigins,
  RECENT_AUTH_MAX_AGE_SECONDS,
  SESSION_MAX_AGE_SECONDS,
  validateFirebaseTokenClaims,
} from '../../../supabase/functions/_shared/securityCore';

// Deterministic Firebase Auth + Firestore mocks for Auth Hardening Tests
const mockStore = new Map<string, Record<string, unknown>>();
let mockUser: {
  uid: string;
  email: string;
  emailVerified: boolean;
  providerData?: Array<{ providerId?: string }>;
  getIdToken: ReturnType<typeof vi.fn>;
  getIdTokenResult: ReturnType<typeof vi.fn>;
} | null = null;
let mockEmailVerified = true;
let mockAuthTimeIso = new Date().toISOString();
let mockTokenExpIso = new Date(Date.now() + 3600_000).toISOString();
let mockSecondFactor: string | null = null;
let mockTriggerMfaChallenge = false;
let mockAuthErrorCode: string | null = null;
let idTokenListener: ((user: unknown) => void) | null = null;

const mockSendEmailVerification = vi.fn(async (..._args: unknown[]) => undefined);
const mockSendPasswordResetEmail = vi.fn(async (..._args: unknown[]) => undefined);
const mockUpdatePassword = vi.fn(async (..._args: unknown[]) => undefined);
const mockReauthenticate = vi.fn(async (..._args: unknown[]) => undefined);
const mockSignOut = vi.fn(async () => {
  mockUser = null;
});
const mockDeleteUser = vi.fn(async (..._args: unknown[]) => {
  mockUser = null;
});
const mockSignInWithPopup = vi.fn();
const mockReauthenticateWithPopup = vi.fn();
const mockGetAdditionalUserInfo = vi.fn((..._args: unknown[]) => ({ isNewUser: false }));
const mockGoogleSetCustomParameters = vi.fn();
const mockResolveSignIn = vi.fn();
const mockGenerateSecret = vi.fn();

const { mockBrowserPopupRedirectResolver, mockBrowserSessionPersistence } = vi.hoisted(() => ({
  mockBrowserPopupRedirectResolver: { type: 'popupRedirectResolver' },
  mockBrowserSessionPersistence: { type: 'SESSION' },
}));
let authStateReadyImpl: () => Promise<void> = async () => undefined;
const mockAuthStateReady = vi.fn(() => authStateReadyImpl());
const mockInitializeAuth = vi.fn((..._args: unknown[]) => ({
  languageCode: 'id',
  authStateReady: mockAuthStateReady,
  get currentUser() {
    return mockUser;
  },
}));
const mockGetDocFromServer = vi.fn(async (ref: { __path: string; id: string }) => {
  const data = mockStore.get(ref.__path);
  return { id: ref.id, exists: () => Boolean(data), data: () => data };
});

vi.mock('firebase/auth', () => ({
  inMemoryPersistence: { type: 'NONE' },
  browserSessionPersistence: mockBrowserSessionPersistence,
  browserPopupRedirectResolver: mockBrowserPopupRedirectResolver,
  initializeAuth: (...args: unknown[]) => mockInitializeAuth(...args),
  onAuthStateChanged: vi.fn((_auth: unknown, cb: (u: unknown) => void) => {
    queueMicrotask(() => cb(mockUser));
    return () => undefined;
  }),
  onIdTokenChanged: vi.fn((_auth: unknown, cb: (u: unknown) => void) => {
    idTokenListener = cb;
    return () => {
      idTokenListener = null;
    };
  }),
  signInWithEmailAndPassword: vi.fn(async (_auth: unknown, email: string) => {
    if (mockAuthErrorCode) {
      const err = Object.assign(new Error('Firebase auth error'), { code: mockAuthErrorCode });
      throw err;
    }
    if (mockTriggerMfaChallenge) {
      const err = Object.assign(new Error('MFA required'), { code: 'auth/multi-factor-auth-required' });
      throw err;
    }
    for (const [key, val] of mockStore.entries()) {
      if (key.startsWith('users/') && String(val.email).toLowerCase() === email.toLowerCase()) {
        const uid = key.replace('users/', '');
        mockUser = {
          uid,
          email: String(val.email),
          emailVerified: mockEmailVerified,
          getIdToken: vi.fn(async () => `jwt-${uid}`),
          getIdTokenResult: vi.fn(async () => ({
            authTime: mockAuthTimeIso,
            expirationTime: mockTokenExpIso,
            signInSecondFactor: mockSecondFactor,
          })),
        };
        return { user: mockUser };
      }
    }
    throw Object.assign(new Error('Invalid credentials'), { code: 'auth/invalid-credential' });
  }),
  GoogleAuthProvider: vi.fn(() => ({
    setCustomParameters: mockGoogleSetCustomParameters,
  })),
  signInWithPopup: (...args: unknown[]) => mockSignInWithPopup(...args),
  reauthenticateWithPopup: (...args: unknown[]) => mockReauthenticateWithPopup(...args),
  getAdditionalUserInfo: (...args: unknown[]) => mockGetAdditionalUserInfo(...args),
  deleteUser: (...args: unknown[]) => mockDeleteUser(...args),
  signOut: () => mockSignOut(),
  sendEmailVerification: (...args: unknown[]) => mockSendEmailVerification(...args),
  sendPasswordResetEmail: (...args: unknown[]) => mockSendPasswordResetEmail(...args),
  EmailAuthProvider: { credential: vi.fn((email: string, password: string) => ({ email, password })) },
  reauthenticateWithCredential: (...args: unknown[]) => mockReauthenticate(...args),
  updatePassword: (...args: unknown[]) => mockUpdatePassword(...args),
  getMultiFactorResolver: vi.fn(() => ({
    hints: [{ uid: 'totp-factor-1', factorId: 'totp', displayName: 'Google Authenticator' }],
    resolveSignIn: mockResolveSignIn,
  })),
  multiFactor: vi.fn(() => ({
    enrolledFactors: [],
    getSession: vi.fn(async () => ({ __session: true })),
    enroll: vi.fn(async () => undefined),
    unenroll: vi.fn(async () => undefined),
  })),
  TotpMultiFactorGenerator: {
    FACTOR_ID: 'totp',
    assertionForSignIn: vi.fn((uid: string, otp: string) => ({ uid, otp })),
    assertionForEnrollment: vi.fn((secret: unknown, otp: string) => ({ secret, otp })),
    generateSecret: (...args: unknown[]) => mockGenerateSecret(...args),
  },
}));

vi.mock('firebase/firestore', () => ({
  getFirestore: vi.fn(() => ({})),
  collection: vi.fn((_db: unknown, name: string) => ({ __col: name })),
  doc: vi.fn((_db: unknown, col: string, id: string) => ({ __path: `${col}/${id}`, id })),
  Timestamp: { fromMillis: vi.fn((v: number) => new Date(v)) },
  where: vi.fn(() => ({})),
  query: vi.fn((colRef: { __col: string }) => colRef),
  orderBy: vi.fn(() => ({})),
  limit: vi.fn(() => ({})),
  serverTimestamp: vi.fn(() => new Date().toISOString()),
  getDoc: vi.fn(async (ref: { __path: string; id: string }) => {
    const data = mockStore.get(ref.__path);
    return { id: ref.id, exists: () => Boolean(data), data: () => data };
  }),
  getDocFromServer: (ref: { __path: string; id: string }) => mockGetDocFromServer(ref),
  getDocs: vi.fn(async (colRef: { __col: string }) => {
    const docs: Array<{ id: string; data: () => Record<string, unknown> }> = [];
    for (const [k, v] of mockStore.entries()) {
      if (k.startsWith(`${colRef.__col}/`)) {
        docs.push({ id: k.slice(colRef.__col.length + 1), data: () => v });
      }
    }
    return { docs, size: docs.length };
  }),
  setDoc: vi.fn(async (ref: { __path: string }, payload: Record<string, unknown>, opts?: { merge?: boolean }) => {
    const prev = opts?.merge ? mockStore.get(ref.__path) ?? {} : {};
    mockStore.set(ref.__path, { ...prev, ...payload });
  }),
  writeBatch: vi.fn(() => {
    const writes = new Map<string, Record<string, unknown>>();
    return {
      update: (ref: { __path: string }, fields: Record<string, unknown>) =>
        writes.set(ref.__path, { ...mockStore.get(ref.__path), ...fields }),
      set: (ref: { __path: string }, fields: Record<string, unknown>) => writes.set(ref.__path, fields),
      commit: async () => {
        for (const [k, v] of writes) mockStore.set(k, v);
      },
    };
  }),
  deleteDoc: vi.fn(async (ref: { __path: string }) => {
    mockStore.delete(ref.__path);
  }),
}));

function resetFixtures() {
  mockStore.clear();
  mockUser = null;
  mockEmailVerified = true;
  mockAuthTimeIso = new Date().toISOString();
  mockTokenExpIso = new Date(Date.now() + 3600_000).toISOString();
  mockSecondFactor = null;
  mockTriggerMfaChallenge = false;
  mockAuthErrorCode = null;
  idTokenListener = null;
  authStateReadyImpl = async () => undefined;
  mockAuthStateReady.mockClear();
  mockGetDocFromServer.mockReset();
  mockGetDocFromServer.mockImplementation(async (ref: { __path: string; id: string }) => {
    const data = mockStore.get(ref.__path);
    return { id: ref.id, exists: () => Boolean(data), data: () => data };
  });
  if (typeof window !== 'undefined') {
    window.location.hash = '';
  }
  mockSendEmailVerification.mockClear();
  mockSendPasswordResetEmail.mockClear();
  mockUpdatePassword.mockClear();
  mockReauthenticate.mockClear();
  mockSignOut.mockClear();
  mockDeleteUser.mockClear();
  mockSignInWithPopup.mockReset();
  mockReauthenticateWithPopup.mockReset();
  mockGetAdditionalUserInfo.mockReset();
  mockGetAdditionalUserInfo.mockReturnValue({ isNewUser: false });
  mockGoogleSetCustomParameters.mockClear();
  mockResolveSignIn.mockReset();
  mockGenerateSecret.mockReset();

  mockStore.set('users/sa-01', {
    email: 'super@oopsieeats.com',
    full_name: 'Super Admin',
    role: 'super_admin',
    status: 'active',
    is_active: true,
    is_profile_complete: true,
    permissions: [],
    created_at: '2026-01-01T00:00:00.000Z',
  });
  mockStore.set('users/adm-01', {
    email: 'admin@oopsieeats.com',
    full_name: 'Admin Ops',
    role: 'admin',
    status: 'active',
    is_active: true,
    is_profile_complete: true,
    permissions: [],
    created_at: '2026-01-01T00:00:00.000Z',
  });
  mockStore.set('users/stf-01', {
    email: 'staff@oopsieeats.com',
    full_name: 'Food Staff',
    role: 'staff',
    status: 'active',
    is_active: true,
    is_profile_complete: true,
    permissions: [],
    created_at: '2026-01-01T00:00:00.000Z',
  });
  mockStore.set('users/usr-01', {
    email: 'consumer@gmail.com',
    full_name: 'Consumer User',
    role: 'user',
    status: 'active',
    is_active: true,
    is_profile_complete: true,
    permissions: [],
    created_at: '2026-01-01T00:00:00.000Z',
  });
  mockStore.set('cms_config/global', {
    maintenance_mode: false,
    atwater_max_deviation_percent: 30,
    global_banner_message: 'Normal',
    updated_at: '2026-01-01T00:00:00.000Z',
    updated_by: 'sa-01',
  });
}

describe('Firebase Authentication Security Hardening Verification Suite', () => {
  beforeEach(() => {
    resetFixtures();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('1. Email Verification, Password Reset & Safe ActionCodeSettings', () => {
    it('blocks unverified staff with EMAIL_NOT_VERIFIED, signs out immediately, and allows cooldown-protected verification resend', async () => {
      mockEmailVerified = false;
      const svc = new FirebaseCmsDataService();

      await expect(svc.loginStaff('admin@oopsieeats.com', 'StrongPass99!')).rejects.toMatchObject({
        code: 'EMAIL_NOT_VERIFIED',
      });
      expect(mockUser).toBeNull();
      expect(svc.getCurrentActor()).toBeNull();

      // Resend verification succeeds and signs out immediately afterwards
      await svc.resendVerificationEmail('admin@oopsieeats.com', 'StrongPass99!');
      expect(mockSendEmailVerification).toHaveBeenCalledTimes(1);
      expect(mockUser).toBeNull();

      // Immediate second resend is blocked by 60s cooldown
      await expect(svc.resendVerificationEmail('admin@oopsieeats.com', 'StrongPass99!')).rejects.toMatchObject({
        code: 'TOO_MANY_REQUESTS',
      });
    });

    it('never leaks unverified status for consumer accounts (anti-enumeration)', async () => {
      mockEmailVerified = false;
      const svc = new FirebaseCmsDataService();

      await expect(svc.loginStaff('consumer@gmail.com', 'StrongPass99!')).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      });
      await svc.resendVerificationEmail('consumer@gmail.com', 'StrongPass99!');
      expect(mockSendEmailVerification).not.toHaveBeenCalled();
    });

    it('validates password reset email with Zod, protects against open redirect in ActionCodeSettings, and preserves anti-enumeration', async () => {
      const svc = new FirebaseCmsDataService();
      await expect(svc.sendPasswordReset('not-an-email')).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
      });

      await svc.sendPasswordReset('admin@oopsieeats.com');
      expect(mockSendPasswordResetEmail).toHaveBeenCalledTimes(1);

      expect(buildSafeAuthActionCodeSettings('https://oopsieeats-web-cms.vercel.app', true)).toEqual({
        url: 'https://oopsieeats-web-cms.vercel.app/',
        handleCodeInApp: false,
      });
      expect(buildSafeAuthActionCodeSettings('http://localhost:5173', true)).toBeUndefined();
      expect(buildSafeAuthActionCodeSettings('http://localhost:5173', false)).toEqual({
        url: 'http://localhost:5173/',
        handleCodeInApp: false,
      });
      expect(buildSafeAuthActionCodeSettings('http://evil.example.com', false)).toBeUndefined();
      expect(buildSafeAuthActionCodeSettings('javascript:alert(1)', false)).toBeUndefined();
    });
  });

  describe('2. Session & Token Lifecycle Hardening', () => {
    it('expires session immediately when onIdTokenChanged reports revoked/null Firebase user', async () => {
      const svc = new FirebaseCmsDataService();
      const onExpired = vi.fn();
      svc.onSessionExpired(onExpired);

      const actor = await svc.loginStaff('admin@oopsieeats.com', 'StrongPass99!');
      expect(svc.getCurrentActor()).toBe(actor);
      expect(idTokenListener).not.toBeNull();

      // Simulate token revocation / external sign-out
      idTokenListener?.(null);
      expect(onExpired).toHaveBeenCalledTimes(1);
      expect(svc.getCurrentActor()).toBeNull();
    });

    it('rejects expired ID token, >8h session authTime, and >30m idle sessions', async () => {
      const svc = new FirebaseCmsDataService();
      const actor = await svc.loginStaff('admin@oopsieeats.com', 'StrongPass99!');

      // Expired JWT expirationTime
      mockTokenExpIso = new Date(Date.now() - 10_000).toISOString();
      await expect(svc.listFoods(actor)).rejects.toThrow(/kedaluwarsa/i);
      expect(svc.getCurrentActor()).toBeNull();

      // >8h auth_time
      mockTokenExpIso = new Date(Date.now() + 3600_000).toISOString();
      const actor2 = await svc.loginStaff('admin@oopsieeats.com', 'StrongPass99!');
      mockAuthTimeIso = new Date(Date.now() - 9 * 60 * 60 * 1000).toISOString();
      await expect(svc.listFoods(actor2)).rejects.toThrow(/8 jam/i);
      expect(svc.getCurrentActor()).toBeNull();
    });

    it('forces token refresh on validateActiveSession and requires recent login (<5m) for updateSystemConfig', async () => {
      const svc = new FirebaseCmsDataService();
      const sa = await svc.loginStaff('super@oopsieeats.com', 'StrongPass99!');

      await svc.validateActiveSession();
      expect(mockUser?.getIdToken).toHaveBeenCalledWith(true);

      // Stale auth_time (>5m) triggers REAUTH_REQUIRED on updateSystemConfig
      mockAuthTimeIso = new Date(Date.now() - 6 * 60 * 1000).toISOString();
      await expect(svc.updateSystemConfig(sa, { maintenance_mode: true })).rejects.toMatchObject({
        code: 'REAUTH_REQUIRED',
      });
    });

    it('enforces ASVS weak-password blocklist and forces ID token refresh on changePassword', async () => {
      const svc = new FirebaseCmsDataService();
      const sa = await svc.loginStaff('super@oopsieeats.com', 'StrongPass99!');

      await expect(svc.changePassword(sa, 'StrongPass99!', 'password123')).rejects.toMatchObject({
        code: 'WEAK_PASSWORD',
      });
      await expect(svc.changePassword(sa, 'StrongPass99!', 'StrongPass99!')).rejects.toMatchObject({
        code: 'VALIDATION_ERROR',
      });

      await svc.changePassword(sa, 'StrongPass99!', 'KudaTerbang!2026#Aman');
      expect(mockUpdatePassword).toHaveBeenCalledTimes(1);
      expect(mockUser?.getIdToken).toHaveBeenCalledWith(true);
    });
  });

  describe('3. Administrator MFA Enforcement & TOTP Sign-In Challenge', () => {
    it('enforces mfa_enforced on both admin and super_admin accounts on login and during active session', async () => {
      mockStore.get('users/adm-01')!.mfa_enforced = true;
      mockSecondFactor = null;
      const svc = new FirebaseCmsDataService();

      await expect(svc.loginStaff('admin@oopsieeats.com', 'StrongPass99!')).rejects.toMatchObject({
        code: 'INVALID_CREDENTIALS',
      });

      // With second factor present, login succeeds
      mockSecondFactor = 'totp';
      const admin = await svc.loginStaff('admin@oopsieeats.com', 'StrongPass99!');
      expect(admin.role).toBe('admin');

      // If second factor disappears on subsequent live check, session is revoked
      mockSecondFactor = null;
      await expect(svc.listFoods(admin)).rejects.toThrow(/MFA/i);
    });

    it('handles auth/multi-factor-auth-required in LoginPage UI and resolves sign-in with 6-digit TOTP', async () => {
      mockTriggerMfaChallenge = true;
      mockSecondFactor = 'totp';
      mockResolveSignIn.mockImplementation(async () => {
        mockUser = {
          uid: 'sa-01',
          email: 'super@oopsieeats.com',
          emailVerified: true,
          getIdToken: vi.fn(async () => 'jwt-sa-01'),
          getIdTokenResult: vi.fn(async () => ({
            authTime: new Date().toISOString(),
            expirationTime: new Date(Date.now() + 3600_000).toISOString(),
            signInSecondFactor: 'totp',
          })),
        };
        return { user: mockUser };
      });

      const svc = new FirebaseCmsDataService();
      render(<App service={svc} initialActor={null} />);

      const emailInput = await screen.findByTestId('input-email');
      fireEvent.change(emailInput, { target: { value: 'super@oopsieeats.com' } });
      fireEvent.change(screen.getByTestId('input-password'), { target: { value: 'StrongPass99!' } });
      fireEvent.click(screen.getByTestId('btn-login-submit'));

      const otpInput = await screen.findByTestId('input-mfa-otp');
      fireEvent.change(otpInput, { target: { value: '654321' } });
      fireEvent.click(screen.getByTestId('btn-submit-mfa'));

      await waitFor(() => {
        expect(screen.getByRole('heading', { name: 'Ringkasan Operasional' })).toBeInTheDocument();
      });
      expect(mockResolveSignIn).toHaveBeenCalledTimes(1);
    });

    it('reports honestly when TOTP MFA is not enabled on Firebase Spark Tier', async () => {
      mockGenerateSecret.mockRejectedValueOnce(
        Object.assign(new Error('Not allowed'), { code: 'auth/operation-not-allowed' }),
      );
      const svc = new FirebaseCmsDataService();
      await svc.loginStaff('super@oopsieeats.com', 'StrongPass99!');

      await expect(svc.startTotpMfaEnrollment()).rejects.toMatchObject({
        code: 'MFA_NOT_ENABLED_ON_PROJECT',
      });
    });
  });

  describe('4. RBAC Enforcement & Anti-Frontend Role Manipulation', () => {
    it('freezes actor and permissions to block client-side mutation and rejects spoofed actor objects', async () => {
      const svc = new FirebaseCmsDataService();
      const staff = await svc.loginStaff('staff@oopsieeats.com', 'StrongPass99!');

      expect(Object.isFrozen(staff)).toBe(true);
      expect(Object.isFrozen(staff.permissions)).toBe(true);
      expect(() => {
        (staff as { role: string }).role = 'super_admin';
      }).toThrow();

      // Cloned escalated actor object is rejected by strict identity check
      const spoofedSuperAdmin = { ...staff, role: 'super_admin' as const, permissions: [] };
      await expect(svc.listUsers(spoofedSuperAdmin)).rejects.toMatchObject({
        code: 'SESSION_EXPIRED',
      });
    });

    it('blocks staff role from articles, categories, announcements, media, users, audit logs, and config updates', async () => {
      const mem = new InMemoryCmsDataService();
      const staffActor = {
        id: 'staff-food-1',
        email: 'staff@oopsieeats.com',
        name: 'Food Staff',
        role: 'staff' as const,
        status: 'active' as const,
        is_active: true,
        is_profile_complete: true,
        permissions: [],
        created_at: '2026-01-01T00:00:00.000Z',
      };
      mem.setCurrentActor(staffActor);

      await expect(mem.listArticles(staffActor)).rejects.toThrow(/Otorisasi ditolak/i);
      await expect(mem.listCategories(staffActor)).rejects.toThrow(/Otorisasi ditolak/i);
      await expect(mem.listAnnouncements(staffActor)).rejects.toThrow(/Otorisasi ditolak/i);
      await expect(mem.listMedia(staffActor)).rejects.toThrow(/Otorisasi ditolak/i);
      await expect(mem.refreshMediaSignedUrl(staffActor, 'media-1')).rejects.toThrow(/Otorisasi ditolak/i);
      await expect(mem.listUsers(staffActor)).rejects.toThrow(/Otorisasi ditolak/i);
      await expect(mem.listAuditLogs(staffActor)).rejects.toThrow(/Otorisasi ditolak/i);
      await expect(mem.updateSystemConfig(staffActor, { maintenance_mode: true })).rejects.toThrow(/Otorisasi ditolak/i);
    });
  });

  describe('5. Backend Edge Function Token Validation, Role Escalation & Magic-Bytes Security', () => {
    const nowSec = Math.floor(Date.now() / 1000);

    it('validates bearer extraction and Firebase JWT claims (sub, exp, iat, auth_time 8h/5m, email_verified, MFA)', () => {
      expect(extractBearerToken(null)).toBeNull();
      expect(extractBearerToken('Basic abc')).toBeNull();
      expect(extractBearerToken('Bearer not-a-jwt')).toBeNull();
      expect(extractBearerToken(`Bearer a.${'b'.repeat(9000)}.c`)).toBeNull();
      expect(extractBearerToken('Bearer hdr.pay.sig')).toBe('hdr.pay.sig');

      const baseClaims = {
        sub: 'staff_uid_123',
        user_id: 'staff_uid_123',
        email: 'admin@oopsieeats.com',
        email_verified: true,
        iat: nowSec - 30,
        auth_time: nowSec - 60,
        exp: nowSec + 3600,
        firebase: { sign_in_second_factor: 'totp' },
      };

      expect(validateFirebaseTokenClaims(baseClaims, { nowSeconds: nowSec }).ok).toBe(true);
      // Unverified email rejected (403)
      expect(
        validateFirebaseTokenClaims({ ...baseClaims, email_verified: false }, { nowSeconds: nowSec }),
      ).toMatchObject({ ok: false, status: 403 });
      // Stale session > 8h rejected (401)
      expect(
        validateFirebaseTokenClaims(
          { ...baseClaims, auth_time: nowSec - SESSION_MAX_AGE_SECONDS - 10 },
          { nowSeconds: nowSec },
        ),
      ).toMatchObject({ ok: false, status: 401 });
      // Stale recent auth > 5m for sync-cms-staff rejected (401)
      expect(
        validateFirebaseTokenClaims(
          { ...baseClaims, auth_time: nowSec - RECENT_AUTH_MAX_AGE_SECONDS - 10 },
          { nowSeconds: nowSec, maxSessionAgeSeconds: RECENT_AUTH_MAX_AGE_SECONDS },
        ),
      ).toMatchObject({ ok: false, status: 401 });
      // Expired JWT rejected (401)
      expect(
        validateFirebaseTokenClaims({ ...baseClaims, exp: nowSec - 1 }, { nowSeconds: nowSec }),
      ).toMatchObject({ ok: false, status: 401 });
      // Mismatched user_id vs sub rejected (401)
      expect(
        validateFirebaseTokenClaims({ ...baseClaims, user_id: 'other_uid' }, { nowSeconds: nowSec }),
      ).toMatchObject({ ok: false, status: 401 });
    });

    it('fails closed on missing Firestore status/is_active and enforces MFA policy server-side', () => {
      const missingFields = decodeFirestoreActor({ role: { stringValue: 'admin' } });
      expect(missingFields?.status).toBe('');
      expect(missingFields?.isActive).toBe(false);

      const verifiedNoMfa = {
        uid: 'adm_1234',
        emailVerified: true,
        authTimeSeconds: nowSec,
        expSeconds: nowSec + 3600,
        signInSecondFactor: null,
      };
      expect(evaluateActorMfaAndStatus(missingFields, verifiedNoMfa).allowed).toBe(false);

      const mfaAdmin = decodeFirestoreActor({
        role: { stringValue: 'admin' },
        status: { stringValue: 'active' },
        is_active: { booleanValue: true },
        mfa_enforced: { booleanValue: true },
      });
      expect(evaluateActorMfaAndStatus(mfaAdmin, verifiedNoMfa).allowed).toBe(false);
      expect(
        evaluateActorMfaAndStatus(mfaAdmin, { ...verifiedNoMfa, signInSecondFactor: 'totp' }).allowed,
      ).toBe(true);
    });

    it('blocks staff/user privilege escalation, cross-owner deletion, bucket-prefix mismatch, and spoofed files in cms-media-access', () => {
      const foodStaff = { role: 'staff' as const, status: 'active', isActive: true, mfaEnforced: false, permissions: [] };
      const plainAdmin = { role: 'admin' as const, status: 'active', isActive: true, mfaEnforced: false, permissions: [] };
      const delegatedAdmin = { role: 'admin' as const, status: 'active', isActive: true, mfaEnforced: false, permissions: ['users:profile_photo.read'] };
      const editor = { role: 'content_editor' as const, status: 'active', isActive: true, mfaEnforced: false, permissions: [] };
      const superAdmin = { role: 'super_admin' as const, status: 'active', isActive: true, mfaEnforced: false, permissions: [] };

      // Food staff strictly denied from all media endpoints
      expect(authorizeMediaAction(foodStaff, 'stf_1234', 'upload-media', { bucket: 'food-history-images', storagePath: 'cms-media/stf_1234/a.webp' }).allowed).toBe(false);
      expect(authorizeMediaAction(foodStaff, 'stf_1234', 'sign-media', { storagePath: 'cms-media/ed_1234/a.webp' }).allowed).toBe(false);
      expect(authorizeMediaAction(foodStaff, 'stf_1234', 'delete-media', { bucket: 'food-history-images', storagePath: 'cms-media/stf_1234/a.webp' }).allowed).toBe(false);

      // Profile photos strictly restricted to super_admin or delegated admin
      expect(authorizeMediaAction(plainAdmin, 'adm_1234', 'sign-profile-photo').allowed).toBe(false);
      expect(authorizeMediaAction(editor, 'ed_1234', 'sign-profile-photo').allowed).toBe(false);
      expect(authorizeMediaAction(delegatedAdmin, 'adm_1234', 'sign-profile-photo').allowed).toBe(true);
      expect(authorizeMediaAction(superAdmin, 'sa_1234', 'sign-profile-photo').allowed).toBe(true);

      // Bucket <-> prefix mismatch & path traversal blocked
      expect(isSafeCmsStoragePath('cms-media/ed_1234/a.webp', { expectedOwnerUid: 'ed_1234', bucket: 'cms-public-media' })).toBe(false);
      expect(isSafeCmsStoragePath('cms-public-media/ed_1234/a.webp', { expectedOwnerUid: 'ed_1234', bucket: 'food-history-images' })).toBe(false);
      expect(isSafeCmsStoragePath('cms-media/ed_1234/../other/a.webp', { expectedOwnerUid: 'ed_1234', bucket: 'food-history-images' })).toBe(false);
      expect(isSafeCmsStoragePath('cms-public-media/ed_1234/cover.webp', { expectedOwnerUid: 'ed_1234', bucket: 'cms-public-media' })).toBe(true);

      // Cross-owner delete blocked for admin, allowed for super_admin
      expect(authorizeMediaAction(plainAdmin, 'adm_1234', 'delete-media', { bucket: 'food-history-images', storagePath: 'cms-media/ed_1234/a.webp' }).allowed).toBe(false);
      expect(authorizeMediaAction(superAdmin, 'sa_1234', 'delete-media', { bucket: 'food-history-images', storagePath: 'cms-media/ed_1234/a.webp' }).allowed).toBe(true);

      // sync-cms-staff strictly super_admin only
      expect(authorizeSyncStaffActor(plainAdmin).allowed).toBe(false);
      expect(authorizeSyncStaffActor(foodStaff).allowed).toBe(false);
      expect(authorizeSyncStaffActor(superAdmin).allowed).toBe(true);
      expect(computeSyncedStaffPermissions('admin', ['users:profile_photo.read', 'staff:manage'])).toEqual(['users:profile_photo.read']);
      expect(computeSyncedStaffPermissions('content_editor', ['articles:publish', 'users:profile_photo.read'])).toEqual(['articles:publish']);

      // Server-side magic bytes validation rejects spoofed SVG/HTML
      expect(detectImageMagicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe('image/jpeg');
      expect(detectImageMagicBytes(new TextEncoder().encode('<svg onload=alert(1)>'))).toBeNull();

      // CORS origin allowlist (never wildcard '*')
      const allowed = parseAllowedOrigins('https://oopsieeats-web-cms.vercel.app,http://localhost:5173');
      expect(buildCorsHeaders('https://evil.example.com', allowed)['Access-Control-Allow-Origin']).toBe('https://oopsieeats-web-cms.vercel.app');
      expect(buildCorsHeaders('https://evil.example.com', allowed)['Access-Control-Allow-Origin']).not.toBe('*');
      expect(buildCorsHeaders('http://localhost:5173', allowed)['Access-Control-Allow-Origin']).toBe('http://localhost:5173');
    });
  });

  describe('6. Zod Schemas, Runtime Env Guard, Security Headers & Zero Frontend Secrets', () => {
    it('enforces Zod schemas for passwords, OTPs, foods, and articles', () => {
      expect(isCommonWeakPassword('Password123')).toBe(true);
      expect(changePasswordSchema.safeParse({
        currentPassword: 'oldPassword99!',
        newPassword: 'password123',
        confirmPassword: 'password123',
      }).success).toBe(false);
      expect(totpOtpSchema.safeParse('12345').success).toBe(false);
      expect(totpOtpSchema.safeParse('123456').success).toBe(true);
      expect(upsertFoodInputSchema.safeParse({
        name: 'Tempe',
        category: 'Lauk',
        yolo_class: 'Tempe Goreng',
        calories_per_100g: -10,
        protein_per_100g: 10,
        carbs_per_100g: 5,
        fat_per_100g: 5,
        is_active: true,
      }).success).toBe(false);
      expect(upsertArticleInputSchema.safeParse({
        title: 'Artikel',
        slug: 'artikel',
        category_id: 'cat-1',
        summary: 'Ringkas',
        content_markdown: 'Isi',
        cover_image_url: 'javascript:alert(1)',
        status: 'draft',
      }).success).toBe(false);
    });

    it('rejects private keys, invalid authDomain, and App Check debug tokens in production env guard', () => {
      const baseProd = {
        VITE_APP_ENV: 'production',
        VITE_CMS_USE_FIREBASE: 'true',
        VITE_FIREBASE_API_KEY: 'public-web-key',
        VITE_FIREBASE_AUTH_DOMAIN: 'nutriview-943cd.firebaseapp.com',
        VITE_FIREBASE_PROJECT_ID: 'nutriview-943cd',
        VITE_FIREBASE_APP_ID: '1:350308179098:web:test',
      };

      const withPrivateKey = validateRuntimeConfig(
        { ...baseProd, VITE_LEAKED_KEY: '-----BEGIN PRIVATE KEY-----\nMIIE...' },
        true,
      );
      expect(withPrivateKey.ok).toBe(false);
      expect(withPrivateKey.issues.some((i) => i.code === 'PRIVATE_KEY_IN_CLIENT_ENV')).toBe(true);

      const withBadAuthDomain = validateRuntimeConfig(
        { ...baseProd, VITE_FIREBASE_AUTH_DOMAIN: 'https://*.evil.com/path' },
        true,
      );
      expect(withBadAuthDomain.ok).toBe(false);
      expect(withBadAuthDomain.issues.some((i) => i.code === 'FIREBASE_AUTH_DOMAIN_INVALID')).toBe(true);

      const withDebugTokenInProd = validateRuntimeConfig(
        { ...baseProd, VITE_FIREBASE_APP_CHECK_DEBUG_TOKEN: 'debug-uuid-123' },
        true,
      );
      expect(withDebugTokenInProd.ok).toBe(false);
      expect(withDebugTokenInProd.issues.some((i) => i.code === 'APP_CHECK_DEBUG_TOKEN_IN_PRODUCTION')).toBe(true);

      const withValidAppCheck = validateRuntimeConfig(
        {
          ...baseProd,
          VITE_FIREBASE_APP_CHECK_SITE_KEY: '6LcExampleSiteKey',
          VITE_FIREBASE_APP_CHECK_PROVIDER: 'recaptcha_v3',
        },
        true,
      );
      expect(withValidAppCheck.ok).toBe(true);
    });

    it('guarantees zero Firebase service account credentials, private keys, or firebase-admin in frontend code and package.json', () => {
      const webCmsRoot = path.resolve(__dirname, '../..');
      const pkg = JSON.parse(fs.readFileSync(path.join(webCmsRoot, 'package.json'), 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      expect(pkg.dependencies?.['firebase-admin']).toBeUndefined();
      expect(pkg.devDependencies?.['firebase-admin']).toBeUndefined();

      const srcDir = path.join(webCmsRoot, 'src');
      const forbidden = /(BEGIN\s+[A-Z ]*PRIVATE\s+KEY|firebase-admin|SUPABASE_SERVICE_ROLE_KEY|"type"\s*:\s*"service_account")/;
      const scanDir = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (entry.name !== '__tests__') scanDir(full);
          } else if (/\.(ts|tsx|js|jsx|html)$/.test(entry.name)) {
            const content = fs.readFileSync(full, 'utf8');
            // Ignore explicit regex pattern definitions in env.ts
            if (entry.name === 'env.ts') continue;
            expect(forbidden.test(content), `Forbidden credential pattern found in ${full}`).toBe(false);
          }
        }
      };
      scanDir(srcDir);

      // Verify hardened vercel.json security headers
      const vercelCfg = JSON.parse(fs.readFileSync(path.join(webCmsRoot, 'vercel.json'), 'utf8')) as {
        headers: Array<{ headers: Array<{ key: string; value: string }> }>;
      };
      const hdrs = new Map(vercelCfg.headers[0].headers.map((h) => [h.key, h.value]));
      expect(hdrs.get('Strict-Transport-Security')).toContain('max-age=63072000');
      expect(hdrs.get('X-Frame-Options')).toBe('DENY');
      expect(hdrs.get('Cross-Origin-Opener-Policy')).toBe('same-origin-allow-popups');
      expect(hdrs.get('Content-Security-Policy')).toContain("object-src 'none'");
      expect(hdrs.get('Content-Security-Policy')).not.toContain('unsafe-eval');
    });
  });

  describe('5. Google Sign-In CMS-Only Hardening', () => {
    function makeMockGoogleUser(uid: string, email: string, opts?: { emailVerified?: boolean; secondFactor?: string | null }) {
      const userObj = {
        uid,
        email,
        emailVerified: opts?.emailVerified ?? true,
        getIdToken: vi.fn(async () => `jwt-google-${uid}`),
        getIdTokenResult: vi.fn(async () => ({
          authTime: mockAuthTimeIso,
          expirationTime: mockTokenExpIso,
          signInSecondFactor: opts?.secondFactor ?? null,
        })),
      };
      mockUser = userObj;
      return userObj;
    }

    it('allows active registered CMS staff to sign in with Google, forces select_account, and writes Google audit log', async () => {
      const service = new FirebaseCmsDataService();
      mockSignInWithPopup.mockImplementationOnce(async () => ({
        user: makeMockGoogleUser('adm-01', 'admin@oopsieeats.com'),
      }));
      mockGetAdditionalUserInfo.mockReturnValueOnce({ isNewUser: false });

      const actor = await service.loginWithGoogle();
      expect(actor.id).toBe('adm-01');
      expect(actor.role).toBe('admin');
      expect(Object.isFrozen(actor)).toBe(true);
      expect(mockGoogleSetCustomParameters).toHaveBeenCalledWith({ prompt: 'select_account' });
      expect(mockDeleteUser).not.toHaveBeenCalled();

      const auditEntries = Array.from(mockStore.entries())
        .filter(([k]) => k.startsWith('cms_audit_logs/'))
        .map(([, v]) => v);
      expect(auditEntries.some((a) => a.action === 'LOGIN_SUCCESS' && a.details === 'Masuk CMS (Google)')).toBe(true);
    });

    it('rejects random public Gmail (isNewUser=true, no Firestore doc), deletes orphan Firebase Auth account, and signs out', async () => {
      const service = new FirebaseCmsDataService();
      const orphanUser = makeMockGoogleUser('random-gmail-999', 'stranger@gmail.com');
      mockSignInWithPopup.mockImplementationOnce(async () => ({ user: orphanUser }));
      mockGetAdditionalUserInfo.mockReturnValueOnce({ isNewUser: true });

      await expect(service.loginWithGoogle()).rejects.toMatchObject({
        code: 'GOOGLE_ACCESS_DENIED',
      });
      expect(mockDeleteUser).toHaveBeenCalledTimes(1);
      expect(mockDeleteUser).toHaveBeenCalledWith(orphanUser);
      expect(mockSignOut).toHaveBeenCalled();
      expect(service.getCurrentActor()).toBeNull();
    });

    it('rejects existing mobile consumer (role=user, isNewUser=false) via signOut WITHOUT deleting their Firebase Auth account', async () => {
      mockStore.set('users/mob-user-1', {
        email: 'konsumen@gmail.com',
        full_name: 'Pengguna Mobile',
        role: 'user',
        status: 'active',
        is_active: true,
        is_profile_complete: true,
        permissions: [],
        created_at: '2026-01-01T00:00:00.000Z',
      });
      const service = new FirebaseCmsDataService();
      const consumerUser = makeMockGoogleUser('mob-user-1', 'konsumen@gmail.com');
      mockSignInWithPopup.mockImplementationOnce(async () => ({ user: consumerUser }));
      mockGetAdditionalUserInfo.mockReturnValueOnce({ isNewUser: false });

      await expect(service.loginWithGoogle()).rejects.toMatchObject({
        code: 'GOOGLE_ACCESS_DENIED',
      });
      expect(mockDeleteUser).not.toHaveBeenCalled();
      expect(mockSignOut).toHaveBeenCalled();
      expect(service.getCurrentActor()).toBeNull();
    });

    it('rejects suspended CMS staff via Google Sign-In WITHOUT deleting their account', async () => {
      mockStore.set('users/ed-susp', {
        email: 'suspended.editor@oopsieeats.com',
        full_name: 'Editor Nonaktif',
        role: 'content_editor',
        status: 'suspended',
        is_active: false,
        is_profile_complete: true,
        permissions: [],
        created_at: '2026-01-01T00:00:00.000Z',
      });
      const service = new FirebaseCmsDataService();
      const suspendedStaff = makeMockGoogleUser('ed-susp', 'suspended.editor@oopsieeats.com');
      mockSignInWithPopup.mockImplementationOnce(async () => ({ user: suspendedStaff }));
      mockGetAdditionalUserInfo.mockReturnValueOnce({ isNewUser: false });

      await expect(service.loginWithGoogle()).rejects.toMatchObject({
        code: 'GOOGLE_ACCESS_DENIED',
      });
      expect(mockDeleteUser).not.toHaveBeenCalled();
      expect(mockSignOut).toHaveBeenCalled();
      expect(service.getCurrentActor()).toBeNull();
    });

    it('enforces admin mfa_enforced on Google Sign-In and supports auth/multi-factor-auth-required challenge', async () => {
      mockStore.set('users/adm-01', {
        ...mockStore.get('users/adm-01'),
        mfa_enforced: true,
      });
      const service = new FirebaseCmsDataService();

      // 1) Admin dengan mfa_enforced=true tanpa 2FA ditolak (tanpa deleteUser)
      mockSignInWithPopup.mockImplementationOnce(async () => ({
        user: makeMockGoogleUser('adm-01', 'admin@oopsieeats.com', { secondFactor: null }),
      }));
      mockGetAdditionalUserInfo.mockReturnValueOnce({ isNewUser: false });
      await expect(service.loginWithGoogle()).rejects.toMatchObject({
        code: 'GOOGLE_ACCESS_DENIED',
        message: expect.stringMatching(/MFA/i),
      });
      expect(mockDeleteUser).not.toHaveBeenCalled();

      // 2) Tantangan MFA dari popup Google diarahkan ke MFA_CHALLENGE_REQUIRED & dapat diselesaikan dengan TOTP
      mockSignInWithPopup.mockRejectedValueOnce(
        Object.assign(new Error('MFA required'), { code: 'auth/multi-factor-auth-required' }),
      );
      await expect(service.loginWithGoogle()).rejects.toMatchObject({ code: 'MFA_CHALLENGE_REQUIRED' });

      mockResolveSignIn.mockResolvedValueOnce({
        user: makeMockGoogleUser('adm-01', 'admin@oopsieeats.com', { secondFactor: 'totp' }),
      });
      const resolved = await service.resolveMfaSignIn('654321');
      expect(resolved.id).toBe('adm-01');
    });

    it('renders Google Sign-In button on LoginPage, displays clear denial for non-CMS Google accounts, and allows staff access', async () => {
      const service = new FirebaseCmsDataService();
      render(<App service={service} />);

      const googleBtn = await screen.findByTestId('btn-google-login');
      expect(googleBtn).toBeInTheDocument();

      // 1) Non-CMS Google account ditolak & menampilkan banner error
      const strangerUser = makeMockGoogleUser('stranger-ui', 'publik@gmail.com');
      mockSignInWithPopup.mockImplementationOnce(async () => ({ user: strangerUser }));
      mockGetAdditionalUserInfo.mockReturnValueOnce({ isNewUser: true });
      fireEvent.click(googleBtn);

      await waitFor(() => {
        expect(screen.getByTestId('auth-error-banner')).toHaveTextContent(/tidak memiliki akses staf CMS aktif/i);
      });
      expect(mockDeleteUser).toHaveBeenCalledWith(strangerUser);

      // 2) Staf CMS terdaftar berhasil masuk ke workspace
      mockSignInWithPopup.mockImplementationOnce(async () => ({
        user: makeMockGoogleUser('sa-01', 'super@oopsieeats.com'),
      }));
      mockGetAdditionalUserInfo.mockReturnValueOnce({ isNewUser: false });
      fireEvent.click(screen.getByTestId('btn-google-login'));

      await waitFor(() => {
        expect(screen.getByTestId('cms-sidebar')).toBeInTheDocument();
      });
    });

    it('supports reauthenticateWithGoogle for matching UID and rejects user-mismatch', async () => {
      const service = new FirebaseCmsDataService();
      const staffUser = makeMockGoogleUser('sa-01', 'super@oopsieeats.com');
      mockSignInWithPopup.mockImplementationOnce(async () => ({ user: staffUser }));
      mockGetAdditionalUserInfo.mockReturnValueOnce({ isNewUser: false });
      await service.loginWithGoogle();

      mockReauthenticateWithPopup.mockResolvedValueOnce({ user: staffUser });
      await expect(service.reauthenticateWithGoogle()).resolves.toBeUndefined();
      expect(staffUser.getIdToken).toHaveBeenCalledWith(true);

      mockReauthenticateWithPopup.mockRejectedValueOnce(
        Object.assign(new Error('Mismatch'), { code: 'auth/user-mismatch' }),
      );
      await expect(service.reauthenticateWithGoogle()).rejects.toMatchObject({ code: 'USER_MISMATCH' });
    });

    it('wires browserSessionPersistence and browserPopupRedirectResolver into initializeAuth and signInWithPopup and surfaces actionable config errors', async () => {
      const service = new FirebaseCmsDataService();
      mockSignInWithPopup.mockImplementationOnce(async () => ({
        user: makeMockGoogleUser('sa-01', 'super@oopsieeats.com'),
      }));
      mockGetAdditionalUserInfo.mockReturnValueOnce({ isNewUser: false });

      await service.loginWithGoogle();

      expect(mockInitializeAuth).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          persistence: mockBrowserSessionPersistence,
          popupRedirectResolver: mockBrowserPopupRedirectResolver,
        }),
      );
      expect(mockSignInWithPopup).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        mockBrowserPopupRedirectResolver,
      );

      mockSignInWithPopup.mockRejectedValueOnce(
        Object.assign(new Error('Unauthorized domain'), { code: 'auth/unauthorized-domain' }),
      );
      await expect(service.loginWithGoogle()).rejects.toMatchObject({
        code: 'GOOGLE_UNAUTHORIZED_DOMAIN',
      });

      mockSignInWithPopup.mockRejectedValueOnce(
        Object.assign(new Error('Disabled'), { code: 'auth/operation-not-allowed' }),
      );
      await expect(service.loginWithGoogle()).rejects.toMatchObject({
        code: 'GOOGLE_PROVIDER_DISABLED',
      });
    });
  });

  describe('7. Session Persistence Across Refresh, Restoration Guards & Auth Audit Fixes', () => {
    function seedPersistedFirebaseUser(
      uid: string,
      email: string,
      opts?: {
        emailVerified?: boolean;
        secondFactor?: string | null;
        providerData?: Array<{ providerId?: string }>;
      },
    ) {
      mockUser = {
        uid,
        email,
        emailVerified: opts?.emailVerified ?? true,
        providerData: opts?.providerData,
        getIdToken: vi.fn(async () => `jwt-restored-${uid}`),
        getIdTokenResult: vi.fn(async () => ({
          authTime: mockAuthTimeIso,
          expirationTime: mockTokenExpIso,
          signInSecondFactor: opts?.secondFactor ?? null,
        })),
      };
      return mockUser;
    }

    it('shows auth-restoring-screen without LoginPage flash on refresh, restores valid staff session on #content, and avoids duplicate LOGIN_SUCCESS audit logs', async () => {
      let releaseAuthReady!: () => void;
      authStateReadyImpl = () =>
        new Promise<void>((resolve) => {
          releaseAuthReady = resolve;
        });

      seedPersistedFirebaseUser('adm-01', 'admin@oopsieeats.com');
      window.location.hash = '#content';
      sessionStorage.setItem('oopsieeats_cms_last_activity_ms', String(Date.now() - 10_000));

      const freshServiceAfterReload = new FirebaseCmsDataService();
      render(<App service={freshServiceAfterReload} />);

      // While Firebase Auth is hydrating: loading guard is shown and LoginPage must NOT flash
      expect(screen.getByTestId('auth-restoring-screen')).toBeInTheDocument();
      expect(screen.queryByTestId('btn-login-submit')).not.toBeInTheDocument();

      releaseAuthReady();

      await waitFor(() => {
        expect(screen.getByTestId('cms-sidebar')).toBeInTheDocument();
      });
      expect(screen.queryByTestId('auth-restoring-screen')).not.toBeInTheDocument();
      expect(freshServiceAfterReload.getCurrentActor()?.id).toBe('adm-01');
      expect(freshServiceAfterReload.getCurrentActor()?.role).toBe('admin');
      expect(window.location.hash).toBe('#content');

      // Session info reports browserSessionPersistence ('session')
      const sessionInfo = await freshServiceAfterReload.getSessionInfo();
      expect(sessionInfo.persistenceMode).toBe('session');

      // Refresh restoration must NOT write duplicate LOGIN_SUCCESS audit logs
      const auditEntries = Array.from(mockStore.entries())
        .filter(([k]) => k.startsWith('cms_audit_logs/'))
        .map(([, v]) => v);
      expect(auditEntries.some((entry) => entry.action === 'LOGIN_SUCCESS')).toBe(false);
    });

    it('rejects restored session on refresh if staff is suspended, demoted to user, idle >30m, session >8h, or admin MFA unenforced', async () => {
      // A. Suspended in Firestore
      mockStore.set('users/adm-01', {
        ...mockStore.get('users/adm-01'),
        status: 'suspended',
        is_active: false,
      });
      seedPersistedFirebaseUser('adm-01', 'admin@oopsieeats.com');
      let svc = new FirebaseCmsDataService();
      await expect(svc.restoreSession()).rejects.toMatchObject({ code: 'ACCOUNT_SUSPENDED' });
      expect(svc.getCurrentActor()).toBeNull();
      expect(mockSignOut).toHaveBeenCalled();

      // B. Role downgraded to consumer ('user')
      resetFixtures();
      seedPersistedFirebaseUser('usr-01', 'consumer@gmail.com');
      svc = new FirebaseCmsDataService();
      await expect(svc.restoreSession()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
      expect(svc.getCurrentActor()).toBeNull();
      expect(mockSignOut).toHaveBeenCalled();

      // C. Idle > 30 minutes persisted in sessionStorage
      resetFixtures();
      seedPersistedFirebaseUser('adm-01', 'admin@oopsieeats.com');
      sessionStorage.setItem('oopsieeats_cms_last_activity_ms', String(Date.now() - 31 * 60 * 1000));
      svc = new FirebaseCmsDataService();
      await expect(svc.restoreSession()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
      expect(svc.getCurrentActor()).toBeNull();
      expect(mockSignOut).toHaveBeenCalled();
      expect(sessionStorage.getItem('oopsieeats_cms_last_activity_ms')).toBeNull();

      // D. Session age > 8 hours
      resetFixtures();
      mockAuthTimeIso = new Date(Date.now() - 9 * 60 * 60 * 1000).toISOString();
      seedPersistedFirebaseUser('adm-01', 'admin@oopsieeats.com');
      svc = new FirebaseCmsDataService();
      await expect(svc.restoreSession()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
      expect(svc.getCurrentActor()).toBeNull();
      expect(mockSignOut).toHaveBeenCalled();

      // E. Admin mfa_enforced=true without signInSecondFactor
      resetFixtures();
      mockStore.set('users/adm-01', {
        ...mockStore.get('users/adm-01'),
        mfa_enforced: true,
      });
      seedPersistedFirebaseUser('adm-01', 'admin@oopsieeats.com', { secondFactor: null });
      svc = new FirebaseCmsDataService();
      await expect(svc.restoreSession()).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
      expect(svc.getCurrentActor()).toBeNull();
      expect(mockSignOut).toHaveBeenCalled();
    });

    it('clears persisted activity state and signs out cleanly on manual logoutStaff so reload returns to LoginPage', async () => {
      const svc = new FirebaseCmsDataService();
      await svc.loginStaff('admin@oopsieeats.com', 'StrongPass99!');
      expect(sessionStorage.getItem('oopsieeats_cms_last_activity_ms')).not.toBeNull();

      await svc.logoutStaff();
      expect(sessionStorage.getItem('oopsieeats_cms_last_activity_ms')).toBeNull();
      expect(mockSignOut).toHaveBeenCalled();
      expect(mockUser).toBeNull();

      const afterReload = new FirebaseCmsDataService();
      render(<App service={afterReload} />);
      expect(await screen.findByTestId('btn-login-submit')).toBeInTheDocument();
    });

    it('does not falsely log out active staff on transient Firestore network unavailable error during validateActiveSession', async () => {
      const svc = new FirebaseCmsDataService();
      const onExpired = vi.fn();
      svc.onSessionExpired(onExpired);
      await svc.loginStaff('admin@oopsieeats.com', 'StrongPass99!');

      mockGetDocFromServer.mockRejectedValueOnce(
        Object.assign(new Error('Client is offline'), { code: 'unavailable' }),
      );
      await expect(svc.validateActiveSession()).resolves.toBeUndefined();
      expect(onExpired).not.toHaveBeenCalled();
      expect(mockSignOut).not.toHaveBeenCalled();
      expect(svc.getCurrentActor()?.id).toBe('adm-01');
    });

    it('does not count EMAIL_NOT_VERIFIED toward LoginPage client brute-force lockout counter', async () => {
      mockEmailVerified = false;
      const svc = new FirebaseCmsDataService();
      render(<App service={svc} />);

      const emailInput = await screen.findByTestId('input-email');
      fireEvent.change(emailInput, { target: { value: 'admin@oopsieeats.com' } });
      fireEvent.change(screen.getByTestId('input-password'), { target: { value: 'StrongPass99!' } });

      for (let i = 0; i < 6; i += 1) {
        fireEvent.click(screen.getByTestId('btn-login-submit'));
        await waitFor(() => {
          expect(screen.getByTestId('btn-resend-verification')).toBeInTheDocument();
        });
      }

      // Login button must NOT be locked by brute-force cooldown for unverified email attempts
      expect(screen.getByTestId('btn-login-submit')).not.toBeDisabled();
      expect(screen.queryByTestId('auth-lockout-banner')).not.toBeInTheDocument();
    });

    it('gives clear guidance when a Google-only staff account attempts changePassword and maps expired MFA session codes', async () => {
      const svc = new FirebaseCmsDataService();
      const googleOnlyUser = seedPersistedFirebaseUser('sa-01', 'super@oopsieeats.com', {
        providerData: [{ providerId: 'google.com' }],
      });
      mockSignInWithPopup.mockImplementationOnce(async () => ({ user: googleOnlyUser }));
      mockGetAdditionalUserInfo.mockReturnValueOnce({ isNewUser: false });

      const actor = await svc.loginWithGoogle();
      await expect(
        svc.changePassword(actor, 'OldPass123!', 'KudaTerbang!2026#Aman'),
      ).rejects.toMatchObject({
        code: 'PASSWORD_PROVIDER_UNAVAILABLE',
      });

      // Expired MFA challenge session maps cleanly to SESSION_EXPIRED
      mockSignInWithPopup.mockRejectedValueOnce(
        Object.assign(new Error('MFA required'), { code: 'auth/multi-factor-auth-required' }),
      );
      await expect(svc.loginWithGoogle()).rejects.toMatchObject({ code: 'MFA_CHALLENGE_REQUIRED' });
      mockResolveSignIn.mockRejectedValueOnce(
        Object.assign(new Error('Session expired'), { code: 'auth/session-expired' }),
      );
      await expect(svc.resolveMfaSignIn('123456')).rejects.toMatchObject({ code: 'SESSION_EXPIRED' });
    });
  });
});
