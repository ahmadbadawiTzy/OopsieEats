# OopsieEats Mobile & Web CMS Separation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or parallel role-scoped subagents to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separate OopsieEats into a pure consumer Flutter mobile app (`frontend/`) with zero Admin CMS code and a standalone, RBAC-protected Web CMS (`web-cms/`) backed by hardened Firestore Security Rules and Supabase Storage RLS.

**Architecture:** Decouple `UserRole` (`user`, `super_admin`, `admin`, `content_editor`) from `AccountStatus` (`pending_profile`, `active`, `suspended`, `deleted`) with backward-compatible dual-read/dual-write on Firestore `users/{uid}`. Remove all 11 files in `frontend/lib/features/admin/**` and all admin routes/providers/menus from Flutter Mobile, and build a modular Vite + React + TypeScript Web CMS in `web-cms/` connecting to the existing Firebase (`nutriview-943cd`) and Supabase (`food-history-images`) backend.

**Tech Stack:** Flutter 3.47 / Dart 3.13 (`provider`, `firebase_auth`, `cloud_firestore`, `supabase_flutter`), Web CMS (Vite, React 18, TypeScript, Vitest, Testing Library, `firebase`, `@supabase/supabase-js`, Lucide rounded icons), Firestore Security Rules v2, PostgreSQL / Supabase Storage RLS.

**Spec:** `docs/superpowers/specs/2026-11-27-mobile-web-cms-separation-design.md`

## Global Constraints

- Brand identity preserved: `OopsieEats`, Editorial Neo-Brutalism (`#FBF9F4` canvas, `#FFFFFF` paper, `#F0ECE1` recess, `#111111` ink, `#CCFF00` lime, `#FFD600` hazard, `#1D4ED8` cobalt, `#FF6B00` tangerine, `#C4B5FD` lilac, `#15803D` green, `#DC2626` alert).
- Strictly ZERO pink colors and ZERO emoji as UI icons in both Mobile and Web CMS.
- Android Application ID (`com.oopsieeats.app`), Firebase project (`nutriview-943cd`), Supabase project (`rnfvudxqcwcwilcyicow`), and release signing key remain unchanged.
- Do NOT deploy Firestore rules, modify live Supabase policies, delete production data, or upload/publish to Google Play Console without explicit user approval.

## Review Focus

- Legacy Firestore `users/{uid}` documents without a `status` field must resolve `accountStatus` deterministically from `is_active` and `is_profile_complete` without breaking existing logins.
- Flutter Mobile must have zero remaining references to `features/admin`, `AdminRepository`, `AdminDashboardScreen`, `AppRoutes.adminDashboard`, or `AppRoutes.adminLogin`, and must strip transitive `USE_BIOMETRIC` / `USE_FINGERPRINT` permissions in `AndroidManifest.xml`.
- `admin` role in Web CMS and `firestore.rules` must be blocked from mutating `super_admin`, `admin`, or `content_editor` accounts or escalating permissions.
- `content_editor` role in Web CMS and `firestore.rules` must be blocked from publishing articles unless granted `articles:publish`, and blocked from User Management, Staff Management, and System Config.
- `scripts/supabase_storage_rls.sql` must drop all 8 live legacy permissive policies (`NutriView Client *` and `Users can ... their own food images`) before creating JWT-verified policies.

---

### Task 1: RBAC & Backend Security Rules (`RBAC & Security Engineer`)

**Files:**
- Modify: `firestore.rules`
- Modify: `scripts/supabase_storage_rls.sql`
- Create: `scripts/migrate_rbac_roles_and_status.js`

