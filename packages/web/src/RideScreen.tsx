import {
  type ActionResult,
  type AppleMusicAccount,
  addMissingPlaylistsLabel,
  addSuggestedPlaylists,
  applyRemoteCommand,
  connectedMusicService,
  connectOnly,
  type DeviceKind,
  type Devices,
  encodeRemoteStatus,
  encodeUpdateNeeded,
  focusWarning,
  freeRideActive,
  freeRideTarget,
  type Gap,
  type Genre,
  type HeartRateProblem,
  heartRateHold,
  heartRateProblem,
  heartRateZoneOfBpm,
  holdCeilingText,
  holdSettleSecondsLeft,
  holdSettlingText,
  type KnownDevice,
  lapPosition,
  lapTable,
  liveStats,
  MAX_INTENSITY_ADJUSTMENT,
  MUSIC_SERVICE_LABELS,
  type MusicService,
  type MusicSetup,
  type MusicSourceStore,
  mainZoneOfPercent,
  parseRemoteMessage,
  prepareAppleMusic,
  prepareMusic,
  Ride,
  type RideFileStore,
  type RideOptions,
  type RideState,
  remoteStatus,
  type SettingValues,
  type SpotifyAccount,
  STEP_COUNTDOWN_SECONDS,
  shouldOfferMissingPlaylists,
  simulatedHeartRateStrap,
  simulatedTurbo,
  stepCountdown,
  type Turbo,
  targetPower,
  ZONES,
  zoneOf,
} from "@turbo/core";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ControlBar } from "./ControlBar.js";
import {
  browserClipPlayer,
  browserClipStore,
  clipVoice,
  createClipCache,
} from "./coachClips.js";
import { type CoachSettings, coachKey, readCoach } from "./coachSettings.js";
import {
  browserVoice,
  type CoachVoice,
  createCoachSpeaker,
} from "./coachSpeaker.js";
import { askConfirm, useBack, useBrowserBack } from "./confirm.js";
import { type Dock, readDock, saveDock } from "./controlBarDock.js";
import { readDistanceView, saveDistanceView } from "./distanceSetting.js";
import { readEnergyUnit, saveEnergyUnit } from "./energySetting.js";
import { finishAfterAsking } from "./finishConfirm.js";
import type { FinishSaved } from "./finishSave.js";
import { formatClock } from "./format.js";
import { STOPPED_PEDALLING_GAP_LABEL } from "./pauseLabels.js";
import "./ride.css";
import { onAccountChange } from "./accountIdentity.js";
import { browserAppleMusicPlayer } from "./appleMusicLink.js";
import { Button, Dialog, Notice, StatusPill } from "./components.js";
import { DevicesScreen } from "./DevicesScreen.js";
import { heartRateScale } from "./dial.js";
import { heartRateDialZone } from "./heartRateZone.js";
import { Icon } from "./icons.js";
import { LapsCard, lapDescription, lapName } from "./LapTable.js";
import { PreRide, Simulator, type Speed } from "./PreRide.js";
import type { PreRideMusicStatus } from "./PreRideMusic.js";
import { QrCode } from "./QrCode.js";
import { RideCoachControls } from "./RideCoachControls.js";
import { RideMusicControls } from "./RideMusicControls.js";
import { RideMusicMenu } from "./RideMusicMenu.js";
import { RideMusicPanel } from "./RideMusicPanel.js";
import { RideMusicQueue } from "./RideMusicQueue.js";
import {
  LapLine,
  PillGrid,
  PLACEHOLDER,
  PowerDial,
  RideSaved,
} from "./RideReadouts.js";
import { adoptConnectedTurbo, recoveredStatus } from "./recoveredRide.js";
import type { RemoteHost } from "./remoteHost.js";
import { pairingLink } from "./remotePairing.js";
import "./remote.css";
import { RemotePairingWait } from "./RemotePairingWait.js";
import {
  keepAccountChoices,
  type RideChoice,
  saveRideChoice,
} from "./rideChoices.js";
import { rideStrap } from "./rideStrap.js";
import { useScreenWakeLock, useTabInFront } from "./rideTiming.js";
import { useScrollToTop } from "./scrollToTop.js";
import { loadGenre, storedGenre } from "./spotifyLink.js";
import { browserSpotifyPlayer, spotifyAudio } from "./spotifyPlayer.js";
import {
  readStepCountdown,
  STEP_COUNTDOWN_CHANGED,
} from "./stepCountdownSetting.js";
import {
  applyTextSize,
  nextTextSize,
  TEXT_SIZE_LABELS,
  useTextSize,
} from "./textSize.js";
import { WorkoutGraph } from "./WorkoutGraph.js";

const TOAST_MS = 4000;

export type Simulation = ReturnType<typeof createSimulation>;

const SAVING_TEXT = "Saving your ride…";

export function createSimulation(start = Date.now()) {
  let base = Math.max(start, Date.now());
  let realBase = Date.now();
  let speed = 1;
  const now = () => base + (Date.now() - realBase) * speed;
  return {
    turbo: simulatedTurbo(),
    strap: simulatedHeartRateStrap(90),
    clock: { now },
    setSpeed(next: number) {
      base = now();
      realBase = Date.now();
      speed = next;
    },
    skip: (ms: number) => {
      base += ms;
    },
    heartRate: 90,
    heartRateAt: now(),
  };
}

function rideSubtitle(state: RideState): string {
  const zone = mainZoneOfPercent(state.plan.percent)?.name;
  const minutes = Math.max(1, Math.round(state.plan.durationSeconds / 60));
  return [zone, `${minutes} min`, `FTP ${state.ftp} W`]
    .filter(Boolean)
    .join(" · ");
}

const DISCARD_LABELS = { confirm: "Discard Ride", cancel: "Keep riding" };

