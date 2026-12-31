# MarkMe

**Any timetable format in. One clean timetable and attendance decision out.**

MarkMe is a local-first attendance and timetable app for students from any university. The goal is to let a student upload a timetable in Excel/CSV or PDF, convert it into one canonical MarkMe format, review and correct the result, and then use it for daily attendance decisions.

No login. No university-portal password. Your timetable and attendance stay on your device.

## Current status

MarkMe is under active development. The current build includes:

- Expo Router app with Home, Attendance, Timetable, and Calendar tabs
- Excel/CSV timetable import (.xlsx, .xls, .csv) parsed entirely on-device:
  multi-sheet workbooks pick the most timetable-like sheet, merged cells are
  handled, and both grid layouts (days across / days down) and subject-list
  layouts are detected with a confidence score
- Text-based PDF timetable import, also entirely on-device: the picked PDF
  (max 10 MB, first 20 pages) is staged in a private cache folder with the
  bundled pdf.js reader and read by a hidden local-only WebView — no CDN,
  no upload, no network. Positioned text is clustered into a grid and run
  through the same adapters and preview as Excel/CSV. Password-protected
  PDFs are rejected with a clear message, and scanned/photo PDFs (no
  selectable text) explain that OCR is coming later instead of failing
  silently. The staged PDF copy is deleted after extraction
- Import preview with detected format, warnings for auto-filled fields
  (room `TBA`, generated subject codes, inferred end times), and editing of
  subject name/code plus lecture day, time, room, and group/division before
  confirming; nothing is saved until confirmation, and replacing an existing
  timetable warns that attendance history will be deleted. When a file
  contains multiple divisions, preview shows group chips with lecture
  counts: choosing one division keeps that division's lectures plus common
  `All`/blank lectures, updates counts/warnings/subjects, and saves only the
  filtered timetable
- Manual timetable builder: add/edit/remove subjects (name, optional/generated
  code, theory/lab/project/other, target %) and weekly lectures (day, time,
  room), with validation, duplicate merging, overlap warnings, preview
  summary, optional start-from-current-timetable, and replace warning before
  saving
- Calendar month view with holidays, exams, study leave, and custom events
  (add/edit/delete, date ranges, notes), selected-date lecture list, and
  upcoming events; holiday/study-leave dates are shown as no-class days in
  Attendance and excluded from percentages without deleting old records
- What-if simulator for overall or subject-wise attendance: choose how many
  lectures to bunk and/or attend and see projected percentage, zone, and
  recovery decision without saving anything
- Demo timetable that can be loaded into the local database
- Weekly timetable view grouped by day
- Date-wise attendance marking: Present, Absent, No class, and Pending
- Mark-all-present for a day
- Subject-wise and overall attendance summaries
- Safe-bunk and must-attend calculations
- Home dashboard with overall attendance, today's lectures, pending marking, and next lecture
- Settings defaults persisted locally: default target percentage
  (60/70/75/80/85/90%) for overall attendance, the Sunday summary, and new
  manual/imported/demo subjects, plus default lecture duration
  (30/45/50/60/90/120 min) for new manual lectures and imported times with a
  missing end. Changing defaults never rewrites existing subjects' targets
  or existing lectures
- Vitap-mate-inspired Material 3 Expressive UI: neutral grey tonal
  surfaces, Graphite primary, indigo selected/live accent, semantic
  success/warning/danger/lab tones, soft large-radius cards, pill controls,
  icon-led rows, and a floating rounded bottom navigation bar
- System / Light / Dark appearance modes
- Pure black OLED option for dark theme
- Graphite, Indigo, Ocean, and Violet colour palettes
- Local delete control for timetable and attendance data
- Local reminders (no server/push): next-lecture reminder (5/10/15/30 min
  before), evening pending-marking reminder, and Sunday weekly summary,
  each with its own toggle/time in Settings. Permission is requested only
  when a reminder is enabled. Concrete notifications are planned for a
  rolling 14-day horizon (capped at 60) so holiday/study-leave dates and
  already-marked lectures are skipped; the plan refreshes on app open and
  after timetable/calendar/attendance/settings changes. Android uses a
  dedicated notification channel. Local notifications are available in
  Expo Go, but reliable behaviour still needs a development/production
  build device test
