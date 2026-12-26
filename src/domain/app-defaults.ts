export interface AppDefaults {
  /** Used for overall attendance and newly created/imported subjects. */
  defaultTargetPercent: number;
  /** Used when a new lecture/imported time has no explicit end time. */
  defaultLectureDurationMinutes: number;
}

export const DEFAULT_APP_DEFAULTS: AppDefaults = {
  defaultTargetPercent: 75,
  defaultLectureDurationMinutes: 60,
};

export const TARGET_PERCENT_OPTIONS = [60, 70, 75, 80, 85, 90] as const;
export const LECTURE_DURATION_OPTIONS = [30, 45, 50, 60, 90, 120] as const;

export function sanitizeTargetPercent(value: unknown): number {
  const target = Number(value);
  return Number.isFinite(target) && target > 0 && target < 100
    ? target
    : DEFAULT_APP_DEFAULTS.defaultTargetPercent;
}

export function sanitizeLectureDuration(value: unknown): number {
  const duration = Math.round(Number(value));
  return Number.isFinite(duration) && duration >= 5 && duration <= 480
    ? duration
    : DEFAULT_APP_DEFAULTS.defaultLectureDurationMinutes;
}

export function sanitizeAppDefaults(
  value: Partial<AppDefaults> | null | undefined,
): AppDefaults {
  return {
    defaultTargetPercent: sanitizeTargetPercent(value?.defaultTargetPercent),
    defaultLectureDurationMinutes: sanitizeLectureDuration(
      value?.defaultLectureDurationMinutes,
    ),
  };
}
