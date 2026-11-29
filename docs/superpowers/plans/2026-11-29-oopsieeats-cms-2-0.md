# OopsieEats CMS 2.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans / superpowers:test-driven-development / superpowers:verification-before-completion to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transform OopsieEats Web CMS into a secure, beginner-friendly, WCAG 2.2 AA Professional Neo-Brutalist Food & Nutrition Operations Platform fully aligned with the Flutter mobile application.

**Architecture:** Preserve React + TypeScript + Vite + Firebase Auth + Cloud Firestore + Supabase Storage + Vercel ($0 Spark Tier). Harden trust boundaries (`firestore.rules`, Supabase Storage RLS, CSP), fix all 6 critical production defects in `cmsRepository.ts` / `AuthContext.tsx`, introduce reusable accessible Neo-Brutalist primitives (zero new heavy dependencies), and upgrade all 6 operational modules + beginner onboarding/help.

**Tech Stack:** React 18, TypeScript 5, Vite 5, Vitest + Testing Library, Lucide React, Firebase Web SDK v10, Supabase JS v2, Firebase Firestore Emulator.

**Spec:** Artifact `cms_2_0_audit_report.md` & `cms_2_0_design_proposal.md`.

## Global Constraints

- Working branch: `feat/current-updates` ONLY (never modify `main`, never force push).
- Zero breaking changes to Flutter mobile app (`frontend/`): `foods` (`is_active: true`, per-100g fields, 29 `yolo_class`), `cms_articles` (`status: 'published'`, integer `category_id`, `excerpt`, public HTTPS `cover_image_url`), `cms_categories` (integer `id`), `cms_announcements` (`is_active: true`), `users/{uid}` (never delete or alter consumer accounts).
- Official OopsieEats branding only (lime-green apple logo `#CCFF00` / `#16A34A` / `#111111`); zero NutriView branding; zero Unicode emojis in UI.
- Unslop Professional Neo-Brutalist design system: 4px spacing scale, WCAG 2.2 AA contrast (>= 4.5:1), sentence case labels, no weight 800/900 overuse, no exclamation marks or greeting headlines, no Sparkles icon on non-AI features, 1 icon family (Lucide 18px), zero fake metrics or hardcoded status panels.
- Zero new npm dependencies; Ponytail minimalism (reuse shared primitives and validators).
- Every behavioral change follows TDD (Red -> Green -> Refactor) and verification-before-completion.

## Review Focus

1. Empty/missing optional fields on Firestore `setDoc` (`undefined` values) must be stripped before write so Firebase SDK v10 never throws `Unsupported field value: undefined`.
2. Consumer role (`user`) and low-privilege `staff` must be blocked at Firestore Rules from audit log blinding (`zzzz...` IDs), actor spoofing, cross-author article overwrites, and `users/{uid}` post-create `uid`/`id` injection.
3. Bulk CSV import/export in `FoodsPage` must escape formula injection (`=`, `+`, `-`, `@`, tab, CR) on export and reject malformed/duplicate rows cleanly on import preview.
4. Mobile viewport (360px) and keyboard-only users (`Escape` to close modals, visible `:focus-visible`, `aria-current="page"`, `prefers-reduced-motion`) must work without horizontal overflow or focus traps breaking.
5. Unsaved form edits must warn before module switch or logout, and sensitive actions after 5 minutes must open `ReauthModal` instead of silently force-logging out the staff member.

---

### Task 1: Hardening `firestore.rules` + Emulator Exploit Tests & Supabase Storage RLS SQL

**Files:**
- Modify: `firestore.rules`
- Modify: `scripts/test_firestore_rules_emulator.mjs`
- Modify: `scripts/supabase_storage_rls.sql`
- Modify: `scripts/local-supabase/migrations/20261128120000_oopsieeats_storage_rls.sql`
- Modify: `scripts/supabase_rls_test_cases.mjs`

**Interfaces:**
- Produces: Hardened Firestore rules supporting `staff` food create/update (no delete), `staff` self `ACCOUNT_PASSWORD_CHANGE`, `super_admin` cross-owner `cms_media` delete, `status: 'active'` on `STAFF_ROLE_UPDATE`, strict `logId` pattern, `author_id` ownership/immutability, `https://` URLs, and full field type/size validation.
- Produces: Hardened Supabase Storage RLS SQL blocking non-staff writes to `cms-media/`, enforcing `email_verified` & `auth_time <= 8h`, adding `cms-public-media` bucket policies, and allowing `super_admin` moderation delete.

