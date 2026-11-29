# OopsieEats Mobile & Web CMS Separation — Architecture & RBAC Design Specification

**Date:** 2026-11-27  
**Project:** OopsieEats (`/home/ahmadbadawi/Documents/CodinganKu/Flutter/OopsieEats`)  
**Firebase Project:** `nutriview-943cd`  
**Supabase Storage Bucket:** `food-history-images` (`rnfvudxqcwcwilcyicow`)  
**Android Application ID:** `com.oopsieeats.app` (Unchanged)

---

## 1. Intent & Architectural Separation

OopsieEats is restructured from a monolithic Flutter application (where a 6,934-line Admin CMS was bundled inside the consumer APK/AAB) into two strictly separated products sharing the same Firebase + Supabase backend cleanly:

1. **OopsieEats Mobile (`frontend/` — Flutter Consumer App):**
   - Strictly for consumer nutrition tracking (`role: 'user'`).
   - Zero Admin CMS screens, widgets, modals, repositories, providers, routes, or menu items.
   - Retains Conventional Authentication (Firebase persistent session, Email/Password, Google Sign-In, Password Reset, Re-authenticated Account Deletion), Onboarding, Complete Profile, Food Scanner (on-device YOLO/TFLite), Portion Input, Meal History/Detail, Daily Calorie & Macro Dashboard, Nutrition Articles/Announcements reader, and User Profile.
2. **OopsieEats Web CMS (`web-cms/` — Vite + React + TypeScript Management Platform):**
   - The single operational and content management platform for OopsieEats staff (`super_admin`, `admin`, `content_editor`).
   - Enforces strict Role-Based Access Control (RBAC) in both the client routing/UI layer and backend security rules (`firestore.rules` & `scripts/supabase_storage_rls.sql`).
   - Styled with OopsieEats Professional Editorial Neo-Brutalism (`NeoTokens` parity: warm canvas `#FBF9F4`, paper `#FFFFFF`, recess `#F0ECE1`, ink `#111111`, lime `#CCFF00`, hazard `#FFD600`, cobalt `#1D4ED8`, tangerine `#FF6B00`, lilac `#C4B5FD`, forest green `#15803D`, alert `#DC2626`; zero pink, zero emoji icons, WCAG AA >= 4.5:1).

---

## 2. Decoupled Role & Account Status Model

### 2.1 Four Canonical Roles (`role`)

| Role | Target Product | Capabilities & Hard Boundaries |
| :--- | :--- | :--- |
| `user` | **OopsieEats Mobile** | Register/login, complete physical biodata, scan food, log & view personal meals, view published articles & active announcements, manage own profile. **Strictly blocked from Web CMS.** |
| `super_admin` | **OopsieEats Web CMS** | Full administrative control: manage all CMS staff accounts (`super_admin`, `admin`, `content_editor`), assign roles & granular permissions, manage system configuration (`cms_config`), inspect full immutable audit logs (`cms_audit_logs`), plus all `admin` and `content_editor` capabilities. |
| `admin` | **OopsieEats Web CMS** | Manage consumer `user` accounts (search, inspect non-sensitive details, activate/suspend with reason), full CRUD on `foods` (with Atwater validation), `cms_categories`, `cms_articles` (draft/review/publish/archive), `cms_announcements`, `cms_media`, and read operational audit logs. **Cannot create, modify, suspend, or delete `super_admin` or other staff roles, and cannot grant permissions outside its own scope.** |
| `content_editor` | **OopsieEats Web CMS** | Create and edit educational articles (`cms_articles`), manage article drafts and submit for review (`status: 'draft' | 'in_review'`), manage categories & upload media assets if permitted. **Cannot publish articles unless explicitly granted `article:publish` permission (`can_publish === true`), and strictly cannot access User Management, Staff & Access Management, System Config, or delete accounts.** |

### 2.2 Four Canonical Account Statuses (`status`)

Account lifecycle state is strictly separated from `role`:

| Account Status (`status`) | Meaning | Legacy Dual-Write Mapping (`is_active`, `is_profile_complete`) |
| :--- | :--- | :--- |
| `pending_profile` | Newly registered consumer account that has not yet completed mandatory physical biodata. | `status: 'pending_profile'`, `is_active: true`, `is_profile_complete: false` |
| `active` | Active consumer (with completed biodata) or active CMS staff member. | `status: 'active'`, `is_active: true`, `is_profile_complete: true` |
| `suspended` | Deactivated/suspended by an authorized administrator (`deactivation_reason` recorded). Blocked at login & rules level. | `status: 'suspended'`, `is_active: false` |
| `deleted` | Soft-deleted tombstone record (or prior to hard purge). Blocked at login & rules level. | `status: 'deleted'`, `is_active: false` |

### 2.3 Backward-Compatible Resolution for Existing Firestore Documents

For any legacy `users/{uid}` document in Firestore where `status` is not yet present:
1. If `data.status` is in `['pending_profile', 'active', 'suspended', 'deleted']` -> use `data.status` (except if `data.is_active == false`, which always resolves to `'suspended'` unless `'deleted'`).
2. Otherwise (legacy fallback):
   - If `data.is_active == false` -> `'suspended'`
   - Else if `data.role == 'user'` and `!isProfileComplete(data)` -> `'pending_profile'`
   - Else -> `'active'`

---

