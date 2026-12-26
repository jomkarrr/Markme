import type { Subject, TimetableSlot } from '../domain/timetable.ts';

/**
 * Group/division values that mean "this lecture is for everyone".
 * Importers historically write `All`; blank values can appear after a
 * preview edit, so both are treated the same way.
 */
export function normalizeGroup(group: string | null | undefined): string {
  const trimmed = String(group ?? '').trim();
  return !trimmed || trimmed.toLowerCase() === 'all' ? 'All' : trimmed;
}

export function isCommonGroup(group: string | null | undefined): boolean {
  return normalizeGroup(group) === 'All';
}

/**
 * Distinct selectable groups in first-seen order, excluding common
 * (`All`/blank) lectures. Matching is case-insensitive, but the first
 * spelling from the file is kept for display.
 */
export function distinctGroups(
  slots: Pick<TimetableSlot, 'group'>[],
): string[] {
  const seen = new Map<string, string>();
  for (const slot of slots) {
    const group = normalizeGroup(slot.group);
    if (group === 'All') continue;
    const key = group.toLowerCase();
    if (!seen.has(key)) seen.set(key, group);
  }
  return [...seen.values()];
}

/**
 * `null` means "All groups" (no filtering). Selecting one group keeps that
 * group's lectures plus common `All`/blank lectures, which belong to every
 * division.
 */
export function filterSlotsByGroup<T extends Pick<TimetableSlot, 'group'>>(
  slots: T[],
  selectedGroup: string | null,
): T[] {
  if (!selectedGroup || isCommonGroup(selectedGroup)) return [...slots];
  const selected = normalizeGroup(selectedGroup).toLowerCase();
  return slots.filter((slot) => {
    const group = normalizeGroup(slot.group);
    return group === 'All' || group.toLowerCase() === selected;
  });
}

/** Subjects still referenced by at least one remaining slot. */
export function pruneSubjects(
  subjects: Subject[],
  slots: Pick<TimetableSlot, 'subjectId'>[],
): Subject[] {
  const used = new Set(slots.map((slot) => slot.subjectId));
  return subjects.filter((subject) => used.has(subject.id));
}