- [ ] Step 1: Add failing exploit test cases to `scripts/test_firestore_rules_emulator.mjs` (users `uid`/`id` update bypass, `cms_audit_logs` `zzzz...` ID blinding & bloat `new_role`, `cms_articles` non-string `content_markdown` & cross-author overwrite, `cover_image_url` `javascript:` scheme, `staff` `ACCOUNT_PASSWORD_CHANGE` & `foods` create/update allowed while delete denied, `super_admin` cross-owner media delete, `STAFF_ROLE_UPDATE` promoting `pending_profile` -> `active`).
- [ ] Step 2: Run `firebase emulators:exec --only firestore "node scripts/test_firestore_rules_emulator.mjs"` and verify new tests FAIL as expected.
- [ ] Step 3: Apply security hardening to `firestore.rules` following `firestore-rules-creation` Devil's Advocate checklist.
- [ ] Step 4: Re-run Firestore emulator test suite and verify 100% PASS.
- [ ] Step 5: Update `scripts/supabase_storage_rls.sql`, local migration, and `scripts/supabase_rls_test_cases.mjs` to close `cms-media/` consumer write, enforce `email_verified`/`auth_time`, and define `cms-public-media`.
- [ ] Step 6: Commit Task 1.

---

### Task 2: Core Security Utilities, RBAC `staff` Update, `cmsRepository.ts` Hardening, `AuthContext` & `vercel.json`

**Files:**
- Create: `web-cms/src/core/security.ts`
- Create: `web-cms/src/core/yoloClasses.ts`
- Modify: `web-cms/src/types/models.ts`
- Modify: `web-cms/src/core/rbac.ts`
- Modify: `web-cms/src/core/supabase.ts`
- Modify: `web-cms/src/services/cmsRepository.ts`
- Modify: `web-cms/src/context/AuthContext.tsx`
- Modify: `web-cms/vercel.json`
- Modify: `docs/reports/OOPSIEEATS_FULL_SECURITY_AUDIT_AND_DEPLOYMENT_REPORT.md` (redact PII emails/UIDs)
- Test: `web-cms/src/__tests__/security_and_cms2_core.test.ts`

**Interfaces:**
- Produces in `core/security.ts`: `validateImageMagicBytes(file: File): Promise<{ valid: boolean; detectedMime?: string; message: string }>`, `isSafeHttpsUrl(url: string): boolean`, `escapeCsvCell(value: unknown): string`, `buildSafeCsv(headers: string[], rows: unknown[][]): string`, `parseFoodImportPayload(raw: string, existingFoods: CmsFoodRecord[], maxDeviationPercent: number): FoodImportPreview`, `formatWibDateTime(iso?: string): string`, `stripUndefined<T extends Record<string, unknown>>(obj: T): Partial<T>`.
- Produces in `core/yoloClasses.ts`: `YOLO_FOOD_CLASSES: readonly string[]` (exact 29 classes from `frontend/assets/models/classes.txt`).
- Produces in `CmsDataService`: `reauthenticateStaff(password: string): Promise<void>`, `getSessionInfo(): CmsSessionInfo`, `bulkUpsertFoods(actor, foods): Promise<{ imported: number; failed: number }>`, `toggleFoodActive(actor, foodId, isActive, reason?): Promise<CmsFoodRecord>`, `toggleAnnouncementActive(actor, id, isActive): Promise<CmsAnnouncementRecord>`, plus `CmsFoodRecord` extended with `name_en?`, `serving_size_g?`, `source?`, `deactivation_reason?`, `has_nutrition_data?`, `created_at?`.
- Produces in `AuthContext`: `toast`, `showToast`, `clearToast`, `moduleFilter`, `navigateWithFilter`, `isDirty`, `setIsDirty`, `requestReauth`, `reauthState`.

