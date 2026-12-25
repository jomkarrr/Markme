export type AttendanceZone = 'no-data' | 'safe' | 'careful' | 'danger';

export interface AttendanceSummary {
  present: number;
  absent: number;
  total: number;
  percentage: number | null;
  canSkip: number;
  mustAttend: number;
  zone: AttendanceZone;
}

function validateCounts(present: number, absent: number, targetPercent: number) {
  if (!Number.isInteger(present) || present < 0) {
    throw new Error('Present count must be a non-negative integer');
  }

  if (!Number.isInteger(absent) || absent < 0) {
    throw new Error('Absent count must be a non-negative integer');
  }

  if (targetPercent <= 0 || targetPercent >= 100) {
    throw new Error('Target percent must be between 0 and 100');
  }
}

export function calculateAttendance(
  present: number,
  absent: number,
  targetPercent = 75,
): AttendanceSummary {
  validateCounts(present, absent, targetPercent);

  const total = present + absent;

  if (total === 0) {
    return {
      present,
      absent,
      total,
      percentage: null,
      canSkip: 0,
      mustAttend: 0,
      zone: 'no-data',
    };
  }

  const percentage = (present / total) * 100;

  const canSkip = Math.max(
    0,
    Math.floor((100 * present - targetPercent * total) / targetPercent),
  );

  const mustAttend = Math.max(
    0,
    Math.ceil(
      (targetPercent * total - 100 * present) / (100 - targetPercent),
    ),
  );

  let zone: AttendanceZone = 'safe';

  if (percentage < targetPercent) {
    zone = 'danger';
  } else if (canSkip === 0) {
    zone = 'careful';
  }

  return {
    present,
    absent,
    total,
    percentage,
    canSkip,
    mustAttend,
    zone,
  };
}

export function simulateAttendance(
  present: number,
  absent: number,
  futurePresent: number,
  futureAbsent: number,
  targetPercent = 75,
): AttendanceSummary {
  return calculateAttendance(
    present + futurePresent,
    absent + futureAbsent,
    targetPercent,
  );
}