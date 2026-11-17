export const COACH_TUNING = {
  powerLevelFrom: [0.7, 0.9, 1.05, 1.2],
  heartRateLevelFromPercent: [81, 90, 94, 100],
  smoothingSeconds: 10,
  hardStepFromPercentOfFtp: 91,
  quietAtStepStartSeconds: 20,
  gapSecondsByLevel: [null, 60, 45, 30, 20],
  minimumGapSeconds: 10,
  countdownMarks: [30, 20],
  countdownWindowSeconds: 3,
  releaseWindowSeconds: 5,
  praiseGapSeconds: 120,
  recentLinesRemembered: 3,
} as const;
