# ScanTrack Master Checklist — Personal Mode

> **Personal Mode:** No sign-in required. Only **barcode/QR text + metadata** sync to Supabase PostgreSQL; **label photos stay strictly local** on your mobile device.
> **Navigation & Alerts:** Floating **Dynamic Island** capsule navigation and live morphing notifications on both mobile and web.

---

## Phase A — Manual Setup (Simplified — No Auth Users or Storage Bucket Needed)

- [ ] Install **Git for Windows**, run `git init`, and push to GitHub/GitLab
- [ ] Install **EAS CLI** globally (`npm install -g eas-cli`)
- [ ] *(Optional — local Android builds only)* Install **Android Studio + Android SDK** and **JDK 17** (`adb` & `java`)
- [ ] *(Optional)* Install **Supabase CLI** (if using `supabase db push` instead of SQL Editor)
- [ ] Create a **Supabase** project at https://supabase.com
- [ ] Run `supabase/migrations/001_initial_schema.sql` in Supabase SQL Editor
- [ ] Run `supabase/migrations/002_auth_triggers_and_policies.sql` in Supabase SQL Editor
- [ ] Run `supabase/migrations/003_personal_no_auth_text_only.sql` in Supabase SQL Editor *(enables anon CRUD for Personal Mode — no login required)*
- [ ] Copy `apps/mobile/.env.example` → `apps/mobile/.env` and fill in `EXPO_PUBLIC_SUPABASE_URL` & `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- [ ] Copy `apps/web/.env.example` → `apps/web/.env.local` and fill in `NEXT_PUBLIC_SUPABASE_URL` & `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- [ ] Run `eas login` and `eas init` inside `apps/mobile` to replace the placeholder `extra.eas.projectId` in `apps/mobile/app.json`
- [ ] Add `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` to EAS environment variables for cloud APK builds

---

## Phase B — Parallel Development Completed (3 Agents)

### Backend & Sync
- [x] Added `002_auth_triggers_and_policies.sql` (Realtime publication for `parcels` & `batches`)
- [x] Added `003_personal_no_auth_text_only.sql` (`anon` + `authenticated` access for `batches`, `parcels`, `sync_logs` — no Auth sign-in required)
- [x] Updated `sqlite.ts` (gates demo seed behind `!isSupabaseConfigured`, adds `getBatchById`, `markBatchSynced`, safe batch counter decrements)
- [x] Simplified `apps/mobile/src/lib/supabase.ts` (removed Auth persistence & Storage bucket helpers)
- [x] Updated `syncQueue.ts` for **text-only DB sync** (parent batch FK upsert first, `staff_id: null`, `image_path: null`, `image_url: null`, zero Storage uploads)
- [x] Added shared unit tests (`npm --workspace=@scantrack/shared run test`)

### Mobile App (Personal Mode + Dynamic Island)
- [x] Deleted `apps/mobile/app/login.tsx` and converted `useAuthStore.ts` to an always-ready Personal Profile store
- [x] Created `useNotificationStore.ts` and animated top `DynamicIslandNotification.tsx` (scans, duplicates, syncs, batch actions, deletions)
- [x] Created floating bottom `DynamicIslandNav.tsx` capsule bar (5 tabs: Home, Scan, Parcels, Local, Hub) with morphing active emerald pill & pending sync dot
- [x] Added bottom spacing across all 5 tab screens so content clears the floating Dynamic Island bar
- [x] Updated `viewer/[id].tsx` to load **local device photos only** (zero cloud fetching)
- [x] Generated ScanTrack PNG app/splash icons and wired them in `apps/mobile/app.json`

### Web Dashboard (Personal Mode + Dynamic Island)
- [x] Deleted `apps/web/src/app/login` and removed all auth gates / Sign Out UI
- [x] Simplified `apps/web/src/lib/supabase.ts` (removed Storage bucket helpers)
- [x] Created floating sticky `DynamicIslandBar.tsx` combining navigation (`Parcels`, `Batches`, `Refresh`, `Export CSV`) and morphing live notifications
- [x] Wired live Realtime `postgres_changes`, refresh, CSV export, batch update, and error notifications in `page.tsx`
- [x] Updated `ImageViewerModal.tsx` to a **text-only local-photo notice modal** with one-click **Copy Text** button and zoom controls

---

## Phase C — Integration & Real-Device Testing

- [x] Run `npm run typecheck` across all 3 workspaces
- [x] Run `npm --workspace=@scantrack/shared run test` (11/11 passed)
- [x] Run `npm run web:build` (`/` and `/_not-found` — no `/login`)
- [x] Audit codebase for zero leftover `/login`, Storage bucket, or Auth references
- [ ] Build Android Dev Client APK (`npm --workspace=@scantrack/mobile run build:dev`) and install on a physical device
- [ ] Test end-to-end: Open app (no login) → Live Scan → Dynamic Island alert → Local photo saved on phone → Text record synced to Supabase → Live notification on Web Dynamic Island → Copy Text / Export CSV

---

## Phase D — Deployment

- [ ] Deploy `apps/web` (e.g., Vercel, Root Directory: `apps/web`) with `NEXT_PUBLIC_SUPABASE_*` env vars
- [ ] Build internal warehouse APK (`npm --workspace=@scantrack/mobile run build:preview`)