- [ ] **Step 1:** Update `firestore.rules` to support the 4 canonical roles (`user`, `super_admin`, `admin`, `content_editor`), 4 account statuses (`pending_profile`, `active`, `suspended`, `deleted`), article workflow statuses (`draft`, `in_review`, `published`, `archived`), `cms_config/{configId}`, and strict least-privilege rules preventing `admin` from modifying staff/Super Admin and preventing `content_editor` from unauthorized publishing or user management.
- [ ] **Step 2:** Validate `firestore.rules` syntax and semantics.
- [ ] **Step 3:** Update `scripts/supabase_storage_rls.sql` to explicitly `DROP POLICY IF EXISTS` all 8 legacy policies found in live Supabase (`NutriView Client Select/Upload/Update/Delete` and `Users can view/upload/update/delete their own food images`) and enforce Firebase JWT ownership (`oopsieeats_is_firebase_owner`) + CMS media folder policy.
- [ ] **Step 4:** Create non-destructive migration & rollback utility `scripts/migrate_rbac_roles_and_status.js` (supports `--dry-run`, `--apply`, `--rollback`, and `--promote-super-admin=<email>`).

---

### Task 2: Flutter Consumer Mobile App Refactoring (`Flutter Consumer App Engineer`)

**Files:**
- Delete: `frontend/lib/features/admin/**` (all 11 files)
- Delete: `frontend/test/admin_repository_test.dart`, `frontend/test/admin_dashboard_screen_test.dart`
- Modify: `frontend/lib/data/models/user.dart`
- Modify: `frontend/lib/data/repositories/auth_repository.dart`
- Modify: `frontend/lib/data/repositories/profile_repository.dart`
- Modify: `frontend/lib/features/auth/providers/auth_provider.dart`
- Modify: `frontend/lib/features/auth/screens/login_screen.dart`
- Modify: `frontend/lib/features/splash/screens/splash_screen.dart`
- Modify: `frontend/lib/features/dashboard/screens/dashboard_screen.dart`
- Modify: `frontend/lib/features/profile/screens/profile_screen.dart`
- Modify: `frontend/lib/features/scanner/screens/meal_result_screen.dart`
- Modify: `frontend/lib/features/meals/screens/meal_detail_screen.dart`
- Modify: `frontend/lib/core/routes.dart`
- Modify: `frontend/lib/main.dart`
- Modify: `frontend/android/app/src/main/AndroidManifest.xml`
- Modify/Create Tests: `frontend/test/consumer_only_mobile_test.dart` and update affected tests in `frontend/test/`

- [ ] **Step 1:** Update `User` model (`user.dart`) with `UserRole` (`user`, `super_admin`, `admin`, `content_editor`) and `AccountStatus` (`pending_profile`, `active`, `suspended`, `deleted`) with backward-compatible `fromJson`/`toJson` dual-read/dual-write.
- [ ] **Step 2:** Delete all 11 files in `frontend/lib/features/admin/**` and remove `AppRoutes.adminLogin` & `AppRoutes.adminDashboard` from `routes.dart` and `main.dart`.
- [ ] **Step 3:** Remove all Admin UI shortcuts, badges, and routing branches from `main.dart`, `auth_provider.dart`, `auth_repository.dart`, `login_screen.dart`, `splash_screen.dart`, `dashboard_screen.dart`, and `profile_screen.dart`. If a non-consumer staff role attempts to log in or if an account is `suspended`/`deleted`, handle cleanly without any CMS access in mobile.
- [ ] **Step 4:** Add `tools:node="remove"` for `android.permission.USE_BIOMETRIC` and `android.permission.USE_FINGERPRINT` in `frontend/android/app/src/main/AndroidManifest.xml`, and wrap the 3-column macro values in `FittedBox(fit: BoxFit.scaleDown)` in `meal_result_screen.dart`, `meal_detail_screen.dart`, and `profile_screen.dart`.
- [ ] **Step 5:** Update existing tests and add `frontend/test/consumer_only_mobile_test.dart` proving zero Admin routes/menus/repositories exist and all consumer flows pass (`flutter analyze` 0 issues, `flutter test` 100% pass).

---

### Task 3: Standalone OopsieEats Web CMS (`Web CMS Engineer` & `UI/UX Designer`)