## 3. Granular Permission Matrix (RBAC)

```text
Permission Key            | user | content_editor        | admin | super_admin
--------------------------+------+-----------------------+-------+------------
cms:access                |  NO  | YES                   |  YES  |     YES
dashboard:view            |  NO  | YES (content summary) |  YES  |     YES
users:read                |  NO  | NO                    |  YES  |     YES
users:suspend             |  NO  | NO                    |  YES* |     YES
foods:read                |  YES | YES                   |  YES  |     YES
foods:write               |  NO  | NO                    |  YES  |     YES
foods:delete              |  NO  | NO                    |  YES  |     YES
categories:write          |  NO  | YES                   |  YES  |     YES
articles:write_draft      |  NO  | YES                   |  YES  |     YES
articles:submit_review    |  NO  | YES                   |  YES  |     YES
articles:publish          |  NO  | CONDITIONAL**         |  YES  |     YES
articles:archive          |  NO  | NO                    |  YES  |     YES
articles:delete           |  NO  | NO                    |  YES  |     YES
announcements:write       |  NO  | NO                    |  YES  |     YES
media:upload              |  NO  | YES                   |  YES  |     YES
media:delete              |  NO  | NO (own draft only)   |  YES  |     YES
staff:manage              |  NO  | NO                    |  NO   |     YES
permissions:manage        |  NO  | NO                    |  NO   |     YES
system_config:manage      |  NO  | NO                    |  NO   |     YES
audit_logs:read           |  NO  | NO                    |  YES  |     YES
```
*\* `admin` can only activate/suspend accounts where `target.role == 'user'`. `admin` cannot modify `super_admin`, `admin`, or `content_editor` accounts.*  
*\*\* `content_editor` cannot publish (`status: 'published'`) unless `permissions` array on their `users/{uid}` document (managed only by `super_admin`) explicitly includes `'articles:publish'`.*

---

## 4. Backend Security Rules Design (`firestore.rules` & `scripts/supabase_storage_rls.sql`)

1. **Firestore Security Rules (`firestore.rules`):**
   - Never trust client-supplied claims; always look up `get(/databases/$(database)/documents/users/$(request.auth.uid)).data`.
   - Helper functions:
     - `isActiveAccount(docData)`: `docData.is_active == true && (!('status' in docData) || docData.status in ['active', 'pending_profile'])`
     - `isActiveUser()`: signed in, user doc exists, and `isActiveAccount(getUserData())`
     - `isSuperAdmin()`: `isActiveUser() && getUserData().role == 'super_admin'`
     - `isAdminOrAbove()`: `isActiveUser() && getUserData().role in ['super_admin', 'admin']`
     - `isCmsStaff()`: `isActiveUser() && getUserData().role in ['super_admin', 'admin', 'content_editor']`
     - `canEditorPublish()`: `isAdminOrAbove() || (isCmsStaff() && 'permissions' in getUserData() && getUserData().permissions is list && 'articles:publish' in getUserData().permissions)`
   - Self-registration (`users/{userId}` create): strictly forces `role == 'user'`, `is_active == true`, `(!('status' in data) || data.status in ['pending_profile', 'active'])`, and `!('permissions' in data)`.
   - Owner profile update (`users/{userId}` update): owner cannot change `role`, `is_active`, `permissions`, `deactivation_reason`, or transition `status` to anything other than `'pending_profile'` / `'active'`.
   - Admin user management (`users/{userId}` update by `admin`): `admin` can ONLY update documents where `resource.data.role == 'user'` and `request.resource.data.role == 'user'` and `!('permissions' in request.resource.data)`. Only `super_admin` can change `role` or `permissions` or modify staff accounts!
   - `cms_articles/{articleId}`:
     - `read`: `(isActiveUser() && resource.data.status == 'published') || isCmsStaff()`
     - `create, update`: `isAdminOrAbove() || (isCmsStaff() && (request.resource.data.status in ['draft', 'in_review'] || (request.resource.data.status == 'published' && canEditorPublish())))`
     - `delete`: `isAdminOrAbove()`
   - `foods/{foodId}` & `cms_announcements/{announcementId}`: write restricted to `isAdminOrAbove()`.
   - `cms_categories/{categoryId}` & `cms_media/{mediaId}`: create/update allowed for `isCmsStaff()`; delete restricted to `isAdminOrAbove()`.
   - `cms_config/{configId}`: read for `isCmsStaff()`, write strictly `isSuperAdmin()`.
   - `cms_audit_logs/{logId}`: read for `isAdminOrAbove()`, create for `isCmsStaff()` with `performed_by == request.auth.uid`, update/delete `false`.

2. **Supabase Storage RLS (`scripts/supabase_storage_rls.sql`):**
   - Explicitly drops ALL 8 legacy policies found in live production (`"NutriView Client Select"`, `"NutriView Client Upload"`, `"NutriView Client Update"`, `"NutriView Client Delete"`, `"Users can view their own food images"`, `"Users can upload their own food images"`, `"Users can update their own food images"`, `"Users can delete their own food images"`) plus the 4 `"Users can ... their own media"` policies.
   - Replaces them with strict Firebase Third-Party Auth JWT validation (`public.oopsieeats_is_firebase_owner(name)` for user folders `{uid}/...` and `public.oopsieeats_is_cms_media_path(name)` for `cms-media/{uid}/...`).
