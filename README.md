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
- Import preview with detected format, warnings for auto-filled fields
  (room `TBA`, generated subject codes, inferred end times), and editing of
  subject name/code plus lecture day, time, and room before confirming;
  nothing is saved until confirmation, and replacing an existing timetable
  warns that attendance history will be deleted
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
- System / Light / Dark appearance modes
- Pure black OLED option for dark theme
- Graphite, Indigo, Ocean, and Violet colour palettes
- Local delete control for timetable and attendance data

Text-PDF import, reminders, and backup/export are planned next. They are not complete in the current build yet. The Excel/CSV parser is currently validated on synthetic fixtures; real university timetable samples still need testing.

## Attendance logic

Only marked lectures count toward the percentage:

```text
percentage = Present / (Present + Absent) × 100
```

`Pending` and `No class` are excluded. MarkMe also calculates:

- how many lectures can be safely skipped while staying at or above the target;
- how many lectures must be attended to recover to the target;
- whether a subject is in the safe, careful, or danger zone.

The default target is 75%, and each subject can carry its own target percentage.

## Tech stack

- React Native + Expo + TypeScript
- Expo Router with native tabs
- `expo-sqlite` for the local database
- Zustand for app/theme state
- AsyncStorage for persisted theme preferences
- SheetJS (`xlsx`) for on-device spreadsheet parsing
- Zod is included for upcoming backup validation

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

Importer tests (synthetic grid/list/XLSX/CSV fixtures):

```bash
npm run test:importer
```

## Project structure

```text
src/
  app/        Expo Router screens
  components/ Shared UI and native tabs
  db/         SQLite setup and repository functions
  domain/     Canonical timetable types and attendance logic
  importer/   Excel/CSV import engine (PDF planned)
  store/      Zustand stores
  theme/      Theme tokens and useTheme hook
  utils/      Date/time helpers
```

## Roadmap

1. ~~Excel/CSV timetable import with format detection~~ ✅
2. ~~Import preview, correction, and confirmation~~ ✅ (for Excel/CSV)
3. Text-based PDF timetable import
4. ~~Manual timetable builder~~ ✅
5. ~~Calendar holidays, exams, and no-class blocks~~ ✅
6. ~~What-if bunk simulator~~ ✅
7. Local reminders and weekly summary
8. Backup export/import
9. Real timetable sample testing and parser accuracy improvements
10. VIT FFCS slot-mapping pack

## Privacy

Timetable and attendance data are stored locally in SQLite on the device. MarkMe does not ask for a university-portal password and does not upload attendance data to a server.
