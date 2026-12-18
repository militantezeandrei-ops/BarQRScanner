# ScanTrack — Warehouse Parcel QR/Barcode Scanner & Admin Dashboard

Production logistics monorepo built with **TypeScript**, **React Native (Expo + EAS)**, **Expo Router**, **VisionCamera + ML Kit**, **Expo SQLite**, **Zustand**, **Supabase (PostgreSQL, Auth, Storage)**, **PapaParse**, **Expo FileSystem + Expo Sharing**, **Expo Audio**, **NativeWind**, and a **Next.js + Tailwind CSS** Admin Web Dashboard.

Design tokens, layouts, and workflows follow the `ScanTrack` design system in `stitch_parcel_scanner_management_ui/`.

> **Icon-Triggered Image Viewing Rule:** Parcel label photos are **never displayed inline** in dashboards, parcel lists, detail cards, image archives, or admin tables. Instead, every parcel row/card renders a clickable **Image Icon** (`ImageActionIcon` on mobile, photo icon button on web). Tapping/clicking the icon opens the dedicated dark full-screen image viewer (`apps/mobile/app/viewer/[id].tsx` on mobile, `ImageViewerModal.tsx` on web) with `Fit / 1.5x / 2.5x` zoom, metadata, download, and share controls.

---

## Complete Technology Stack

| Layer | Technology | Implementation |
|---|---|---|
| Language | TypeScript | Strict TypeScript across `packages/shared`, `apps/mobile`, `apps/web` |
| Mobile framework | React Native | `apps/mobile` (Android/iOS) |
| Development platform | Expo + EAS | `apps/mobile/app.json`, `apps/mobile/eas.json` |
| Navigation | Expo Router | `apps/mobile/app/` (5-item tab bar + stack/modal routes) |
| Camera | VisionCamera | `apps/mobile/app/(tabs)/scanner.tsx` (`react-native-vision-camera`) |
| Barcode engine | ML Kit | `apps/mobile/src/lib/barcodeEngine.ts` + VisionCamera ML Kit code scanner |
| Local database | Expo SQLite | `apps/mobile/src/lib/sqlite.ts` (`batches`, `parcels`, `sync_queue`) |
| State management | Zustand | `useAuthStore`, `useScannerStore`, `useSyncStore` |
| Cloud database | Supabase PostgreSQL | `supabase/migrations/001_initial_schema.sql` |
| Authentication | Supabase Auth | Mobile `app/login.tsx` + Web `src/app/login/page.tsx` |
| Image storage | Supabase Storage | `parcel-images` bucket (`<YYYY-MM-DD>/<Courier>/<tracking>.jpg`) |
| Offline sync | Custom SQLite sync queue | `apps/mobile/src/lib/syncQueue.ts` + `@react-native-community/netinfo` |
| CSV generation | PapaParse | `packages/shared/src/csv.ts` |
| File sharing | Expo FileSystem + Expo Sharing | `apps/mobile/src/lib/exportService.ts`, `imageStorage.ts` |
| Sound | Expo Audio | `apps/mobile/src/lib/sound.ts` + `assets/sounds/*.wav` |
| Web dashboard | Next.js (App Router) | `apps/web` |
| Mobile styling | NativeWind | `apps/mobile/tailwind.config.js` + `global.css` |
| Web styling | Tailwind CSS | `apps/web/tailwind.config.ts` |

---

## Repository Structure

```text
├── packages/shared/              # Shared types, courier auto-detection, PapaParse CSV, ScanTrack colors
├── supabase/
│   ├── config.toml
│   └── migrations/001_initial_schema.sql
├── apps/mobile/                  # Expo + React Native + Expo Router + NativeWind app
│   ├── app/                      # All 15 ScanTrack screens
│   ├── assets/sounds/            # success-bell.wav & duplicate-alert.wav
│   └── src/                      # SQLite, SyncQueue, VisionCamera/ML Kit, Expo Audio, Zustand stores
└── apps/web/                     # Next.js + Tailwind CSS Admin Dashboard
```

---

## Getting Started

### Prerequisites
- **Node.js 20+** and **npm 10+**
- **EAS CLI** (`npm install -g eas-cli`) for Android/iOS native builds (required for `react-native-vision-camera` & ML Kit native modules)
- A **Supabase** project (optional — both mobile and web work out-of-the-box in Offline / Demo mode if `.env` keys are omitted)

### 1. Install dependencies
```bash
npm install
```

### 2. Configure Supabase
1. Run `supabase/migrations/001_initial_schema.sql` in your Supabase SQL Editor (creates `profiles`, `batches`, `parcels`, `sync_logs`, RLS policies, and the `parcel-images` storage bucket).
2. Copy environment templates and fill in your Supabase URL & Anon Key:
   - `apps/mobile/.env.example` → `apps/mobile/.env`
   - `apps/web/.env.example` → `apps/web/.env.local`

### 3. Run the Next.js Admin Web Dashboard
```bash
npm run web
```
Open `http://localhost:3000`.

### 4. Build & Run the Expo Mobile App (VisionCamera + ML Kit)
Because `react-native-vision-camera` and `@react-native-ml-kit/barcode-scanning` use native Android/iOS modules, run via a Dev Client or EAS Build rather than Expo Go:

```bash
# Local native Android build
npm run mobile:android

# Or cloud EAS development APK
npm --workspace=@scantrack/mobile run build:dev
```

### 5. Typecheck All Workspaces
```bash
npm run typecheck
```