function status(state: RideState): string {
  switch (state.phase) {
    case "waiting":
      return "Paused: start pedalling to begin the Workout";
    case "riding":
      return "Riding the Workout";
    case "paused":
      switch (state.pauseReason) {
        case "stopped-pedalling":
          return "Paused: you stopped pedalling. The Ride carries on when you pedal.";
        case "turbo-disconnected":
          if (state.turbo === "dropped")
            return "Paused: the Turbo disconnected";
          return "Paused: the Turbo is back. The Ride carries on when you pedal.";
        case "crash-recovery":
          return recoveredStatus(state).text;
        default:
          return "Paused";
      }
    case "cooldown":
      return "Cool-down: the Workout is over, keep spinning and press Finish when done";
    case "finished":
      return "Finished";
  }
}

export interface RideScreenProps {
  readonly account?: SettingValues;
  readonly onChoice?: (choice: RideChoice) => void;
  readonly source:
    | {
        readonly kind: "new";
        readonly name: string;
        readonly text: string;
        readonly rebuilt?: boolean;
        readonly smoothed?: readonly {
          readonly seconds: number;
          readonly text: string;
        }[];
        readonly simulated?: boolean;
      }
    | {
        readonly kind: "recovered";
        readonly ride: Ride;
        readonly sim: Simulation;
      };
  readonly ftp: number | null;
  readonly thresholdHeartRate?: number | null;
  readonly riderWeight: number;
  readonly wPrime?: number;
  readonly rideFiles: RideFileStore;
  readonly devices: Devices;
  readonly onOpenDevices: () => void;
  readonly known?: (kind: DeviceKind) => readonly KnownDevice[];
  readonly remote?: RemoteHost;
  readonly spotify?: SpotifyAccount;
  readonly musicSources?: MusicSourceStore;
  readonly appleMusic?: AppleMusicAccount;
  readonly appleMusicSources?: MusicSourceStore;
  readonly onOpenSettings?: () => void;
  readonly onOpenCalendar?: () => void;
  readonly onFinished?: (rideId: string) => void;
  readonly onSave?: (
    rideId: string,
    mode: "send" | "list",
  ) => Promise<FinishSaved>;
  readonly onClose: () => void;
}

