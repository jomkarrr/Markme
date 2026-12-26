import * as SQLite from 'expo-sqlite';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function initializeDatabase(db: SQLite.SQLiteDatabase) {
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS subjects (
      id TEXT PRIMARY KEY NOT NULL,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      faculty TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL,
      target_percent REAL NOT NULL DEFAULT 75,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS timetable_slots (
      id TEXT PRIMARY KEY NOT NULL,
      subject_id TEXT NOT NULL,
      day INTEGER NOT NULL,
      start_minute INTEGER NOT NULL,
      end_minute INTEGER NOT NULL,
      room TEXT NOT NULL DEFAULT 'TBA',
      group_name TEXT NOT NULL DEFAULT 'All',
      slot_code TEXT,
      week_pattern TEXT NOT NULL DEFAULT 'every',
      confidence REAL NOT NULL DEFAULT 1,
      warnings TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS attendance_records (
      id TEXT PRIMARY KEY NOT NULL,
      slot_id TEXT NOT NULL,
      subject_id TEXT NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(slot_id, date),
      FOREIGN KEY (slot_id) REFERENCES timetable_slots(id) ON DELETE CASCADE,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY NOT NULL,
      title TEXT NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      type TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_slots_day
      ON timetable_slots(day, start_minute);

    CREATE INDEX IF NOT EXISTS idx_attendance_date
      ON attendance_records(date);

    CREATE INDEX IF NOT EXISTS idx_attendance_subject
      ON attendance_records(subject_id, date);

    CREATE INDEX IF NOT EXISTS idx_calendar_events_dates
      ON calendar_events(start_date, end_date);
  `);

  // Migration for databases created before calendar event notes existed.
  const calendarColumns = await db.getAllAsync<{ name: string }>(
    'PRAGMA table_info(calendar_events)',
  );
  if (!calendarColumns.some((column) => column.name === 'note')) {
    await db.execAsync(
      "ALTER TABLE calendar_events ADD COLUMN note TEXT NOT NULL DEFAULT ''",
    );
  }
}

export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await SQLite.openDatabaseAsync('markme.db');
      await initializeDatabase(db);
      return db;
    })();
  }

  return databasePromise;
}