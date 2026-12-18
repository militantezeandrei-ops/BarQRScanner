---
name: "ScanTrack"
description: "High-speed Android logistics and parcel scanning design system with a clean light-gray operational dashboard, dark camera HUD, and emerald green accents."
---

## Overview

ScanTrack is a production logistics mobile application built for warehouse and fulfillment staff who scan, verify, and export hundreds of parcels per shift. The interface balances two distinct operational environments: a crisp, high-legibility white and light-gray management dashboard for reviewing batches, parcel records, and exports, and a deep, distraction-free dark camera HUD for continuous barcode and QR scanning.

- **Style:** Modern operational minimalism inspired by Material 3 and industrial handheld terminals.
- **Audience:** Warehouse associates, shift supervisors, and logistics coordinators operating Android devices one-handed in fast-paced bays.
- **Personality:** Fast, reliable, uncluttered, and unmistakable under harsh warehouse lighting.

## Colors

The palette anchors on **Emerald** (`#10B981`) for active scanning states, primary actions, and verified parcel feedback. Light-mode management screens use clean white cards over a cool light-gray canvas (`#F8FAFC`), while the live camera scanner and full-screen image viewer operate in a deep slate-black surface (`#0B0F14`) to maximize viewfinder contrast without pure `#000000` halation.

- **Emerald (`#10B981`):** Brand accent, active scan reticle, live status indicators, and dark-surface primary actions.
- **Light Primary (`#006C49`):** Deep emerald for solid light-mode buttons and text links, ensuring >= 4.5:1 contrast with white text.
- **Success & Duplicate:** Emerald (`#10B981`) indicates a newly captured parcel; Red (`#DC2626` / `#EF4444`) signals a duplicate tracking number or sync error. Never use semantic hues decoratively.

```yaml
colors:
  emerald: "#10B981"
  on-emerald: "#002113"
  emerald-tint: "#ECFDF5"
  on-emerald-tint: "#065F46"
  duplicate: "#EF4444"
  on-duplicate: "#1C1C1C"
  duplicate-tint: "#FEF2F2"
  on-duplicate-tint: "#991B1B"
  warning: "#F59E0B"
  on-warning: "#1C1917"
  warning-tint: "#FFFBEB"
  on-warning-tint: "#92400E"
  light:
    primary: "#006C49"
    on-primary: "#FFFFFF"
    primary-container: "#BEFFDB"
    on-primary-container: "#002113"
    secondary: "#1E293B"
    on-secondary: "#FFFFFF"
    surface: "#F8FAFC"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#F1F5F9"
    surface-container: "#E2E8F0"
    surface-container-high: "#CBD5E1"
    on-surface: "#0F172A"
    on-surface-variant: "#475569"
    outline: "#94A3B8"
    outline-variant: "#E2E8F0"
    error: "#DC2626"
    on-error: "#FFFFFF"
  dark:
    primary: "#10B981"
    on-primary: "#002113"
    primary-container: "#005236"
    on-primary-container: "#BEFFDB"
    secondary: "#94A3B8"
    on-secondary: "#0F172A"
    surface: "#0B0F14"
    surface-container-lowest: "#06090D"
    surface-container-low: "#121821"
    surface-container: "#1A222E"
    surface-container-high: "#253041"
    on-surface: "#F8FAFC"
    on-surface-variant: "#94A3B8"
    outline: "#475569"
    outline-variant: "#1E293B"
    error: "#F87171"
    on-error: "#450A0A"
```

## Typography

ScanTrack uses **Inter** across all interface headings, navigation labels, and body copy for clean geometric legibility at small mobile sizes, paired with **JetBrains Mono** (`mono`) for tracking numbers, batch IDs, timestamps, and CSV filenames. All numeric counters, timestamps, and metrics use `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Inter"
    fontSize: 40px
    fontWeight: 700
    lineHeight: 48px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Inter"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 38px
    letterSpacing: -0.4px
  headline-lg:
    fontFamily: "Inter"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: -0.3px
  headline-lg-mobile:
    fontFamily: "Inter"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.25px
  headline-md:
    fontFamily: "Inter"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.2px
  title-lg:
    fontFamily: "Inter"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Inter"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 16px
    letterSpacing: 0.2px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.3px
  mono-lg:
    fontFamily: "JetBrains Mono"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 14px
    letterSpacing: 0px
```

## Layout & Spacing

Screens target an Android mobile viewport (`390px` width) using a fluid single-column grid built on a strict `4px` / `8px` spacing rhythm. Primary destination screens share a persistent 5-item bottom navigation bar (`Home`, `Scanner`, `Parcels`, `Images`, `Profile`) with generous `48px+` touch targets. Detail, export, batch, and settings screens use a contextual top bar with a back action and focused single-column layout.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 24px
  page-margin: 16px
```

## Elevation & Depth

Light-mode screens separate content using clean tonal layering (`surface` `#F8FAFC` beneath `surface-container-lowest` `#FFFFFF` cards) paired with crisp `1px` `outline-variant` borders and subtle ambient shadows (`0 1px 3px rgba(15, 23, 42, 0.06)`). The dark camera scanning interface uses high-contrast translucent slate panels (`surface-container-low` / `surface-container`) with crisp `1px` borders so controls remain legible over live camera imagery without heavy drop shadows.

## Shapes

Cards, input fields, and action buttons use approachable, modern Android rounded corners (`12px` default for cards and inputs, `16px` for prominent dashboard summary modules, `9999px` pill badges for courier tags and status chips). Nested elements step their radius down cleanly (`outer - padding`).

```yaml
rounded:
  sm: 6px
  DEFAULT: 12px
  md: 12px
  lg: 16px
  xl: 20px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp and functional. Button presses and scanner toggle controls respond in `100ms` so rapid-fire warehouse workflows never feel sluggish. Scan confirmation banners and bottom sheets enter smoothly with decelerating easing, while nothing loops purely for decoration.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone:** Direct, operational, and unambiguous. No marketing fluff.
- **Capitalisation:** Sentence case for headings, labels, and button actions (`Export CSV`, `Pause scanner`, `Sync pending records`).
- **Terminology:** Always use **Parcel** (not package or shipment), **Tracking number** (not ID or code), **Batch** (not group or folder), and **Courier** (not carrier).
- **Formatting:** Timestamps use `HH:mm:ss` or `Dec 18, 14:32`; counts use comma-separated integers with `tabular-nums`; filenames follow `<tracking_number>.jpg` inside `<YYYY-MM-DD>/<Courier>/`.

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Toggle** → `@components/toggle.html` — `toggle-standard`, `toggle-label`, `toggle-description`
