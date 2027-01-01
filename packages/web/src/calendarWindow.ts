export const WEEK_CHUNK = 6;

export const nextWeekCount = (shown: number, total: number) =>
  Math.min(total, shown + WEEK_CHUNK);

export const atStartOfHistory = (shown: number, total: number) =>
  shown >= total;

export const FAR_BACK_PX = 600;

export const farFromThisWeek = (anchorTop: number, hasComing: boolean) =>
  anchorTop < -FAR_BACK_PX || (hasComing && anchorTop > FAR_BACK_PX);

export const keptScrollY = (
  scrollY: number,
  anchorTop: number,
  comingBefore: number,
  comingAfter: number,
) => {
  if (comingBefore === 0 && comingAfter > 0 && anchorTop > 0)
    return comingAfter;
  if (anchorTop < 0) return scrollY + (comingAfter - comingBefore);
  return scrollY;
};
