export {
  type Analysis,
  analyseRide,
  type ChartSeries,
  type GapRow,
  type LapGroup,
  type LapRow,
  listRides,
  type PowerSlice,
  type RideSummary,
} from "./analysis.js";
export * from "./appleMusic.js";
export {
  BACKUP_VERSION,
  type Backup,
  type BackupInput,
  type BackupParse,
  backupChunks,
  parseBackup,
  restoreBackup,
  serialiseBackup,
} from "./backup.js";
export * from "./bluetoothLog.js";
export { calculate, type PowerStats } from "./calc.js";
export * from "./coach.js";
export * from "./coachClips.js";
export * from "./coachPhrases.js";
export * from "./coachSettings.js";
export type { DeviceKind, DeviceState } from "./connectedDevices.js";
export * from "./dataEngine.js";
export {
  type BandLimit,
  bandLimits,
  DECOUPLING_BANDS,
  type Effort,
  type EffortSample,
  findEfforts,
  type RideEfforts,
  rideEfforts,
  storedEfforts,
} from "./decoupling.js";
export {
  type Device,
  type Reading,
  type SimulatedHeartRateStrap,
  type SimulatedPowerMeter,
  type SimulatedTurbo,
  simulatedHeartRateStrap,
  simulatedPowerMeter,
  simulatedTurbo,
  type Turbo,
} from "./device.js";
export {
  type BluetoothPort,
  connectWithRetry,
  type DeviceMemory,
  isAdapterFailure,
  type KnownDevice,
  type PairOutcome,
  type PairStep,
  type SearchHelp,
  type SearchTimer,
} from "./deviceSearch.js";
export { type Devices, devices } from "./devices.js";
export {
  type Durability,
  durabilityOf,
  type ThresholdFigure,
} from "./durability.js";
export * from "./editHistory.js";
export {
  CALORIES_ESTIMATE_NOTE,
  caloriesFromWorkKj,
  ENERGY_UNITS,
  type EnergyUnit,
  formatEnergy,
  nextEnergyUnit,
} from "./energy.js";
export { exportFit } from "./fit.js";
export {
  type FitImportResult,
  importFit,
  type OutdoorRide,
  type OutdoorSample,
  type OutdoorSummary,
} from "./fitImport.js";
export { importFitFilesOnce } from "./fitImportModule.js";
export {
  type DayReadout,
  dailyLoads,
  dayReadout,
  FATIGUE_DAYS,
  FITNESS_DAYS,
  FITNESS_RANGES,
  type FitnessDay,
  type FitnessInput,
  type FitnessRange,
  FORM_ZONES,
  type FormZone,
  fitnessSeries,
  fitnessStart,
  fitnessWindow,
  forecastWindow,
  formZone,
  localDay,
  MIN_FITNESS_DAYS,
  stepDay,
} from "./fitness.js";
export * from "./fourWeeks.js";
export {
  CONTROL_POINT,
  connectFtmsTurbo,
  FTMS_SERVICE,
  type FtmsLink,
  type FtmsOptions,
  type FtmsTurbo,
  INDOOR_BIKE_DATA,
  parseIndoorBikeData,
} from "./ftms.js";
export * from "./ftpRetest.js";
export * from "./handshake.js";
export type {
  HeartRateLapStats,
  HeartRateLapTarget,
} from "./heartRateLap.js";
export {
  type IntervalsGet,
  intervalsIcuActivitySource,
} from "./intervalsClient.js";
export {
  type ActivityOutcome,
  type ActivitySource,
  type CancelToken,
  type DateRange,
  DEFAULT_CONCURRENCY,
  DEFAULT_SYNC_WEEKS,
  isLargeSyncRange,
  type RemoteActivity,
  type SourceFailure,
  type SourceResult,
  type SyncProgress,
  type SyncRangeOption,
  type SyncResult,
  syncIntervalsIcu,
  syncRangeFor,
} from "./intervalsImport.js";
export { type LapTableRow, lapPosition, lapTable } from "./lapTable.js";
export {
  type BuilderMode,
  type FtpResult,
  Library,
  type LibraryStore,
  memoryLibraryStore,
  type Profile,
  type RiderSaveResult,
  type SaveResult,
  type StartingForm,
  type StoredWorkout,
  type WeightResult,
  type WorkoutFile,
} from "./library.js";
export { type LiveStats, liveStats } from "./liveStats.js";
export * from "./mainZone.js";
export {
  type FakeMusicProvider,
  fakeMusicProvider,
  type MusicCommand,
  type MusicProblem,
  type MusicProvider,
} from "./music.js";
export * from "./musicService.js";
export * from "./musicSetup.js";
export * from "./musicSourceSettings.js";
export {
  manualOutdoorLoad,
  type OutdoorLoad,
  type OutdoorLoadMethod,
  type OutdoorRideData,
  outdoorLoad,
  type Thresholds,
} from "./outdoorLoad.js";
export {
  analyseOutdoorRide,
  deleteOutdoorRide,
  enterOutdoorLoad,
  type FileImport,
  type FitFile,
  importFitFiles,
  isOutdoorRideId,
  type LoadSource,
  MAX_ENTERED_LOAD,
  type OutdoorAction,
  outdoorRideId,
  readOutdoorRide,
} from "./outdoorStore.js";
export * from "./patternSession.js";
export {
  generatePattern,
  PATTERNS,
  type PatternDefinition,
  type PatternId,
  type PatternParameter,
  type PatternValues,
  patternDefinition,
  resolvePatternValues,
} from "./patterns.js";
export * from "./peakReach.js";
export * from "./peakRides.js";
export * from "./plannedWorkouts.js";
export * from "./plansModule.js";
export * from "./planWorkouts.js";
export * from "./playerMusicProvider.js";
export {
  type AllBests,
  allRideBests,
  BEST_DURATIONS,
  type BestWatts,
  bestsOfLines,
  type NewBest,
  newBests,
  type PowerBest,
  powerBests,
  type RideBests,
  rideBests,
  storedRideBests,
} from "./powerBests.js";
export * from "./powerProfile.js";
export {
  isValidDate,
  MAX_FTP,
  MAX_STARTING_LOAD,
  MAX_THRESHOLD_HEART_RATE,
  MIN_FTP,
  MIN_STARTING_LOAD,
  MIN_THRESHOLD_HEART_RATE,
  type RiderEntry,
  type RiderError,
  type RiderField,
  type RiderResult,
  type RiderValues,
  validateRider,
} from "./profile.js";
export * from "./rebuildWorkout.js";
export * from "./recordsRideAdapter.js";
export * from "./remote.js";
export * from "./remoteLink.js";
export {
  type ActionResult,
  type Clock,
  type ConnectionState,
  foldRideFile,
  freeRideActive,
  freeRideTarget,
  type Gap,
  type HeartRateHoldView,
  type HeartRateProblem,
  HOLD_BAND_BPM,
  HOLD_CEILING_PERCENT_OF_FTP,
  HOLD_CHANGE_PERCENT_OF_FTP,
  HOLD_INTERVAL_SECONDS,
  HOLD_SETTLE_SECONDS,
  HOLD_STATES,
  type HoldLimit,
  type HoldState,
  heartRateCeiling,
  heartRateHold,
  heartRateProblem,
  holdCeilingText,
  holdSettleSecondsLeft,
  holdSettlingText,
  holdState,
  type Lap,
  LOW_DEFAULT_WATTS,
  MAX_INTENSITY_ADJUSTMENT,
  MAX_TARGET_WATTS,
  MIN_TARGET_HEART_RATE,
  type MusicState,
  type MusicStopReason,
  memoryRideFile,
  type PauseReason,
  PEDAL_THRESHOLD_WATTS,
  type QueuedSong,
  type RecoverOptions,
  Ride,
  type RideEvent,
  type RideFile,
  type RideOptions,
  type RidePhase,
  type RideSample,
  type RideState,
  type SoundtrackQueue,
  type StartResult,
  type TrackEnd,
  targetPower,
} from "./ride.js";
export * from "./rideDeletion.js";
export * from "./rideFacts.js";
export {
  findInterruptedRide,
  type InterruptedRide,
  importedServerId,
  isImportedServerId,
  memoryRideFileStore,
  type RideFileStore,
} from "./ridefile.js";
export {
  isSameRide,
  matchRides,
  type RideMatch,
  SAME_RIDE_WINDOW_MS,
  startsSameRide,
} from "./rideMatch.js";
export * from "./rideOutbox.js";
export * from "./rideServerAdapter.js";
export * from "./rideSuggestions.js";
export * from "./rideSync.js";
export * from "./ridesModule.js";
export {
  MAP_ZONE_COLOURS,
  type RouteColouring,
  type RoutePoint,
  type RouteShapePoint,
  type RouteStretch,
  routeColouring,
  routePoints,
  routeShape,
} from "./routeColouring.js";
export * from "./saveModule.js";
export * from "./seasonPlan.js";
export {
  CYCLING_POWER_MEASUREMENT,
  CYCLING_POWER_SERVICE,
  connectHeartRateStrap,
  connectPowerMeter,
  HEART_RATE_MEASUREMENT,
  HEART_RATE_SERVICE,
  parseCyclingPowerMeasurement,
  parseHeartRateMeasurement,
  type Sensor,
  type SensorLink,
  type SensorOptions,
} from "./sensors.js";
export * from "./settingsModule.js";
export * from "./settingsSync.js";
export type {
  EnergyTier,
  MusicSources,
  SoundtrackEntry,
  Track,
} from "./soundtrack.js";
export * from "./spotify.js";
export * from "./starterWorkouts.js";
export * from "./stepAdjust.js";
export { STEP_COUNTDOWN_SECONDS, stepCountdown } from "./stepCountdown.js";
export * from "./suggestedPlaylists.js";
export * from "./suggestedTracks.js";
export * from "./textMode.js";
export {
  DEFAULT_THEME_CHOICE,
  isThemeChoice,
  resolveTheme,
  THEME_CHOICES,
  type Theme,
  type ThemeChoice,
} from "./theme.js";
export {
  focusWarning,
  type ScreenWakeLock,
  screenWakeLock,
  type WakeLockPort,
  type WakeLockSentinelPort,
  wantsWakeLock,
} from "./timing.js";
export {
  type BaselineBands,
  type BaselineRide,
  type BaselineWeek,
  type TrainingBaseline,
  trainingBaseline,
} from "./trainingBaseline.js";
export {
  type TrainingCalendar,
  type TrainingCalendarInput,
  type TrainingDay,
  type TrainingHorizonWeek,
  type TrainingPlanStatus,
  type TrainingProjection,
  type TrainingWeek,
  trainingCalendar,
} from "./trainingCalendar.js";
export {
  buildOutline,
  checkFtpGoal,
  type FtpGoal,
  type GoalCheck,
  MAX_GOAL_WEEKS,
  MIN_GOAL_WEEKS,
  nextMonday,
  type PlanEmphasis,
  type PlanWeek,
  planBaselineLoad,
  planZ4Share,
  type RebuiltOutline,
  rebuildOutline,
} from "./trainingPlan.js";
export {
  type IntervalsCredentials,
  type IntervalsPost,
  intervalsIcuUploader,
  type RideUploader,
  type UploadLedger,
  type UploadResult,
  uploadRide,
} from "./upload.js";
export {
  DEFAULT_RIDER_WEIGHT,
  MAX_RIDER_WEIGHT,
  MIN_RIDER_WEIGHT,
  type SpeedModel,
  speedModel,
  virtualSpeed,
} from "./virtualSpeed.js";
export {
  type HeartRateTarget,
  heartRateTargetText,
  heartRateZoneOfBpm,
  heartRateZoneSeconds,
  type ParseResult,
  type Plan,
  type PlannedStep,
  parseWorkout,
  planWorkout,
  type Target,
  type TargetUnit,
  type Workout,
  type WorkoutError,
  type WorkoutStep,
} from "./workout.js";
export {
  formatWorkoutModel,
  type ModelItem,
  type ModelParseResult,
  type ModelRepeat,
  type ModelStep,
  type ModelStepInRepeat,
  parseWorkoutModel,
  type WorkoutModel,
} from "./workoutModel.js";
export * from "./workoutModelEdit.js";
export * from "./workoutsModule.js";
export * from "./wPrimeBalance.js";
export { ZONES, type Zone, zoneOf } from "./zones.js";
