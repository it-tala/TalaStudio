# QC app on the tablets: talastudio.net/qc

For the QC people who check the running production. Not linked from the site, `noindex`, not in the sitemap, not tracked by the visitor tracker.

## Start a tablet
1. Open `https://talastudio.net/qc/` in Chrome on the tablet and choose "Add to Home screen".
2. The tablet shows a 6-digit code. A company account types it in the workspace: **QC › People and tablets** (`workspace.talastudio.net/qc`).
3. The QC person signs in with the PIN the workspace showed once. A tablet can belong to one person.

## Practice
`https://talastudio.net/qc/#practice` (or "Practice first" on the first screen) opens the same app with four made-up orders and PIN 123456, to try the whole flow. It needs no lead, no code and no database, keeps its data in a storage of its own on the tablet and sends nothing. "Leave practice" in Account goes back to the real app. Files: `mode.ts`, `practice.ts`. `PUBLIC_QC_PRACTICE=1` makes a build that is practice only.

## What it does
Tasks, items with the shop drawing, comparing order / drawing / product sizes, the check with the head of production, full measuring, quick check, issues and repairs, schedule, labels with a QR code (100 × 60 mm), scanning.
Everything works without internet: work and photos wait on the tablet and are sent later. The first start and signing in need internet.
While the app is open it reports battery and (when allowed) its place. A web app cannot do that when it is closed, and it cannot list other apps.

## How it is built
- `src/pages/qc.astro`, `src/qc/*` (`logic.mjs` = rules, tested by `scripts/qc-logic.test.mjs`), `public/qc/*` (offline start, manifest).
- It uses `PUBLIC_TRACKER_URL` and `PUBLIC_TRACKER_KEY` (the publishable key), like the tracker. One function answers it: `public.qc_tablet`, in talait/talastudio-supabase, migration `20261229090000_qc_app.sql`. Tables, rules and check lists live there; no table is open.
- It never shows buyers, prices or pay. Keep it that way: a tablet may be taken home.
