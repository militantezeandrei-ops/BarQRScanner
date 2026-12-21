# ScanTrack — Personal Mode Barcode/QR Scanner & Dashboard

Personal-mode logistics monorepo built with **TypeScript**, **React Native (Expo SDK 52 + EAS)**, **Expo Router**, **VisionCamera + ML Kit**, **Expo SQLite**, **Zustand**, **Supabase PostgreSQL** (text + date/time sync only, no sign-in required), **PapaParse**, **Expo FileSystem + Expo Sharing**, **Expo Audio**, **NativeWind**, and a **Next.js 14 + Tailwind CSS** dashboard.

> **Local-Only Photo & Text-Only Cloud Sync Rule:**
> - **Label photos are saved strictly locally** on your phone under `ScanTrack/<YYYY-MM-DD>/<Courier>/<tracking>.jpg` and are **never uploaded** to Supabase Storage.
> - **Only barcode/QR text + date/time metadata** (`tracking_number`, `barcode_format`, `scanned_at`, courier, batch, status) sync to Supabase PostgreSQL automatically when online.
> - **Icon-Triggered Image Viewing:** Label photos are never rendered inline in lists or tables; tap the **Image Icon** (`ImageActionIcon`) to open the dark full-screen viewer (`apps/mobile/app/viewer/[id].tsx` on mobile, `ImageViewerModal.tsx` text-label notice modal on web).

---

## Technology Stack

| Layer | Technology | Implementation |
|---|---|---|
| Language | TypeScript | Strict TypeScript across `packages/shared`, `apps/mobile`, `apps/web` |
| Mobile framework | React Native (Expo SDK 52 + EAS) | `apps/mobile` (`app.json`, `eas.json`) |
| Navigation | Expo Router | Floating **Dynamic Island** capsule nav + stack/modal routes |
| Camera & barcode engine | VisionCamera + ML Kit | `apps/mobile/app/(tabs)/scanner.tsx` + `src/lib/barcodeEngine.ts` |
| Local database | Expo SQLite | `apps/mobile/src/lib/sqlite.ts` (`batches`, `parcels`, `sync_queue`) |
| Local photo storage | Expo FileSystem + MediaLibrary | `apps/mobile/src/lib/imageStorage.ts` (`YYYY-MM-DD/<Courier>/<tracking>.jpg`) |
| State management | Zustand | `useAuthStore`, `useScannerStore`, `useSyncStore`, `useNotificationStore` |
| Cloud database (optional) | Supabase PostgreSQL (no Auth) | `supabase/migrations/001`–`004` (text & date/time metadata only) |
| Offline sync | Custom SQLite sync queue | `apps/mobile/src/lib/syncQueue.ts` + auto-sync on scan & reconnect |
| CSV export | PapaParse | `packages/shared/src/csv.ts` (sorted newest-first with `scan_date` & `scan_time`) |
| Audio & haptics | Expo Audio + Expo Haptics | `apps/mobile/src/lib/sound.ts` + `assets/sounds/*.wav` |
| Web dashboard | Next.js 14 (App Router) + Tailwind | `apps/web` (date-grouped table, per-day CSV export, Realtime sync) |

---

## Repository Structure

```text
├── packages/shared/              # Shared types, courier detection, date grouping/formatting, PapaParse CSV
├── supabase/
│   ├── config.toml
│   └── migrations/
│       ├── 001_initial_schema.sql
│       ├── 002_auth_triggers_and_policies.sql
│       ├── 003_personal_no_auth_text_only.sql
│       └── 004_date_organized_text_view.sql   # Optional daily SQL summary views
├── apps/mobile/                  # Expo + React Native + Expo Router + NativeWind app
│   ├── app/                      # Screens (tabs grouped by date + details/organizer/viewer/export/sync)
│   ├── assets/sounds/            # success-bell.wav & duplicate-alert.wav
│   └── src/                      # SQLite, local photo storage, text-only sync queue, VisionCamera/ML Kit
└── apps/web/                     # Next.js 14 + Tailwind CSS date-grouped registry dashboard
```

---

## Getting Started