export function RideScreen({
  account,
  onChoice,
  source,
  ftp,
  thresholdHeartRate = null,
  riderWeight,
  wPrime,
  rideFiles,
  devices,
  onOpenDevices,
  known,
  remote,
  spotify,
  musicSources,
  appleMusic,
  appleMusicSources,
  onOpenSettings,
  onOpenCalendar,
  onFinished,
  onSave,
  onClose,
}: RideScreenProps) {
  const sim = useRef(
    source.kind === "recovered" ? source.sim : createSimulation(),
  ).current;
  const [smoothing, setSmoothing] = useState(3);
  const pickedText =
    source.kind === "new"
      ? (source.smoothed?.find((s) => s.seconds === smoothing)?.text ??
        source.text)
      : "";
  const [ride, setRide] = useState<Ride | null>(
    source.kind === "recovered" ? source.ride : null,
  );
  const realTurbo = devices.turbo;
  const turbo: Turbo = realTurbo ?? sim.turbo;
  const realStrap = devices.strap;
  const powerMeter = devices.meter;
  const [useSimulated, setUseSimulated] = useState(
    source.kind === "new" && source.simulated === true,
  );
  const strapToPair = rideStrap(realStrap, useSimulated, sim.strap);
  const [discarded, setDiscarded] = useState(false);
  const [notYetAt, setNotYetAt] = useState<number | null>(null);
  const audioBlocked = useSyncExternalStore(
    spotifyAudio.subscribe,
    spotifyAudio.blocked,
    () => false,
  );
  const startSound = () => void spotifyAudio.activate();
  const [dock, setDock] = useState<Dock>(() => readDock());
  const [dockMoved, setDockMoved] = useState(false);
  const moveDock = (next: Dock) => {
    setDockMoved(true);
    setDock(next);
    saveDock(next);
  };
  const [speed, setSpeed] = useState<Speed>(1);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(
    null,
  );
  useEffect(() => {
    if (!message || message.bad || message.text === SAVING_TEXT) return;
    const id = window.setTimeout(() => setMessage(null), TOAST_MS);
    return () => window.clearTimeout(id);
  }, [message]);
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [handOff, setHandOff] = useState<string | null>(null);
  const [saveNotice, setSaveNotice] = useState<{
    id: string;
    kind: "not-saved" | "list-failed";
  } | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: hands off once per Ride, after "Ride saved" is on the screen
  useEffect(() => {
    if (handOff !== null) onFinished?.(handOff);
  }, [handOff]);
  useEffect(() => devices.subscribe(refresh), [devices]);

  const sendChoice = (c: RideChoice) => onChoice?.(c);
  const [coach, setCoach] = useState<CoachSettings>(() => {
    keepAccountChoices(account ?? {});
    return readCoach();
  });
  const [clips] = useState(() =>
    createClipCache(
      (url) => fetch(url),
      browserClipStore(),
      import.meta.env.BASE_URL,
    ),
  );
  const [voice] = useState<CoachVoice | null>(() => {
    const builtIn = browserVoice();
    const player = browserClipPlayer();
    return player ? clipVoice(clips, player, builtIn) : builtIn;
  });
  useEffect(() => {
    if (coach.on) void clips.prepare(coach.style);
  }, [clips, coach.on, coach.style]);
  useEffect(
    () =>
      onAccountChange(() => {
        setCoach(readCoach());
        setGenre(loadGenre());
      }),
    [],
  );
  const [coachBlocked, setCoachBlocked] = useState(voice === null);
  const changeCoach = (next: CoachSettings) => {
    setCoach(next);
    saveRideChoice({ key: "coach", value: next }, sendChoice);
    if (next.on && !coach.on && voice) voice.speak("", 0, () => undefined);
  };
  const [coachLine, setCoachLine] = useState<string | null>(null);
  const coachRef = useRef(coach);
  coachRef.current = coach;
  const changeCoachRef = useRef(changeCoach);
  changeCoachRef.current = changeCoach;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target;
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (target instanceof HTMLElement &&
          (target.tagName === "INPUT" ||
            target.tagName === "TEXTAREA" ||
            target.isContentEditable))
      )
        return;
      const next = coachKey(coachRef.current, e.key);
      if (next) changeCoachRef.current(next);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const rideIdRef = useRef<string | null>(null);
  const speaker = useMemo(
    () =>
      ride && voice
        ? createCoachSpeaker(voice, ride, () => setCoachBlocked(true))
        : null,
    [ride, voice],
  );
  useEffect(() => () => speaker?.stop(), [speaker]);

  const update = () => {
    const now = sim.clock.now();
    const seconds = Math.max(0, (now - sim.heartRateAt) / 1000);
    sim.heartRateAt = now;
    const power = turbo.reading().power ?? 0;
    const goal = 90 + 70 * Math.min(1.5, ftp ? power / ftp : 0);
    sim.heartRate += (goal - sim.heartRate) * (1 - 0.92 ** seconds);
    sim.strap.setHeartRate(Math.round(sim.heartRate));
    ride?.tick();
  };

  useEffect(() => {
    if (speed === 0 || discarded) return;
    const id = window.setInterval(() => {
      update();
      refresh();
    }, 250);
    return () => window.clearInterval(id);
  });

  const changeSpeed = (next: Speed) => {
    sim.setSpeed(next);
    setSpeed(next);
  };

  const jumpBeforeBoundary = () => {
    if (!ride) return;
    const leadSeconds = STEP_COUNTDOWN_SECONDS + 1;
    const at = ride.state.workoutSeconds;
    const next = lapTable(ride.state)
      .map((row) => row.startSeconds + row.durationSeconds)
      .find((end) => end - at > leadSeconds);
    if (next !== undefined) run(next - at - leadSeconds);
  };

  const run = (seconds: number) => {
    sim.skip(seconds * 1000);
    update();
    refresh();
  };

  const [countdownOn, setCountdownOn] = useState(() => readStepCountdown());
  useEffect(() => {
    const sync = () => setCountdownOn(readStepCountdown());
    window.addEventListener(STEP_COUNTDOWN_CHANGED, sync);
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener(STEP_COUNTDOWN_CHANGED, sync);
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);
  const countdown =
    countdownOn && ride && !discarded && ride.state
      ? stepCountdown(ride.state)
      : null;

  const coachOver = discarded || ride?.state.phase === "finished";
  useEffect(() => {
    const cue = speaker?.tick({
      on: coach.on,
      volume: coach.volume,
      coachStyle: coach.style,
      state: ride?.state ?? null,
      over: coachOver,
      thresholdHeartRate,
    });
    if (cue) setCoachLine(cue.text);
  });

  const act = useCallback((label: string, result: ActionResult) => {
    setMessage(
      result.ok
        ? { text: label, bad: false }
        : { text: result.message, bad: true },
    );
    refresh();
  }, []);

  const [, refreshRemote] = useReducer((n: number) => n + 1, 0);
  useEffect(() => remote?.subscribe(refreshRemote), [remote]);
  const remoteWasConnected = useRef(false);
  const remoteConnected = remote?.connected() ?? false;
  useEffect(() => {
    if (remoteConnected) remoteWasConnected.current = true;
  }, [remoteConnected]);
  const liveRide = ride && !discarded ? ride : null;
  const [connectingRemote, setConnectingRemote] = useState(false);
  const openConnectRemote = () => {
    if (remote && !remote.secret()) remote.pair();
    setConnectingRemote(true);
  };
  useEffect(() => {
    if (remoteConnected) setConnectingRemote(false);
  }, [remoteConnected]);
  const statusMessage = encodeRemoteStatus(remoteStatus(liveRide, coach));
  useEffect(() => {
    if (!remote) return;
    remote.publish(statusMessage);
    const id = window.setInterval(() => remote.publish(statusMessage), 1000);
    return () => window.clearInterval(id);
  }, [remote, statusMessage]);
  useEffect(
    () => () => remote?.publish(encodeRemoteStatus(remoteStatus(null))),
    [remote],
  );
  useEffect(
    () =>
      remote?.onMessage((text) => {
        const message = parseRemoteMessage(text);
        if (message.kind === "update-needed") remote.send(encodeUpdateNeeded());
        else if (message.kind === "command" && liveRide)
          applyRemoteCommand(
            liveRide,
            message.command,
            act,
            message.lap,
            message.value,
            {
              ...coachRef.current,
              set: (on, volume) =>
                changeCoachRef.current({
                  ...coachRef.current,
                  on: on ?? coachRef.current.on,
                  volume: volume ?? coachRef.current.volume,
                }),
            },
          );
      }),
    [remote, liveRide, act],
  );

  const device = (label: string, change: () => void) => {
    change();
    setMessage({ text: label, bad: false });
    refresh();
  };

  const [genre, setGenre] = useState(loadGenre);
  const [setup, setSetup] = useState<{
    busy: boolean;
    problem: {
      message: string;
      reconnect: boolean;
      service: MusicService;
      missingPlaylists?: boolean;
    } | null;
    addError: string | null;
  }>({ busy: false, problem: null, addError: null });

  const service = connectedMusicService({ spotify, appleMusic });
  useEffect(() => {
    if (service === "spotify") spotifyAudio.preload();
  }, [service]);
  const musicStatus = (): PreRideMusicStatus | null => {
    if (!spotify && !appleMusic) return null;
    if (!service) return "not-connected";
    if (
      service === "spotify" &&
      musicSources &&
      Object.keys(musicSources.load()).length === 0
    )
      return "needs-sources";
    return "ready";
  };
  const status = musicStatus();
  const addMissingLabel =
    status === "ready" &&
    service === "spotify" &&
    spotify &&
    musicSources &&
    shouldOfferMissingPlaylists(spotify, musicSources)
      ? addMissingPlaylistsLabel(musicSources)
      : null;

  const addPlaylists = async () => {
    if (!spotify || !musicSources) return;
    setSetup({ busy: true, problem: null, addError: null });
    let result = await addSuggestedPlaylists(spotify, musicSources);
    if (!result.ok && result.reconnect) {
      const signedIn = await spotify.connect();
      if (signedIn.ok)
        result = await addSuggestedPlaylists(spotify, musicSources);
      else result = { ...result, message: signedIn.message };
    }
    setSetup({
      busy: false,
      problem: null,
      addError: result.ok ? null : result.message,
    });
  };

  const reconnect = async () => {
    const which = setup.problem?.service ?? service;
    const account = which === "apple-music" ? appleMusic : spotify;
    if (!which || !account) return;
    setSetup({ busy: true, problem: null, addError: null });
    const result = await connectOnly(
      () => account.connect(),
      [which === "apple-music" ? spotify : appleMusic],
    );
    setSetup({
      busy: false,
      problem: result.ok
        ? null
        : { message: result.message, reconnect: true, service: which },
      addError: null,
    });
  };

  const prepare = (genre: Genre | "off"): Promise<MusicSetup> | null => {
    if (genre === "off") return null;
    const wait = (ms: number) =>
      new Promise<void>((r) => window.setTimeout(r, ms));
    if (service === "apple-music" && appleMusic && appleMusicSources)
      return prepareAppleMusic({
        account: appleMusic,
        sources: appleMusicSources,
        genre,
        player: browserAppleMusicPlayer(),
        wait,
        online: navigator.onLine,
      });
    if (service === "spotify" && spotify && musicSources)
      return prepareMusic({
        account: spotify,
        sources: musicSources,
        genre,
        player: browserSpotifyPlayer(),
        wait,
        online: navigator.onLine,
      });
    return null;
  };

  const silentAtStart = (): string | null => {
    if (status === "not-connected")
      return "No music service is connected, so this Ride would have no music.";
    if (status === "needs-sources")
      return "Suggested playlists are not set up, so this Ride would have no music.";
    if (status === "ready" && genre === "off" && storedGenre() === undefined)
      return "Music is off because no genre is chosen, so this Ride would have no music.";
    return null;
  };

  const start = async (withMusic = true) => {
    if (source.kind !== "new") return;
    if (withMusic) startSound();
    let music: RideOptions["music"];
    const unheard = withMusic && status ? silentAtStart() : null;
    if (unheard) {
      setSetup({
        busy: false,
        problem: {
          message: unheard,
          reconnect: false,
          service: service ?? "spotify",
        },
        addError: null,
      });
      return;
    }
    const preparing = withMusic && status === "ready" ? prepare(genre) : null;
    if (preparing && service) {
      setSetup({ busy: true, problem: null, addError: null });
      const prepared = await preparing;
      if (prepared.kind === "problem") {
        setSetup({
          busy: false,
          problem: {
            message: prepared.message,
            reconnect: prepared.reconnect,
            service,
            missingPlaylists: prepared.missingPlaylists === true,
          },
          addError: null,
        });
        return;
      }
      setSetup({ busy: false, problem: null, addError: null });
      if (prepared.kind === "ready")
        music = {
          provider: prepared.provider,
          genre,
          service,
          sources: prepared.sources,
        };
    }
    const rideId = crypto.randomUUID();
    const result = Ride.start({
      name: source.name,
      text: pickedText,
      ftp,
      thresholdHeartRate,
      riderWeight,
      turbo,
      heartRateStrap: strapToPair,
      powerMeter,
      clock: sim.clock,
      id: rideId,
      file: rideFiles.file(rideId),
      ...(music ? { music } : {}),
    });
    if (result.ok) {
      rideIdRef.current = rideId;
      setRide(result.ride);
      setMessage({
        text: "Ride started. It is Paused until you start pedalling.",
        bad: false,
      });
    } else {
      setMessage({ text: result.message, bad: true });
    }
  };

  const [rideMusicBusy, setRideMusicBusy] = useState(false);
  const chooseMusic = async (g: Genre | "off") => {
    if (!ride) return;
    setGenre(g);
    saveRideChoice({ key: "genre", value: g }, sendChoice);
    if (g === "off") {
      ride.turnMusicOff();
      refresh();
      return;
    }
    const preparing = status === "ready" && service ? prepare(g) : null;
    if (!preparing || !service) {
      refresh();
      return;
    }
    setRideMusicBusy(true);
    const prepared = await preparing;
    setRideMusicBusy(false);
    if (prepared.kind === "ready")
      ride.setMusic({
        provider: prepared.provider,
        genre: g,
        service,
        sources: prepared.sources,
      });
    else if (prepared.kind === "problem")
      setMessage({ text: prepared.message, bad: true });
    else
      setMessage({
        text: "Music could not start: you are offline. The Ride carries on.",
        bad: true,
      });
    refresh();
  };

  const discard = async () => {
    if (
      !ride ||
      !(await askConfirm(
        "Discard this Ride? Its Ride File will be deleted and cannot be recovered.",
        DISCARD_LABELS,
      ))
    )
      return;
    ride.discard();
    setDiscarded(true);
    setMessage({ text: "Ride discarded.", bad: false });
  };

  const close = async () => {
    const inProgress = ride && !discarded && ride.state.phase !== "finished";
    if (inProgress) {
      if (
        !(await askConfirm(
          "Leave and discard the Ride in progress? Its Ride File will be deleted.",
          DISCARD_LABELS,
        ))
      )
        return;
      ride.discard();
    }
    onClose();
  };

  useBack(() => void close());
  useBrowserBack(() => void close());
  if (ride && !discarded && source.kind === "recovered")
    adoptConnectedTurbo(ride, devices);
  const state = ride?.state;
  const over = !state || discarded || state.phase === "finished";
  const [reconnecting, setReconnecting] = useState(false);
  const strapBackInDialog =
    reconnecting && state?.heartRate === "dropped" && !!strapToPair?.connected;
  useEffect(() => {
    if (strapBackInDialog && ride && strapToPair)
      ride.pairHeartRateStrap(strapToPair);
  }, [strapBackInDialog, ride, strapToPair]);
  const phase = !state || discarded ? null : state.phase;
  useScrollToTop(ride ? "ride" : "pre-ride");
  const [wakeLockProblem, setWakeLockProblem] = useState<string | null>(null);
  useScreenWakeLock(phase, setWakeLockProblem);
  const background = focusWarning(phase, useTabInFront());

  if (!ride && source.kind === "new") {
    return (
      <PreRide
        name={source.name}
        text={pickedText}
        rebuilt={source.rebuilt}
        smoothing={
          source.smoothed
            ? {
                seconds: smoothing,
                choices: source.smoothed.map((s) => s.seconds),
                onPick: setSmoothing,
              }
            : undefined
        }
        ftp={ftp}
        thresholdHeartRate={thresholdHeartRate}
        sim={sim}
        realTurbo={realTurbo}
        realStrap={realStrap}
        powerMeter={powerMeter}
        useSimulated={useSimulated}
        deviceState={devices.state}
        adapterUnavailable={devices.adapterUnavailable()}
        speed={speed}
        message={message}
        onBack={() => void close()}
        onOpenDevices={onOpenDevices}
        onUseSimulated={() => setUseSimulated(true)}
        onStart={() => void start()}
        music={
          status
            ? {
                status,
                genre,
                onGenre: (g) => {
                  setGenre(g);
                  saveRideChoice({ key: "genre", value: g }, sendChoice);
                  setSetup((m) => ({ ...m, problem: null }));
                },
                service:
                  MUSIC_SERVICE_LABELS[
                    setup.problem?.service ?? service ?? "spotify"
                  ],
                problem: setup.problem,
                addMissingLabel,
                busy: setup.busy,
                addError: setup.addError,
                onOpenSettings: () => onOpenSettings?.(),
                onAddPlaylists: () => void addPlaylists(),
                onReconnect: () => void reconnect(),
                onRideWithoutMusic: () => void start(false),
              }
            : undefined
        }
        onSpeed={changeSpeed}
        onSkip={run}
        onDevice={device}
        known={known}
        onPair={(kind) => devices.pair(kind)}
      />
    );
  }

  const trySave = (
    id: string,
    mode: "send" | "list",
    result?: ActionResult,
  ) => {
    if (!onSave) return;
    setSaveNotice(null);
    setMessage({ text: SAVING_TEXT, bad: false });
    refresh();
    void onSave(id, mode)
      .catch((): FinishSaved => "not-saved")
      .then((answer) => {
        if (answer === "listed") {
          act("Ride saved", result ?? { ok: true });
          setHandOff(id);
          return;
        }
        setMessage(null);
        setSaveNotice({ id, kind: answer });
      });
  };
  const reportFinished = (finishing: Ride, result: ActionResult) => {
    if (result.ok && onSave && onFinished) {
      trySave(finishing.id, "send", result);
      return;
    }
    act("Ride saved", result);
    if (result.ok) onFinished?.(finishing.id);
  };
  const paused = state?.phase === "paused" || state?.phase === "waiting";
  const askFinish =
    !!state &&
    !over &&
    state.phase === "paused" &&
    state.pauseReason === "stopped-pedalling" &&
    state.workoutSeconds >= state.plan.durationSeconds &&
    notYetAt !== state.pauses.length;
  const simulator = realTurbo ? null : (
    <Simulator
      sim={sim}
      speed={speed}
      turboSimulated
      onSpeed={changeSpeed}
      onSkip={run}
      onJumpBeforeStep={jumpBeforeBoundary}
      onDevice={device}
    />
  );

  const saved = !!state && !discarded && state.phase === "finished";
  const savedLoad = state && saved ? liveStats(state).load : null;
  const bpmHold = ride && !saved ? heartRateHold(ride.state) : null;
  const lowerDisabled = bpmHold
    ? bpmHold.targetBpm <= bpmHold.floorBpm
    : (ride?.state.adjustment ?? 0) <= -MAX_INTENSITY_ADJUSTMENT;
  const raiseDisabled = bpmHold
    ? bpmHold.targetBpm >= bpmHold.ceilingBpm
    : (ride?.state.adjustment ?? 0) >= MAX_INTENSITY_ADJUSTMENT;
  const adjustedLabel = bpmHold ? "Target heart rate" : "Intensity";
  const controlBar =
    ride && !saved ? (
      <ControlBar
        dock={dock}
        refocus={dockMoved}
        onDock={moveDock}
        paused={paused}
        waiting={state?.phase === "waiting"}
        over={over}
        discardDisabled={discarded}
        intensity={100 + ride.state.adjustment}
        freeRideWatts={
          freeRideActive(ride.state) ? freeRideTarget(ride.state) : null
        }
        onFreeRide={(d) => act("Target power changed", ride.adjustFreeRide(d))}
        targetBpm={bpmHold?.targetBpm ?? null}
        lowerDisabled={lowerDisabled}
        raiseDisabled={raiseDisabled}
        onToggle={() =>
          paused ? act("Resumed", ride.resume()) : act("Paused", ride.pause())
        }
        onLower={() => act(`${adjustedLabel} lowered`, ride.adjust(-1))}
        onRaise={() => act(`${adjustedLabel} raised`, ride.adjust(1))}
        onSkip={() => act("Step skipped", ride.skip())}
        onLap={() => act("Lap added", ride.lap())}
        onFinish={() => {
          void finishAfterAsking(ride).then((result) => {
            if (result) reportFinished(ride, result);
          });
        }}
        onDiscard={() => void discard()}
        extra={
          state && !over && state.turbo === "dropped" && turbo.connected ? (
            <Button
              onClick={() =>
                act(
                  "Turbo paired. It holds the low default until you Resume.",
                  ride.pairTurbo(turbo),
                )
              }
            >
              Pair Turbo
            </Button>
          ) : null
        }
      />
    ) : null;

  const remoteButton =
    remote && !over ? (
      <Button
        compact
        aria-label={
          remote.connected() ? "Remote: connected" : "Remote: not connected"
        }
        onClick={openConnectRemote}
      >
        {remote.connected() ? "Remote: connected" : "Remote: not connected"}
      </Button>
    ) : null;

  return (
    <section className="ride-screen">
      <header className="ride-header">
        {saved ? null : (
          <Button className="ride-back" onClick={() => void close()}>
            <Icon name="back" />
            Library
          </Button>
        )}
        <div className="ride-header__text">
          <h2 className="ride-title-name">
            {state?.name ?? (source.kind === "new" ? source.name : "")}
          </h2>
          {state ? (
            <p className="ride-subtitle">{rideSubtitle(state)}</p>
          ) : null}
        </div>
        {ride && !over ? (
          <RideMusicMenu musicOn={ride.musicState.status === "on"}>
            <RideMusicPanel
              key={JSON.stringify(ride.musicState)}
              mode={
                ride.musicState.status === "silent"
                  ? {
                      kind: "stopped",
                      reason: musicStopReason(ride.musicState),
                    }
                  : { kind: ride.musicState.status }
              }
              genre={genre}
              connection={status ?? "none"}
              busy={rideMusicBusy}
              onChoose={(g) => void chooseMusic(g)}
              onRetry={() => void chooseMusic(genre)}
              onOpenSettings={() => onOpenSettings?.()}
            />

            {ride.musicState.status === "on" && ride.soundtrackQueue ? (
              <RideMusicQueue
                queue={ride.soundtrackQueue}
                audioBlocked={audioBlocked}
                onStartSound={startSound}
              />
            ) : null}

            {ride.musicPlayback ? (
              <RideMusicControls
                playback={ride.musicPlayback}
                playOnly={ride.musicState.status === "silent"}
                onPlay={() => act("Music playing", ride.playMusic())}
                onPause={() => act("Music paused", ride.pauseMusic())}
                volume={ride.musicLevel.volume}
                muted={ride.musicLevel.muted}
                disabled={over}
                onVolume={(v) => {
                  ride.setMusicVolume(v);
                  refresh();
                }}
                onMuted={(m) => {
                  ride.setMusicMuted(m);
                  refresh();
                }}
                onNextSong={() => act("Next song", ride.nextSong())}
              />
            ) : null}

            <RideCoachControls
              on={coach.on}
              volume={coach.volume}
              coachStyle={coach.style}
              blocked={coachBlocked}
              onToggle={(on) => changeCoach({ ...coach, on })}
              onVolume={(volume) => changeCoach({ ...coach, volume })}
              onStyle={(chosen) => changeCoach({ ...coach, style: chosen })}
            />
          </RideMusicMenu>
        ) : null}
      </header>

      <div className="ride-messages">
        {remote?.connected() ? (
          <StatusPill tone="ok" className="ride-remote">
            Remote connected
          </StatusPill>
        ) : remote?.secret() && remoteWasConnected.current ? (
          <>
            <StatusPill tone="idle" className="ride-remote">
              Remote disconnected
            </StatusPill>
            {over ? null : (
              <Button compact onClick={() => setReconnecting(true)}>
                Reconnect
              </Button>
            )}
          </>
        ) : remote && !remote.secret() ? (
          <Button compact className="ride-remote" onClick={openConnectRemote}>
            Pair a Remote
          </Button>
        ) : remote?.secret() && !over ? (
          <Button compact className="ride-remote" onClick={openConnectRemote}>
            Connect Remote
          </Button>
        ) : null}
        {background ? (
          <Notice>
            This tab is in the background. Bring it to the front.
            <details className="ride-notice-detail">
              <summary>Why</summary>
              {background}
            </details>
          </Notice>
        ) : null}
        {wakeLockProblem ? <Notice>{wakeLockProblem}</Notice> : null}
        {saveNotice ? (
          <Notice
            action={
              <>
                <Button
                  onClick={() =>
                    trySave(
                      saveNotice.id,
                      saveNotice.kind === "list-failed" ? "list" : "send",
                    )
                  }
                >
                  Try again
                </Button>
                {saveNotice.kind === "not-saved" ? (
                  <Button onClick={() => setHandOff(saveNotice.id)}>
                    Go to Calendar
                  </Button>
                ) : null}
              </>
            }
          >
            {saveNotice.kind === "not-saved"
              ? "Your ride isn't saved to your account yet. It's safe on this device."
              : "Ride saved. The Calendar can't load right now."}
          </Notice>
        ) : null}
        {askFinish && ride && state ? (
          <Notice
            action={
              <>
                <Button onClick={() => reportFinished(ride, ride.finish())}>
                  Finish Ride
                </Button>
                <Button onClick={() => setNotYetAt(state.pauses.length)}>
                  Not yet
                </Button>
              </>
            }
          >
            Workout complete. Finish the Ride?
          </Notice>
        ) : null}
        {state && !over && state.turbo === "dropped" ? (
          <Notice tone="problem">
            The Turbo disconnected. btc is reconnecting it…
          </Notice>
        ) : null}
        {state && !over && state.heartRate === "dropped" ? (
          <Notice
            tone="problem"
            action={
              <Button onClick={() => setReconnecting(true)}>Reconnect</Button>
            }
          >
            The heart-rate strap disconnected. Pair it again, or carry on
            without heart rate.
          </Notice>
        ) : null}
        {message?.bad ? (
          <Notice
            tone="problem"
            action={<Button onClick={() => setMessage(null)}>Dismiss</Button>}
          >
            {message.text}
          </Notice>
        ) : null}
      </div>
      {connectingRemote && remote && !over ? (
        <ConnectRemoteDialog
          remote={remote}
          onClose={() => setConnectingRemote(false)}
        />
      ) : null}
      {reconnecting && !over ? (
        <ReconnectDialog
          devices={devices}
          remote={remote}
          known={known ?? noKnown}
          onClose={() => setReconnecting(false)}
        />
      ) : null}
      <div
        className={`ride-toast ride-toast--${dock === "top" ? "bottom" : "top"}`}
        role="status"
        aria-live="polite"
      >
        {message && !message.bad && (!saved || onSave) ? (
          <span className="ride-toast__text">
            <Icon name="check" />
            {message.text}
          </span>
        ) : null}
      </div>

      {saved && state && !onFinished ? (
        <RideSaved
          duration={formatClock(liveStats(state).elapsedSeconds)}
          distance={(state.distance / 1000).toFixed(2)}
          load={savedLoad === null ? PLACEHOLDER : savedLoad.toFixed(0)}
          onOpenCalendar={onOpenCalendar}
          onBack={() => void close()}
        />
      ) : null}

      {ride && dock === "top" ? controlBar : null}

      {countdown !== null ? (
        <p className="ride-step-countdown" aria-hidden="true">
          {countdown}
        </p>
      ) : null}

      {ride && !over && coachLine ? (
        <p className="ride-coach-line" role="status" aria-live="polite">
          {coachLine}
        </p>
      ) : null}

      {state ? (
        <RideStatus
          state={state}
          discarded={discarded}
          remoteButton={remoteButton}
          onOpenDevices={onOpenDevices}
          simulator={simulator}
          thresholdHeartRate={thresholdHeartRate}
          wPrime={wPrime}
        />
      ) : (
        <>
          <Notice>
            Press Start Ride to pair the simulated Turbo and begin.
          </Notice>
          {simulator}
        </>
      )}
      {ride && dock === "bottom" ? controlBar : null}
    </section>
  );
}

