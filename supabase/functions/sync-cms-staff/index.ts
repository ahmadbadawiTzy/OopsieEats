import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { createRemoteJWKSet, jwtVerify } from "https://esm.sh/jose@5.9.6";

const FIREBASE_PROJECT_ID = "nutriview-943cd";
const FIREBASE_ISSUER = `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`;
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com"),
);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface FirestoreDoc {
  fields?: {
    role?: { stringValue?: string };
    status?: { stringValue?: string };
    is_active?: { booleanValue?: boolean };
    permissions?: { arrayValue?: { values?: Array<{ stringValue?: string }> } };
  };
}

function jsonResponse(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function fetchFirestoreUser(uid: string, firebaseIdToken: string): Promise<FirestoreDoc | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${encodeURIComponent(uid)}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${firebaseIdToken}` },
  });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore read failed (${res.status})`);
  }
  return (await res.json()) as FirestoreDoc;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse(405, { error: "Method not allowed" });
  }

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (!match) {
      return jsonResponse(401, { error: "Missing Firebase Authorization Bearer token" });
    }
    const firebaseToken = match[1].trim();

    // 1. Cryptographically verify Firebase ID Token via Google JWKS
    const { payload } = await jwtVerify(firebaseToken, FIREBASE_JWKS, {
      issuer: FIREBASE_ISSUER,
      audience: FIREBASE_PROJECT_ID,
    });
    const actorUid = typeof payload.sub === "string" ? payload.sub : "";
    if (!actorUid || payload.email_verified !== true) {
      return jsonResponse(403, { error: "Verified Firebase account required" });
    }

    // 2. Validate targetUid from request body (ignore any client-supplied role/permissions)
    const body = (await req.json().catch(() => ({}))) as { targetUid?: unknown };
    const targetUid = typeof body.targetUid === "string" ? body.targetUid.trim() : "";
    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(targetUid)) {
      return jsonResponse(400, { error: "Invalid targetUid" });
    }

    // 3. Read authoritative actor & target docs directly from Firestore
    const actorDoc = await fetchFirestoreUser(actorUid, firebaseToken);
    const actorRole = actorDoc?.fields?.role?.stringValue;
    const actorStatus = actorDoc?.fields?.status?.stringValue;
    const actorActive = actorDoc?.fields?.is_active?.booleanValue !== false;
    if (actorRole !== "super_admin" || actorStatus !== "active" || !actorActive) {
      return jsonResponse(403, { error: "Only active super_admin can synchronize staff permissions" });
    }

    const targetDoc = await fetchFirestoreUser(targetUid, firebaseToken);
    if (!targetDoc) {
      return jsonResponse(404, { error: "Target user not found in Firestore" });
    }

    const targetRole = targetDoc.fields?.role?.stringValue ?? "user";
    const targetStatus = targetDoc.fields?.status?.stringValue ?? "active";
    const targetActive = targetDoc.fields?.is_active?.booleanValue !== false;
    const rawPerms = (targetDoc.fields?.permissions?.arrayValue?.values ?? [])
      .map((v) => v.stringValue ?? "")
      .filter(Boolean);

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    if (!supabaseUrl || !serviceRoleKey) {
      return jsonResponse(500, { error: "Server Supabase configuration missing" });
    }
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const isCmsStaffRole =
      targetRole === "super_admin" || targetRole === "admin" || targetRole === "content_editor";

    if (!isCmsStaffRole || targetStatus !== "active" || !targetActive) {
      const { error } = await adminClient.from("cms_staff").delete().eq("uid", targetUid);
      if (error) {
        return jsonResponse(500, { error: `Failed to revoke cms_staff entry: ${error.message}` });
      }
      return jsonResponse(200, {
        ok: true,
        action: "removed",
        targetUid,
        syncedRole: targetRole,
        syncedPermissions: [],
      });
    }

    const sanitizedPermissions =
      targetRole === "content_editor"
        ? rawPerms.filter((p) => p === "articles:publish")
        : targetRole === "admin"
          ? rawPerms.filter((p) => p === "users:profile_photo.read")
          : [];

    const { error } = await adminClient.from("cms_staff").upsert(
      {
        uid: targetUid,
        role: targetRole,
        permissions: sanitizedPermissions,
      },
      { onConflict: "uid" },
    );

    if (error) {
      return jsonResponse(500, { error: `Failed to upsert cms_staff: ${error.message}` });
    }

    return jsonResponse(200, {
      ok: true,
      action: "upserted",
      targetUid,
      syncedRole: targetRole,
      syncedPermissions: sanitizedPermissions,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Sync failed";
    return jsonResponse(500, { error: message });
  }
});