- Backup export/import: versioned JSON (`markme-backup` v1) containing the
  canonical timetable, attendance records, calendar events, theme and
  reminder settings, validated with Zod including cross-reference checks.
  Export opens the system share sheet; import shows a counts preview and
  restores transactionally only after destructive confirmation. MarkMe
  itself uploads nothing

The Excel/CSV and PDF parsers are currently validated on synthetic fixtures; real university timetable samples, on-device PDF import, reminder delivery, and backup share/restore still need device testing.

## Attendance logic

Only marked lectures count toward the percentage:

```text
percentage = Present / (Present + Absent) × 100
```

`Pending` and `No class` are excluded. MarkMe also calculates:

- how many lectures can be safely skipped while staying at or above the target;
- how many lectures must be attended to recover to the target;
- whether a subject is in the safe, careful, or danger zone.

The default target is 75% until changed in Settings, and each subject can carry its own target percentage. Overall decisions use the Settings default; subject decisions use that subject's target.

## Tech stack

- React Native + Expo + TypeScript
- Expo Router with native tabs
- `expo-sqlite` for the local database
- Zustand for app/theme state
- AsyncStorage for persisted theme, reminder, and defaults preferences
- SheetJS (`xlsx`) for on-device spreadsheet parsing
- Mozilla pdf.js (`pdfjs-dist`) staged as local assets and run in a hidden
  `react-native-webview` for on-device text-PDF extraction
- `expo-asset` + `expo-file-system` for staging the PDF reader in cache
- `expo-notifications` for on-device local reminders (no push server)
- `expo-sharing` + `expo-document-picker` for backup export/import
- Zod for validating WebView extraction messages and backup data

MarkMe is intentionally **local-first and no-login**. There is no Supabase, cloud account, backend, or university-portal scraping in the current architecture.

## Run locally

Install dependencies:

```bash
npm install
```

Start Expo:

```bash
npx expo start
```

Then open the app with Expo Go, an Android emulator, or an iOS simulator using the options shown by Expo.

Type-check:

```bash
npx tsc --noEmit
```

Lint:

```bash
npx expo lint
```

Importer tests (synthetic grid/list/XLSX/CSV/PDF-text fixtures):

```bash
npm run test:importer
```

Backup schema/round-trip and reminder planner tests:

```bash
npm run test:backup
```

## Project structure

```text
src/
  app/        Expo Router screens
  components/ Shared design system (ui.tsx) and floating tab bar
  db/         SQLite setup and repository functions
  domain/     Canonical timetable types and attendance logic
  importer/   Excel/CSV + text-PDF import engine
  reminders/  Local reminder planner + notification scheduler
  backup/     Versioned JSON backup schema + export/import service
  store/      Zustand stores
  theme/      Theme tokens and useTheme hook
  utils/      Date/time helpers
```

## Roadmap

1. ~~Excel/CSV timetable import with format detection~~ ✅
2. ~~Import preview, correction, and confirmation~~ ✅ (for Excel/CSV)
3. ~~Text-based PDF timetable import~~ ✅ (scanned-PDF OCR later)
4. ~~Manual timetable builder~~ ✅
5. ~~Calendar holidays, exams, and no-class blocks~~ ✅
6. ~~What-if bunk simulator~~ ✅
7. ~~Local reminders and weekly summary~~ ✅ (device test pending)
8. ~~Backup export/import~~ ✅ (device test pending)
9. Real timetable sample testing and parser accuracy improvements
10. VIT FFCS slot-mapping pack

## Privacy

Timetable and attendance data are stored locally in SQLite on the device. MarkMe does not ask for a university-portal password and does not upload attendance data to a server. Imported Excel/CSV/PDF files are read on the device only; the staged PDF copy used during extraction is deleted from cache afterwards, and the original file is never uploaded anywhere. Reminders are scheduled locally on the device. A backup file goes only where you choose to save/share it.

---
> Last updated: 31 Dec 2026
> Status: Actively maintained.
> Focus: Clean code & clear docs.