### 1. Install dependencies
```bash
npm install
```

### 2. Configure Supabase (Optional — Text & Date/Time Sync Only)
Both mobile and web work offline/demo-mode out of the box if `.env` keys are omitted. To sync barcode/QR text + scan date/time between your phone and the web dashboard:

1. Create a Supabase project and run these migrations in order in the Supabase SQL Editor:
   - `supabase/migrations/001_initial_schema.sql`
   - `supabase/migrations/002_auth_triggers_and_policies.sql`
   - `supabase/migrations/003_personal_no_auth_text_only.sql`
   - `supabase/migrations/004_date_organized_text_view.sql` *(optional read-only daily views)*
2. Copy environment templates and fill in your Supabase URL & Anon Key:
   - `apps/mobile/.env.example` → `apps/mobile/.env`
   - `apps/web/.env.example` → `apps/web/.env.local`
3. For EAS cloud APK builds, also add `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` as EAS environment variables.

---

## Run on Your Phone

> **Note:** Because `react-native-vision-camera` and the local `scan-beeper` module include native Android code, use a local build (below) or an EAS APK build rather than Expo Go.

### Option A (Recommended — No EAS Cloud Limit): Local Android Builds

#### Prerequisites
- **Node.js 18+** (run `npm install` at the repository root)
- **JDK 17** (recommended for Expo SDK 52 / React Native 0.76)
- **Android Studio / Android SDK** with:
  - Android SDK Platform 35
  - Android SDK Build-Tools 35.0.0
  - Android SDK Platform-Tools (`adb`)
  - NDK (installed automatically by `sdkmanager`/Gradle matching `apps/mobile/android/build.gradle`)
  - CMake 3.22.1
- Environment variables: `JAVA_HOME` and `ANDROID_HOME` (the build script also auto-detects common install locations).
- **Windows tips:**
  - Install **Microsoft Visual C++ 2015–2022 Redistributable (x64)** so NativeWind's `lightningcss` loads cleanly during local builds.
  - Keep the repository path short (e.g. `C:\dev\BarQRScanner`) to avoid the Windows 260-character CMake/Ninja path limit.
- **Optional Supabase cloud sync:** If you want text-only sync baked into the APK, copy `apps/mobile/.env.example` → `apps/mobile/.env` and fill in `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` **before** building. (Offline Personal Mode works without `.env`.)

#### Check your environment
```bash
npm run mobile:doctor
```

#### Build a Local Dev Client APK (live JS reloading via Metro)
```bash
# Single-ABI fast build (arm64-v8a — most modern Android phones)
npm run mobile:build:dev:fast

# Multi-ABI build (all architectures)
npm run mobile:build:dev
```
Outputs `apps/mobile/builds/zdm-dev.apk`. Install it on your phone (`adb install -r apps/mobile/builds/zdm-dev.apk`), then start Metro with:
```bash
npm run mobile:dev
```

#### Build a Local Standalone Preview APK (no Metro server needed)
```bash
# Single-ABI fast build (arm64-v8a)
npm run mobile:build:preview:fast

# Multi-ABI build (all architectures)
npm run mobile:build:preview
```
Outputs `apps/mobile/builds/zdm-preview.apk` with the JS bundle and NativeWind styles embedded.

*(For a Play Store `.aab` bundle, run `npm --workspace=@scantrack/mobile run build:local:aab` -> `apps/mobile/builds/zdm-release.aab`.)*

#### Direct USB Build & Run
```bash
adb devices
npm run mobile:android
```

---

### Option B (Optional): EAS Cloud Builds
If you still have EAS cloud build quota available:
```bash
npm install -g eas-cli
eas login

# Development Client APK
npm --workspace=@scantrack/mobile run build:dev

# Standalone Preview APK
npm --workspace=@scantrack/mobile run build:preview
```

---

## Web Dashboard & Verification

```bash
# Start Next.js dashboard on http://localhost:3000
npm run web

# Run shared unit tests
npm --workspace=@scantrack/shared run test

# Typecheck all 3 workspaces
npm run typecheck

# Production Next.js build
npm run web:build
```
