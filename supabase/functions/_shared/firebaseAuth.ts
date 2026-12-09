import { createRemoteJWKSet, jwtVerify } from 'https://esm.sh/jose@5.9.6';
import {
  decodeFirestoreActor,
  evaluateActorMfaAndStatus,
  extractBearerToken,
  FirestoreActorRecord,
  SESSION_MAX_AGE_SECONDS,
  validateFirebaseTokenClaims,
  VerifiedFirebaseClaims,
} from './securityCore.ts';

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);

const APP_CHECK_JWKS = createRemoteJWKSet(
  new URL('https://firebaseappcheck.googleapis.com/v1/jwks'),
);

export interface AuthenticatedFirebaseRequest {
  firebaseToken: string;
  claims: VerifiedFirebaseClaims;
  actor: FirestoreActorRecord;
}

export async function verifyOptionalAppCheck(
  req: Request,
  projectNumber: string,
  enforce: boolean,
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!enforce) {
    return { ok: true };
  }
  const appCheckToken = (req.headers.get('X-Firebase-AppCheck') ?? '').trim();
  if (!appCheckToken) {
    return { ok: false, status: 401, error: 'Header X-Firebase-AppCheck wajib disertakan.' };
  }
  if (!projectNumber) {
    return { ok: false, status: 500, error: 'Konfigurasi server App Check belum lengkap.' };
  }
  try {
    await jwtVerify(appCheckToken, APP_CHECK_JWKS, {
      algorithms: ['RS256'],
      issuer: `https://firebaseappcheck.googleapis.com/${projectNumber}`,
      audience: `projects/${projectNumber}`,
    });
    return { ok: true };
  } catch {
    return { ok: false, status: 401, error: 'Token Firebase App Check tidak valid atau kedaluwarsa.' };
  }
}

export async function fetchFirestoreUserFields(
  projectId: string,
  uid: string,
  firebaseIdToken: string,
): Promise<Record<string, Record<string, unknown>> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/users/${encodeURIComponent(uid)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${firebaseIdToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore lookup failed (${res.status})`);
  }
  const doc = (await res.json()) as { fields?: Record<string, Record<string, unknown>> };
  return doc.fields ?? null;
}

export async function authenticateCmsRequest(
  req: Request,
  options: {
    firebaseProjectId: string;
    maxSessionAgeSeconds?: number;
    enforceAppCheck?: boolean;
    firebaseProjectNumber?: string;
  },
): Promise<{ ok: true; auth: AuthenticatedFirebaseRequest } | { ok: false; status: number; error: string }> {
  const appCheckResult = await verifyOptionalAppCheck(
    req,
    options.firebaseProjectNumber ?? '',
    Boolean(options.enforceAppCheck),
  );
  if (!appCheckResult.ok) {
    return appCheckResult;
  }

  const firebaseToken = extractBearerToken(req.headers.get('Authorization'));
  if (!firebaseToken) {
    return { ok: false, status: 401, error: 'Missing or malformed Firebase Authorization Bearer token.' };
  }

  let payload: Record<string, unknown>;
  try {
    const verified = await jwtVerify(firebaseToken, FIREBASE_JWKS, {
      algorithms: ['RS256'],
      issuer: `https://securetoken.google.com/${options.firebaseProjectId}`,
      audience: options.firebaseProjectId,
    });
    payload = verified.payload as Record<string, unknown>;
  } catch {
    return { ok: false, status: 401, error: 'Token Firebase tidak valid atau kedaluwarsa.' };
  }

  const claimsCheck = validateFirebaseTokenClaims(payload, {
    maxSessionAgeSeconds: options.maxSessionAgeSeconds ?? SESSION_MAX_AGE_SECONDS,
    requireEmailVerified: true,
  });
  if (!claimsCheck.ok) {
    return claimsCheck;
  }

  const fields = await fetchFirestoreUserFields(
    options.firebaseProjectId,
    claimsCheck.claims.uid,
    firebaseToken,
  );
  const actor = decodeFirestoreActor(fields ?? undefined);
  const statusCheck = evaluateActorMfaAndStatus(actor, claimsCheck.claims);
  if (!statusCheck.allowed || !actor) {
    return { ok: false, status: statusCheck.status, error: statusCheck.error ?? 'Akses ditolak.' };
  }

  return {
    ok: true,
    auth: {
      firebaseToken,
      claims: claimsCheck.claims,
      actor,
    },
  };
}
