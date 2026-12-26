export function toDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Canonical MarkMe day: 1 = Monday ... 7 = Sunday. */
export function canonicalDay(date: Date): number {
  return ((date.getDay() + 6) % 7) + 1;
}

export function formatTime(minute: number): string {
  const hours24 = Math.floor(minute / 60);
  const minutes = minute % 60;
  const period = hours24 >= 12 ? 'PM' : 'AM';
  const hours12 = hours24 % 12 || 12;
  return `${hours12}:${String(minutes).padStart(2, '0')} ${period}`;
}

export function formatPercent(percentage: number | null): string {
  return percentage === null ? '—' : `${percentage.toFixed(1)}%`;
}

export const DAY_NAMES = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

export const DAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Parses a strict YYYY-MM-DD key into a local Date, or null if invalid. */
export function dateFromKey(key: string): Date | null {
  const match = key.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return toDateKey(date) === key.trim() ? date : null;
}

export function isValidDateKey(key: string): boolean {
  return dateFromKey(key) !== null;
}

export function minuteToTimeInput(minute: number): string {
  const hours = Math.floor(minute / 60);
  const minutes = minute % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
}

/** Accepts "9:00", "09:00" and "9:00 AM" style input. */
export function parseTimeInput(text: string): number | null {
  const match = text.trim().match(/^(\d{1,2}):(\d{2})\s*(am|pm)?$/i);
  if (!match) return null;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toLowerCase();
  if (minutes > 59) return null;
  if (meridiem) {
    if (hours < 1 || hours > 12) return null;
    if (meridiem === 'pm' && hours < 12) hours += 12;
    if (meridiem === 'am' && hours === 12) hours = 0;
  }
  if (hours > 23) return null;
  return hours * 60 + minutes;
}