function useElementSize() {
  const [size, setSize] = useState<{ width: number; height: number } | null>(
    null,
  );
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const box = el.getBoundingClientRect();
      const next = {
        width: Math.round(box.width),
        height: Math.round(box.height),
      };
      setSize((old) =>
        old && old.width === next.width && old.height === next.height
          ? old
          : next.width > 0 && next.height > 0
            ? next
            : old,
      );
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [size, ref] as const;
}

function RideStatus({
  state,
  discarded,
  remoteButton,
  onOpenDevices,
  simulator,
  thresholdHeartRate,
  wPrime,
}: {
  state: RideState;
  discarded: boolean;
  remoteButton: ReactNode;
  onOpenDevices: () => void;
  simulator: ReactNode;
  thresholdHeartRate: number | null;
  wPrime: number | undefined;
}) {
  const textSize = useTextSize();
  const [energyUnit, setEnergyUnit] = useState(() => readEnergyUnit());
  const [distanceView, setDistanceView] = useState(() => readDistanceView());
  const [lapsOpen, setLapsOpen] = useState(false);
  const [chartSize, chartRef] = useElementSize();
  const live = liveStats(state);
  const total = state.plan.durationSeconds;
  const inWorkout = state.workoutSeconds < total && state.phase !== "finished";
  const rows = lapTable(state);
  const currentRow = inWorkout
    ? (rows.find((r) => r.status === "current") ?? null)
    : null;
  const stepIndex =
    state.plan.stepAt[Math.min(state.workoutSeconds, total - 1)];
  const step =
    stepIndex === undefined ? undefined : state.plan.steps[stepIndex];
  const timeLeft =
    inWorkout && step
      ? formatClock(
          step.startSeconds + step.durationSeconds - state.workoutSeconds,
        )
      : null;
  const last = state.samples[state.samples.length - 1];
  const current = state.phase === "finished" ? undefined : last;
  let currentLapName = "Cool-down";
  if (state.phase === "finished") currentLapName = "Finished";
  else if (currentRow) currentLapName = lapName(currentRow);
  const lastGap = state.pauses[state.pauses.length - 1];
  const showPhase =
    state.phase === "paused" ||
    state.phase === "waiting" ||
    state.phase === "finished";
  const showOpenDevices =
    !discarded &&
    state.phase === "paused" &&
    state.pauseReason === "crash-recovery" &&
    recoveredStatus(state).needsDevices;
  const number = (v: number | null | undefined, digits = 0) =>
    v === null || v === undefined ? PLACEHOLDER : v.toFixed(digits);
  const power = current?.power ?? null;
  const powerZone =
    power === null ? null : (ZONES[zoneOf((power / state.ftp) * 100)] ?? null);
  const targetWatts =
    inWorkout && state.plan.watts
      ? targetPower({ ...state, phase: "riding" })
      : null;
  const problem = heartRateProblem(state);
  const settleSecondsLeft = holdSettleSecondsLeft(state);
  const hold = problem === "no-strap" ? null : heartRateHold(state);
  const zone = hold
    ? heartRateDialZone(current?.heartRate ?? null, thresholdHeartRate)
    : powerZone;
  const speedKmh = current?.speed == null ? null : current.speed * 3.6;

  return (
    <>
      <div className="ride-live">
        <div className="ride-grid ride-live__main">
          <section aria-label="Ride readouts" className="ride-readouts">
            <div className="ride-live__gauge">
              <PowerDial
                power={power}
                target={targetWatts}
                finished={state.phase === "finished"}
                zone={zone}
                lapLeft={timeLeft}
                rings={{
                  heartRate: {
                    bpm: current?.heartRate ?? null,
                    scale:
                      thresholdHeartRate !== null && thresholdHeartRate > 0
                        ? heartRateScale(thresholdHeartRate, 0)
                        : { min: 40, max: 200 },
                  },
                  cadence: current?.cadence ?? null,
                  load:
                    live.plannedLoad === null || live.load === null
                      ? null
                      : { done: live.load, planned: live.plannedLoad },
                }}
                heartRate={
                  hold
                    ? {
                        bpm: current?.heartRate ?? null,
                        target: hold.targetBpm,
                        scale: heartRateScale(
                          thresholdHeartRate,
                          hold.targetBpm - hold.adjustmentBpm,
                        ),
                      }
                    : null
                }
              />
            </div>
            <div className="ride-live__side">
              {problem ? (
                <p className="ride-hold-limit" role="status">
                  {HEART_RATE_PROBLEM_TEXT[problem]}
                </p>
              ) : null}
              {!problem && hold && settleSecondsLeft > 0 ? (
                <p className="ride-hold-limit" role="status">
                  {holdSettlingText(settleSecondsLeft)}
                </p>
              ) : null}
              {!problem && hold?.limit ? (
                <p className="ride-hold-limit" role="status">
                  {holdCeilingText(hold.ceilingWatts)}
                </p>
              ) : null}
              <LapLine
                position={lapPosition(rows, currentRow)}
                name={currentLapName}
                target={
                  currentRow
                    ? lapDescription(
                        currentRow,
                        hold
                          ? heartRateZoneOfBpm(
                              hold.targetBpm,
                              thresholdHeartRate,
                            )
                          : null,
                        hold?.targetBpm ?? null,
                      )
                    : null
                }
                finished={state.phase === "finished" && !discarded}
              />
              <PillGrid
                vitals={{
                  heartRate:
                    current?.heartRate == null
                      ? PLACEHOLDER
                      : String(Math.round(current.heartRate)),
                  cadence:
                    current?.cadence == null
                      ? PLACEHOLDER
                      : String(Math.round(current.cadence)),
                  load: live.load === null ? PLACEHOLDER : live.load.toFixed(1),
                  plannedLoad:
                    live.plannedLoad === null
                      ? ""
                      : live.plannedLoad.toFixed(1),
                }}
                heartRate={
                  hold
                    ? { label: "Power", value: number(power), unit: "W" }
                    : null
                }
                speed={number(speedKmh, 1)}
                distance={
                  state.distance > 0 || last?.distance != null
                    ? (state.distance / 1000).toFixed(2)
                    : PLACEHOLDER
                }
                distanceView={distanceView}
                onCycleDistanceView={(next) => {
                  saveDistanceView(next);
                  setDistanceView(next);
                }}
                averagePower={number(live.averagePower)}
                workKj={live.averagePower === null ? null : live.workKj}
                energyUnit={energyUnit}
                onCycleEnergy={(next) => {
                  saveEnergyUnit(next);
                  setEnergyUnit(next);
                }}
                load={live.load === null ? PLACEHOLDER : live.load.toFixed(1)}
                plannedLoad={
                  live.plannedLoad === null
                    ? ""
                    : `of ${Math.round(live.plannedLoad)} planned`
                }
                elapsed={formatClock(live.elapsedSeconds)}
                toGo={formatClock(live.remainingSeconds)}
              />
            </div>
          </section>
        </div>
        <div
          className="ride-live__chart"
          data-testid="ride-live-chart"
          ref={chartRef}
        >
          <div data-confirm-anchor="ride-chart" />
          {state.plan.percent ? (
            <WorkoutGraph
              plan={state.plan}
              percent={state.plan.percent}
              ftp={state.ftp}
              {...(wPrime === undefined ? {} : { wPrime })}
              ride={{
                samples: state.samples,
                playhead: state.workoutSeconds + state.cooldownSeconds,
              }}
              compact
              backdrop
              fit={
                chartSize && state.ftp
                  ? { ...chartSize, width: chartSize.width - 104 }
                  : chartSize
              }
            />
          ) : null}
        </div>
      </div>
      <LapsCard
        rows={rows}
        open={lapsOpen}
        onToggle={() => setLapsOpen((o) => !o)}
        timeLeft={timeLeft}
      />
      <div className="ride-statusbar">
        <p className="ride-status" role="status">
          {discarded ? (
            <b>Discarded</b>
          ) : showPhase ? (
            <b>{status(state)}</b>
          ) : null}
          {showOpenDevices ? (
            <Button compact onClick={onOpenDevices}>
              Open Devices
            </Button>
          ) : null}
        </p>
        {lastGap ? (
          <details className="ride-gaps">
            <summary>Gaps: {state.pauses.length}</summary>
            {describeGap(lastGap)}
          </details>
        ) : null}
        {remoteButton}
        <button
          type="button"
          className="ride-text-size"
          aria-label={`Text size: ${TEXT_SIZE_LABELS[textSize]}. Activate to change it.`}
          onClick={() => applyTextSize(nextTextSize(textSize))}
        >
          Text size: {TEXT_SIZE_LABELS[textSize]}
        </button>
        {simulator}
      </div>
    </>
  );
}