- [ ] Step 1: Write failing unit tests in `web-cms/src/__tests__/security_and_cms2_core.test.ts` covering magic-byte validation, HTTPS URL guard, CSV formula injection escaping, food CSV/JSON import parser + duplicate detection, `stripUndefined`, `staff` permissions (`foods:write` allowed, `foods:delete` denied), `refreshMediaSignedUrl` not writing `signed_url` to Firestore, and `setDoc` undefined stripping on `upsertArticle`.
- [ ] Step 2: Run Vitest on the new test file and verify expected failures.
- [ ] Step 3: Implement `security.ts`, `yoloClasses.ts`, `models.ts`, `rbac.ts`, `supabase.ts`, `cmsRepository.ts`, `AuthContext.tsx`, `vercel.json`, and redact PII in the old audit report.
- [ ] Step 4: Run full `npm --prefix web-cms run test` and fix any updated role assertions cleanly.
- [ ] Step 5: Commit Task 2.

---

### Task 3: Professional Neo-Brutalist 2.0 Design System (`neo-cms.css`) & Accessible Primitives

**Files:**
- Modify: `web-cms/src/styles/neo-cms.css`
- Create: `web-cms/src/components/NeoPrimitives.tsx`
- Modify: `web-cms/src/components/NeoComponents.tsx`
- Test: `web-cms/src/__tests__/neo_primitives_accessibility.test.tsx`

**Interfaces:**
- Produces in `NeoPrimitives.tsx`: `NeoModal`, `ConfirmDialog`, `ReauthModal`, `ToastBanner`, `InlineAlert`, `PageHeader`, `EmptyState`, `SkeletonBlock`, `FieldHelp`.
- Produces in `NeoComponents.tsx`: `RoleBadge`, `AccountStatusBadge`, `ArticleStatusBadge`, `StatCard` (beginner-friendly Indonesian copy + WCAG AA classes + zero hardcoded hex).

- [ ] Step 1: Write failing accessibility & interaction tests in `neo_primitives_accessibility.test.tsx` (`Escape` closes `NeoModal`, `ConfirmDialog` requires explicit confirm & prevents double submit, `ReauthModal` verifies password and retries pending action, `ToastBanner` announces `role="status"`/`role="alert"`).
- [ ] Step 2: Run Vitest and verify failures.
- [ ] Step 3: Rewrite `neo-cms.css` (4px scale, WCAG AA palette, sentence-case typography, `:focus-visible`, `prefers-reduced-motion`, mobile drawer & responsive grids/tables/modals) and implement `NeoPrimitives.tsx` + updated `NeoComponents.tsx`.
- [ ] Step 4: Run full Vitest suite and verify PASS.
- [ ] Step 5: Commit Task 3.

---

### Task 4: Responsive Shell (`Layout`), Beginner Onboarding & Help Center, `LoginPage`, `AccountSettingsModal`, `LogoutConfirmModal`

**Files:**
- Create: `web-cms/src/components/HelpCenterModal.tsx`
- Create: `web-cms/src/components/OnboardingChecklist.tsx`
- Modify: `web-cms/src/components/Layout.tsx`
- Modify: `web-cms/src/components/AccountSettingsModal.tsx`
- Modify: `web-cms/src/components/LogoutConfirmModal.tsx`
- Modify: `web-cms/src/pages/LoginPage.tsx`
- Modify: `web-cms/src/App.tsx`
- Test: Update `web-cms/src/__tests__/ui_redesign_and_account_features.test.tsx`

**Interfaces:**
- Produces: Role-specific dismissible `OnboardingChecklist` re-openable from `HelpCenterModal`, searchable beginner help docs, global `ToastBanner` & `ReauthModal` mounted in `Layout`, mobile drawer toggle, unsaved changes confirmation on nav/logout, and honest session metadata display in `AccountSettingsModal`.

- [ ] Step 1: Add failing tests for mobile drawer toggle, searchable `HelpCenterModal`, dismiss/reopen `OnboardingChecklist`, unsaved-changes guard warning on navigation, and honest session info (zero "Identity Armor" or fake TLS claims).
- [ ] Step 2: Run Vitest and verify failures.
- [ ] Step 3: Implement `HelpCenterModal.tsx`, `OnboardingChecklist.tsx`, and refactor `Layout.tsx`, `AccountSettingsModal.tsx`, `LogoutConfirmModal.tsx`, `LoginPage.tsx`, `App.tsx`.
- [ ] Step 4: Run full Vitest suite and verify PASS.
- [ ] Step 5: Commit Task 4.

---

### Task 5: Operational Command Center (`DashboardPage.tsx`)

**Files:**
- Modify: `web-cms/src/pages/DashboardPage.tsx`
- Test: Update `web-cms/src/__tests__/ui_redesign_and_account_features.test.tsx`