**Files:**
- Create: `web-cms/package.json`, `web-cms/tsconfig.json`, `web-cms/vite.config.ts`, `web-cms/index.html`
- Create: `web-cms/src/types/rbac.ts`, `web-cms/src/types/models.ts`
- Create: `web-cms/src/core/rbac.ts`, `web-cms/src/core/atwater.ts`, `web-cms/src/core/firebase.ts`, `web-cms/src/core/supabase.ts`
- Create: `web-cms/src/services/cmsRepository.ts`
- Create: `web-cms/src/context/AuthContext.tsx`
- Create: `web-cms/src/components/Layout.tsx`, `web-cms/src/components/NeoComponents.tsx`
- Create: `web-cms/src/pages/LoginPage.tsx`, `web-cms/src/pages/DashboardPage.tsx`, `web-cms/src/pages/UsersPage.tsx`, `web-cms/src/pages/FoodsPage.tsx`, `web-cms/src/pages/ContentPage.tsx`, `web-cms/src/pages/MediaPage.tsx`, `web-cms/src/pages/StaffAccessPage.tsx`
- Create: `web-cms/src/App.tsx`, `web-cms/src/main.tsx`, `web-cms/src/styles/neo-cms.css`
- Create: `web-cms/src/__tests__/rbac_and_cms.test.tsx`

- [ ] **Step 1:** Scaffold `web-cms/` with Vite + React + TypeScript + Vitest + Firebase/Supabase SDKs and Editorial Neo-Brutalism design tokens matching OopsieEats (`neo-cms.css`, WCAG AA verified, zero pink, zero emoji icons).
- [ ] **Step 2:** Implement `rbac.ts` (4 roles, 4 account statuses, full permission matrix, role hierarchy guards) and `atwater.ts` (Atwater $(4P + 4C + 9F)$ validation & 30% tolerance gate).
- [ ] **Step 3:** Implement `cmsRepository.ts` & `AuthContext.tsx` with staff authentication (rejecting `role === 'user'` and `status === 'suspended' | 'deleted'`), session expiration handling, immutable audit log recording on every mutation/role change, and Firestore/Supabase Storage integration.
- [ ] **Step 4:** Build all 6 permission-aware Web CMS modules:
  1. **Dashboard** (user summary, content summary, activity metrics, operational status)
  2. **User Management** (list, search/filter, non-sensitive detail modal, activate/suspend with mandatory reason & confirmation)
  3. **Food Management** (catalog, per-100g macros, categories/YOLO class, live Atwater simulator & CRUD validation)
  4. **Content Management** (articles with `draft` -> `in_review` -> `published` -> `archived` workflow, categories manager, announcements manager)
  5. **Media Management** (Supabase Storage upload with 5MB/MIME validation, copy URL, permission-aware delete)
  6. **Staff & Access Management** (`super_admin`-only staff role & granular permission editor, system config, and immutable Audit Log viewer)
- [ ] **Step 5:** Run `npm test` (Vitest suite covering all roles, permissions, route guards, Atwater validation, CRUD, audit logs, and unauthorized rejection) and `npm run build` (`tsc && vite build`).

---

### Task 4: End-to-End QA, Release Build & Compatibility Audit (`QA & Regression Engineer` & `Release Compatibility Auditor`)

- [ ] **Step 1:** Run full Flutter static analysis, unit/widget test suite, and `./scripts/validate_release.sh` to build the consumer-only `app-release.aab` (`1.0.1+2003`) and verify zero `USE_BIOMETRIC` / `USE_FINGERPRINT` in merged manifest and zero Admin CMS code in mobile.
- [ ] **Step 2:** Run full Web CMS typecheck, Vitest test suite, and production build verification.
- [ ] **Step 3:** Dispatch independent final audit subagent to verify all 12 Definition of Done items and compile the factual 13-section Final Report.