const HEART_RATE_PROBLEM_TEXT: Record<HeartRateProblem, string> = {
  lost: "Heart rate is lost, so power is held where it is.",
  "no-strap":
    "No heart-rate strap is connected, so this Step rides its starting power.",
  "no-threshold":
    "This Step rides its starting power. Add your threshold heart rate in your Profile to hold it.",
};

const GAP_REASONS: Record<Gap["reason"], string> = {
  rider: "Paused",
  "turbo-disconnected": "Turbo disconnected",
  "crash-recovery": "Crash",
  "stopped-pedalling": STOPPED_PEDALLING_GAP_LABEL,
};

function describeGap(gap: Gap): string {
  const seconds = (to: number) => formatClock((to - gap.from) / 1000);
  const length = gap.to === null ? "ongoing" : seconds(gap.to);
  const crash =
    gap.recoveredAt === undefined
      ? ""
      : `, ${seconds(gap.recoveredAt)} until recovery`;
  return `${GAP_REASONS[gap.reason]} at ${formatClock(gap.workoutSecond)}: ${length}${crash}`;
}

const STOP_REASONS = {
  "not-premium": "Music needs Spotify Premium.",
  "signed-out": "Spotify sign-in expired.",
  offline: "Spotify could not be reached.",
  unavailable: "Spotify could not be reached.",
  failed: "The player could not start.",
} as const;

