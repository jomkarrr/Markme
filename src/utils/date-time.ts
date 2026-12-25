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
