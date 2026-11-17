export const WEEK_CHUNK = 6;

export const nextWeekCount = (shown: number, total: number) =>
  Math.min(total, shown + WEEK_CHUNK);

export const atStartOfHistory = (shown: number, total: number) =>
  shown >= total;

export const FAR_BACK_PX = 600;