function musicStopReason(state: {
  reason: keyof typeof STOP_REASONS;
  message?: string;
}): string {
  return state.message ?? STOP_REASONS[state.reason];
}

const noKnown = (): readonly KnownDevice[] => [];

function ReconnectDialog({
  devices,
  remote,
  known,
  onClose,
}: {
  devices: Devices;
  remote: RemoteHost | undefined;
  known: (kind: DeviceKind) => readonly KnownDevice[];
  onClose: () => void;
}) {
  useBack(onClose);
  return (
    <Dialog
      label="Reconnect devices"
      className="ride-reconnect"
      onBackdropClick={onClose}
    >
      <Button onClick={onClose}>Close</Button>
      <DevicesScreen
        devices={devices}
        {...(remote ? { remote } : {})}
        known={known}
      />
    </Dialog>
  );
}

function ConnectRemoteDialog({
  remote,
  onClose,
}: {
  remote: RemoteHost;
  onClose: () => void;
}) {
  useBack(onClose);
  const secret = remote.secret();
  const link = secret ? pairingLink(window.location.href, secret) : null;
  return (
    <Dialog
      label="Connect Remote"
      className="ride-reconnect"
      onBackdropClick={onClose}
    >
      <Button onClick={onClose}>Close</Button>
      {link ? (
        <div className="remote-pairing">
          <QrCode text={link} label="Pairing QR that opens the Remote" />
          <RemotePairingWait remote={remote} />
          <a className="remote-pairing__link" href={link}>
            {link}
          </a>
        </div>
      ) : null}
    </Dialog>
  );
}