- [ ] Step 1: Write failing tests verifying real operational attention queue (articles in review, unmapped YOLO foods, inactive foods), zero static fake infrastructure card, zero greeting exclamation headlines, accurate audit actor vs target columns, and `staff` operational overview.
- [ ] Step 2: Run Vitest and verify failures.
- [ ] Step 3: Rebuild `DashboardPage.tsx` with Unslop asymmetric layout, quiet chrome, real-data quality checks, role-specific onboarding checklist, and actionable shortcuts passing `moduleFilter`.
- [ ] Step 4: Run full Vitest suite and verify PASS.
- [ ] Step 5: Commit Task 5.

---

### Task 6: Food Database Operations 2.0 (`FoodsPage.tsx`)

**Files:**
- Modify: `web-cms/src/pages/FoodsPage.tsx`
- Test: `web-cms/src/__tests__/foods_operations.test.tsx`

- [ ] Step 1: Write failing tests for search, category/status/YOLO-quality filters, duplicate `name`/`yolo_class` warning, Cancel Edit button, Archive/Restore (`is_active`), Delete `ConfirmDialog` (hidden for `staff`, allowed for `admin`/`super_admin`), transparent Atwater check, Bulk Import CSV/JSON preview & import, and safe CSV export.
- [ ] Step 2: Run Vitest and verify failures.
- [ ] Step 3: Rebuild `FoodsPage.tsx` with full live-schema support (`name_en`, `serving_size_g`, `source`, `yolo_class` 29-class selector, `is_active`), beginner `FieldHelp`, completeness indicators, pagination, bulk import modal, and unsaved changes tracking.
- [ ] Step 4: Run full Vitest suite and verify PASS.
- [ ] Step 5: Commit Task 6.

---

### Task 7: Editorial 2.0 (`ContentPage.tsx`), Media Library 2.0 (`MediaPage.tsx`), `UsersPage.tsx`, `StaffAccessPage.tsx`

**Files:**
- Modify: `web-cms/src/pages/ContentPage.tsx`
- Modify: `web-cms/src/pages/MediaPage.tsx`
- Modify: `web-cms/src/pages/UsersPage.tsx`
- Modify: `web-cms/src/pages/StaffAccessPage.tsx`
- Test: `web-cms/src/__tests__/editorial_media_users_staff.test.tsx`

- [ ] Step 1: Write failing tests for:
  - `ContentPage`: edit existing article, cover image picker, mobile preview + raw-markdown warning, quality checklist, return-to-draft, CRUD table for categories & announcements (toggle `is_active` + delete with confirm).
  - `MediaPage`: magic-byte validation rejection on disguised file, real Clipboard copy without leaking token in DOM banner, reference warning & `ConfirmDialog` on delete, no fake editable MIME/size inputs.
  - `UsersPage`: inline suspend reason validation (`>= 4` chars), `deleted` status filter, `ConfirmDialog` on reactivate, empty state.
  - `StaffAccessPage`: separate Staff tab, audit log search/filter & accurate actor (`performed_by`) vs target columns, `ConfirmDialog` on role/maintenance change, labeled config inputs without raw Markdown backticks.
- [ ] Step 2: Run Vitest and verify failures.
- [ ] Step 3: Implement upgrades across `ContentPage.tsx`, `MediaPage.tsx`, `UsersPage.tsx`, and `StaffAccessPage.tsx`.
- [ ] Step 4: Run full Vitest suite and verify PASS.
- [ ] Step 5: Commit Task 7.

---

### Task 8: Full Verification, Visual/Responsive Inspection & Vercel Preview Deployment

- [ ] Step 1: Run `firebase emulators:exec --only firestore "node scripts/test_firestore_rules_emulator.mjs"`.
- [ ] Step 2: Run `npm --prefix web-cms run test` and `npm --prefix web-cms run build`.
- [ ] Step 3: Run `node scripts/verify_webcms_deploy_config_local.mjs`.
- [ ] Step 4: Run `flutter analyze && flutter test` in `frontend/`.
- [ ] Step 5: Launch local Vite preview, capture screenshots (Desktop 1440px & Mobile 390px) of Login, Command Center, Food Catalog, Editorial, and Help/Account screens to visually verify Unslop quality and attach to Final Report.
- [ ] Step 6: Push `feat/current-updates`, deploy Vercel **Preview** (or verify preview build), run smoke tests, and report transparently (keeping production ready for rollback / explicit promotion).
