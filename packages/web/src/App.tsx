import { useQueryClient } from "@tanstack/react-query";
import {
  AppleMusicAccount,
  devices as buildDevices,
  type DeviceKind,
  type Devices,
  findInterruptedRide,
  type InterruptedRide,
  type KnownDevice,
  Library,
  localDay,
  RIDE_SEND_QUEUE_KEY,
  Ride,
  type RideFileStore,
  type RideUpload,
  SpotifyAccount,
} from "@turbo/core";
import {
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useLocation, useNavigate, useNavigationType } from "react-router";
import { AccountCalendar } from "./AccountCalendar.js";
import { AccountFitness } from "./AccountFitness.js";
import { AccountScreen } from "./AccountScreen.js";
import {
  AccountSettings,
  SettingsSaveFailure,
  SettingsSaverProvider,
} from "./AccountSettings.js";
import { AccountWorkouts } from "./AccountWorkouts.js";
import { ANSWER_DB, answerDbName, openAnswerDb } from "./accountCache.js";
import { onAccountChange } from "./accountIdentity.js";
import { useAccountPlans, useSavePlan } from "./accountPlans.js";
import {
  accountHoldsSettings,
  libraryWithAccount,
  riderSettings,
  rideSettings,
  SETTINGS_KEY,
  useAccountSettings,
  useCachedSettings,
  useSaveSetting,
} from "./accountSettings.js";
import { useSaveWorkout } from "./accountWorkouts.js";
import {
  browserAppleMusicLink,
  localStorageAppleMusicSourceStore,
  localStorageAppleMusicTokenStore,
} from "./appleMusicLink.js";
import { accountEnabled, loadAuth } from "./auth.js";
import { setRidingForRecovery } from "./authRecovery.js";
import { BottomMenu } from "./BottomMenu.js";
import { areaFor, browserOwner, rememberedArea } from "./browserOwner.js";
import { btLog, logAdapter } from "./btLog.js";
import { calendarListRange, fetchCalendarRange } from "./calendarRange.js";
import { clearKeptCoachLog } from "./coachLog.js";
import { askConfirm, ConfirmHost } from "./confirm.js";
import { DevicesScreen } from "./DevicesScreen.js";
import { useCopyDeviceRecords } from "./deviceRecordsCopy.js";
import { indexedDbDeviceStore } from "./deviceStore.js";
import { reportSpotifyRefusal } from "./errorReporting.js";
import { GIVE_UP_MS, saveFinishedRide } from "./finishSave.js";
import { closeInnerPage, innerPageOpen } from "./innerPage.js";
import { localStorageMemory } from "./knownDevices.js";
import {
  type Screen,
  START_SCREEN,
  saveSidebarCollapsed,
  screenFromPath,
  screenPath,
  showsMenu,
  showsResumeBanner,
  sidebarCollapsed,
  sidebarDisabled,
  storedSidebarCollapsed,
} from "./menu.js";
import { OnboardingDialog } from "./OnboardingDialog.js";
import { hasRememberedSession, OFFLINE_LABEL } from "./offlineSession.js";
import { generateDueWeeks } from "./planWorkouts.js";
import { useCopyDeviceProfile } from "./profileCopy.js";
import { PlanTokenProvider } from "./RemovePlan.js";
import { ResumeBanner } from "./ResumeBanner.js";
import {
  createSimulation,
  RideScreen,
  type RideScreenProps,
} from "./RideScreen.js";
import { createRemoteHost } from "./remoteHost.js";
import { handshakeKey } from "./remotePairing.js";
import { backFromDevices, openDevices, type RideDetour } from "./rideDetour.js";
import { startRidesSync, subscribeUploadQueue } from "./ridesSync.js";
import { AccountContext, ScreenHeader } from "./ScreenHeader.js";
import { SeasonPlanAskHost, seasonPlanAskOpen } from "./SeasonPlanAsk.js";
import { Sidebar } from "./Sidebar.js";
import { StorageNotice, storageNoticeChecker } from "./StorageNotice.js";
import { useScrollToTop } from "./scrollToTop.js";
import { setRideActive } from "./sessionGate.js";
import {
  clearSettingsSyncState,
  type SettingsSyncController,
  startConnectionSync,
} from "./settingsSync.js";
import {
  browserSpotifyLink,
  localStorageMusicSourceStore,
  localStorageTokenStore,
} from "./spotifyLink.js";
import {
  indexedDbLibraryStore,
  indexedDbRideFileStore,
  onStorageFailure,
  requestPersistentStorage,
  STORAGE_UNAVAILABLE_MESSAGE,
} from "./storage.js";
import { clearPlanSyncState, clearWorkoutSyncState } from "./syncRunner.js";
import { getSyncStatuses, subscribeSyncStatus } from "./syncStatus.js";
import { applyTextSize, readTextSize } from "./textSize.js";
import { applyTheme } from "./theme.js";
import {
  lastRideDay,
  useRideDays,
  WhatsNewDialog,
  whatsNewItems,
  whatsNewOpen,
} from "./WhatsNew.js";
import type { View } from "./WorkoutsScreen.js";
import { rideCommandsFrom, waitingRidesFrom } from "./waitingRides.js";
import { webBluetoothPort } from "./webBluetooth.js";
import { handshakeClient, webrtcLink } from "./webrtcLink.js";
import {
  chooseWelcome,
  closeOnboarding,
  initialOnboarding,
  type OnboardingStep,
} from "./welcomeFlow.js";
import { WHATS_NEW } from "./whatsNew.js";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function opensCalendarInList(state: unknown): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    "calendarList" in state &&
    state.calendarList === true
  );
}

function justFinishedId(state: unknown): string | undefined {
  return typeof state === "object" &&
    state !== null &&
    "justFinishedId" in state &&
    typeof state.justFinishedId === "string"
    ? state.justFinishedId
    : undefined;
}

async function appToken(): Promise<string | null> {
  if (!accountEnabled()) return null;
  return (await loadAuth()).token();
}

function LoadingScreen({ screen }: { screen: Screen }) {
  if (screen !== "calendar") return <p>Loading…</p>;
  return (
    <section className="calendar">
      <ScreenHeader title="Calendar" />
      <p role="status" className="calendar-loading">
        Loading your Rides…
      </p>
    </section>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const [storedLibrary, setLibrary] = useState<Library | null>(null);
  const [who, setWho] = useState<string | null>(null);
  const cachedAccountSettings = useCachedSettings();
  const saveChoice = useSaveSetting(
    who === null
      ? null
      : async () => {
          const auth = await loadAuth();
          return auth.token();
        },
  );
  const accountValues = useAccountSettings(
    who === null
      ? null
      : async () => {
          const auth = await loadAuth();
          return auth.token();
        },
  );
  const planToken = useMemo(
    () =>
      who === null
        ? null
        : async () => {
            const auth = await loadAuth();
            return auth.token();
          },
    [who],
  );
  const saveSetting = useSaveSetting(planToken);
  const [seasonAsk, setSeasonAsk] = useState<"no" | "open" | "done">("no");
  const accountPlans = useAccountPlans(planToken);
  const savePlan = useSavePlan(planToken);
  const saveAccountPlan = savePlan.mutateAsync;
  const saveAccountWorkout = useSaveWorkout(planToken).mutateAsync;
  const library = useMemo(
    () =>
      storedLibrary
        ? libraryWithAccount(storedLibrary, cachedAccountSettings)
        : null,
    [storedLibrary, cachedAccountSettings],
  );
  const copyProfile = useCopyDeviceProfile(planToken);
  const profileCopyStarted = useRef(false);
  useEffect(() => {
    if (!storedLibrary) {
      profileCopyStarted.current = false;
      return;
    }
    const store = sync.current?.store;
    if (!planToken || !store || profileCopyStarted.current) return;
    profileCopyStarted.current = true;
    copyProfile.mutate(store);
  }, [storedLibrary, planToken, copyProfile.mutate]);
  const [rideFiles, setRideFiles] = useState<RideFileStore | null>(null);
  const [screenRides, setScreenRides] = useState<RideFileStore | null>(null);
  const [interrupted, setInterrupted] = useState<InterruptedRide | null>(null);
  const deviceRides = screenRides ?? rideFiles;
  const waitingReader = useMemo(
    () => (deviceRides ? waitingRidesFrom(deviceRides) : null),
    [deviceRides],
  );
  const rideCommands = useMemo(
    () => (deviceRides ? rideCommandsFrom(deviceRides) : null),
    [deviceRides],
  );
  const [error, setError] = useState<string | null>(null);
  const [storageNotice, setStorageNotice] = useState<string | null>(null);
  const [writeError, setWriteError] = useState<string | null>(null);
  const location = useLocation();
  const navigationType = useNavigationType();
  const navigate = useNavigate();
  const screen = screenFromPath(location.pathname);
  const setScreen = (next: Screen) => navigate(screenPath(next));
  const selectScreen = (s: Screen) => {
    setOpenConnections(false);
    if (s === screen && closeInnerPage()) return;
    navigate(screenPath(s), { replace: innerPageOpen() });
  };
  const calendarListShown =
    rideFiles !== null &&
    screen === "calendar" &&
    opensCalendarInList(location.state);
  useEffect(() => {
    if (calendarListShown) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [calendarListShown, location.pathname, navigate]);
  useEffect(() => {
    if (!library || !rideFiles) return;
    if (planToken && !accountPlans) return;
    void generateDueWeeks({
      library,
      rideFiles,
      today: localDay(Date.now()),
      account: accountPlans
        ? {
            plans: accountPlans,
            save: (c) => saveAccountPlan(c),
            saveWorkout: (w) => saveAccountWorkout(w),
          }
        : undefined,
    }).then(
      (changed) => {
        if (changed) setDataVersion((v) => v + 1);
      },
      () => undefined,
    );
  }, [
    library,
    rideFiles,
    planToken,
    accountPlans,
    saveAccountPlan,
    saveAccountWorkout,
  ]);
  const copyDevice = useCopyDeviceRecords(planToken);
  const copyStarted = useRef(false);
  useEffect(() => {
    if (!storedLibrary) {
      copyStarted.current = false;
      return;
    }
    const store = sync.current?.store;
    if (!planToken || !store || copyStarted.current) return;
    copyStarted.current = true;
    copyDevice.mutate(store);
  }, [storedLibrary, planToken, copyDevice.mutate]);
  const showWorkouts = () => setScreen("workouts");
  const [openedWorkout, setOpenedWorkout] = useState<View | null>(null);
  useEffect(() => {
    if (screen !== "workouts") setOpenedWorkout(null);
  }, [screen]);
  const [dataVersion, setDataVersion] = useState(0);
  const [account, setAccount] = useState(() =>
    new URLSearchParams(window.location.search).has("account"),
  );
  const [openConnections, setOpenConnections] = useState(false);
  const [onboarding, setOnboarding] = useState<OnboardingStep | null>(null);
  const [setupOffer, setSetupOffer] = useState(false);
  const memory = useRef(localStorageMemory()).current;
  const known = (kind: DeviceKind): readonly KnownDevice[] => {
    try {
      return memory.list(kind);
    } catch {
      return [];
    }
  };
  const remote = useRef(
    createRemoteHost({
      makeLink: (secret) =>
        webrtcLink("host", handshakeClient(handshakeKey(secret))),
    }),
  ).current;
  useEffect(() => {
    remote.start();
    const leave = () => remote.stop();
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      remote.stop();
    };
  }, [remote]);
  const devices = useRef<Devices>(
    buildDevices({
      memory,
      bluetooth: webBluetoothPort(),
      timer: {
        now: () => Date.now(),
        every: (ms, fn) => {
          const id = setInterval(fn, ms);
          return () => clearInterval(id);
        },
      },
      log: btLog,
    }),
  ).current;
  useEffect(() => {
    if (!btLog) return;
    const stops = [logAdapter(btLog)];
    return () => {
      for (const stop of stops) stop();
    };
  }, []);
  useEffect(() => {
    devices.start();
    const back = () => {
      if (document.visibilityState === "visible") devices.search();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
      devices.stop();
    };
  }, [devices]);
  const [detour, setDetour] = useState<RideDetour<RideScreenProps["source"]>>({
    workout: null,
    onDevices: false,
  });
  const riding = detour.workout;
  const remoteNeeded = screen === "devices" || riding !== null;
  useEffect(() => {
    remote.needed(remoteNeeded);
  }, [remote, remoteNeeded]);
  const [spotify] = useState(() => {
    const account = new SpotifyAccount(
      browserSpotifyLink(),
      localStorageTokenStore(),
    );
    account.onConnectRefusal(reportSpotifyRefusal);
    return account;
  });
  const [musicSources] = useState(() => localStorageMusicSourceStore());
  const [appleMusic] = useState(
    () =>
      new AppleMusicAccount(
        browserAppleMusicLink(),
        localStorageAppleMusicTokenStore(),
      ),
  );
  const [appleMusicSources] = useState(() =>
    localStorageAppleMusicSourceStore(),
  );
  const setRiding = (source: RideScreenProps["source"] | null) =>
    setDetour({ workout: source, onDevices: false });
  const sync = useRef<SettingsSyncController | null>(null);
  const rideSync = useRef<ReturnType<typeof startRidesSync> | null>(null);
  const triedSaves = useRef<Set<string>>(new Set());
  const [, refresh] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    void requestPersistentStorage();
    const stopWatching = onStorageFailure(() =>
      setError(STORAGE_UNAVAILABLE_MESSAGE),
    );
    return stopWatching;
  }, []);

  const [area, setArea] = useState<string | undefined | null>(null);
  useEffect(() => {
    try {
      clearKeptCoachLog(localStorage, rememberedArea() ?? null);
    } catch {
      void 0;
    }
    if (!accountEnabled()) return setArea(undefined);
    let live = true;
    loadAuth().then(
      (a) => {
        const u = a.user();
        if (live) setArea(u ? areaFor(u.id) : undefined);
      },
      () => live && setArea(rememberedArea()),
    );
    const off = onAccountChange((id) => {
      if (id !== null) setArea(areaFor(id));
    });
    return () => {
      live = false;
      off();
    };
  }, []);

  useEffect(() => {
    if (area === null) return;
    const notice = storageNoticeChecker({
      readWaiting: () =>
        indexedDbDeviceStore<unknown>(undefined, area)
          .then((d) => d.outbox.load(RIDE_SEND_QUEUE_KEY))
          .then((queued) => queued.map((q) => q.id)),
      storage: navigator.storage,
      memory: localStorage,
      show: setStorageNotice,
    });
    const check = () => void notice.check();
    check();
    const stopQueue = subscribeUploadQueue(check);
    return () => {
      notice.stop();
      stopQueue();
    };
  }, [area]);

  useEffect(() => {
    if (area === null) return;
    let live = true;
    setLibrary(null);
    setRideFiles(null);
    setScreenRides(null);
    setInterrupted(null);
    sync.current = null;
    rideSync.current = null;
    void openAnswerDb(
      queryClient,
      area === undefined ? ANSWER_DB : answerDbName(area),
    ).catch(() => undefined);
    indexedDbLibraryStore(area)
      .then((raw) => {
        const open = () =>
          Library.open(sync.current?.store ?? raw, () => crypto.randomUUID());
        const reload = () =>
          open().then((lib) => {
            if (!live) return;
            setLibrary(lib);
            setDataVersion((v) => v + 1);
          });
        const settings = startConnectionSync({ store: raw, onApplied: reload });
        clearSettingsSyncState(localStorage);
        clearWorkoutSyncState(localStorage);
        clearPlanSyncState(localStorage);
        sync.current = {
          store: settings.store,
          trigger: (fresh) => {
            rideSync.current?.trigger(fresh);
            settings.trigger(fresh);
          },
        };
        return open();
      })
      .then((lib) => live && setLibrary(lib))
      .catch((e: unknown) => setError(message(e)));
    indexedDbRideFileStore((e) => setWriteError(message(e)), area)
      .then(async (store) => {
        if (!live) return;
        setRideFiles(store);
        const applied = () => setDataVersion((v) => v + 1);
        const device = await indexedDbDeviceStore<RideUpload>(undefined, area);
        if (!live) return;
        rideSync.current = startRidesSync({
          store,
          device,
          onApplied: applied,
          answers: queryClient,
          account: () => area ?? browserOwner(),
        });
        setScreenRides(rideSync.current.rides);
        rideSync.current.subscribe(applied);
        const found = await findInterruptedRide(store);
        if (live) setInterrupted(found);
      })
      .catch((e: unknown) => setError(message(e)));
    return () => {
      live = false;
    };
  }, [queryClient, area]);

  const libraryLoaded = library !== null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: only on first load
  useEffect(() => {
    if (!library) return;
    const first = initialOnboarding(library);
    if (first === null) return;
    if (!accountEnabled()) return setOnboarding(first);
    let live = true;
    loadAuth()
      .then((auth) => auth.user() !== null)
      .catch(() => (hasRememberedSession() ? null : false))
      .then((signedIn) => {
        if (!live || signedIn === null) return;
        if (signedIn) setSetupOffer(true);
        else setOnboarding(first);
      });
    return () => {
      live = false;
    };
  }, [libraryLoaded]);

  const settingsSyncedAt = useSyncExternalStore(
    subscribeSyncStatus,
    () => getSyncStatuses().settings.lastSyncedAt,
    () => null,
  );
  useEffect(() => {
    if (!setupOffer || settingsSyncedAt === null || !sync.current) return;
    let live = true;
    const accountHolds = async (): Promise<boolean> => {
      try {
        const auth = await loadAuth();
        return await accountHoldsSettings(
          queryClient,
          () => auth.token(),
          fetch,
        );
      } catch {
        return false;
      }
    };
    const { store } = sync.current;
    Promise.all([
      Library.open(store, () => crypto.randomUUID()),
      accountHolds(),
    ]).then(([lib, held]) => {
      if (!live) return;
      setSetupOffer(false);
      if (lib.needsSetup && !held) setOnboarding("setup");
    });
    return () => {
      live = false;
    };
  }, [setupOffer, settingsSyncedAt, queryClient]);

  const seasonAskBusy =
    !library || riding !== null || onboarding !== null || setupOffer;
  const sessionStart = useRef(Date.now()).current;
  const accountAnsweredNow =
    (queryClient.getQueryState(SETTINGS_KEY)?.dataUpdatedAt ?? 0) >=
    sessionStart;
  const seasonAskDue = seasonPlanAskOpen({
    account: accountAnsweredNow ? accountValues : undefined,
    signedIn: who !== null && who !== OFFLINE_LABEL,
    busy: seasonAskBusy,
    answered: seasonAsk !== "no",
  });
  useEffect(() => {
    if (seasonAskDue) setSeasonAsk("open");
  }, [seasonAskDue]);

  const fitnessDays = useRideDays(planToken);
  const [whatsNewDone, setWhatsNewDone] = useState(false);
  const seenValue = accountValues?.whatsNewSeen;
  const whatsNewShown = whatsNewItems({
    items: WHATS_NEW,
    seen: typeof seenValue === "string" ? seenValue : undefined,
    lastRideDay: lastRideDay(fitnessDays),
  });
  const whatsNewVisible = whatsNewOpen({
    account: accountAnsweredNow ? accountValues : undefined,
    signedIn: who !== null && who !== OFFLINE_LABEL,
    busy: seasonAskBusy || seasonAsk === "open",
    answered: whatsNewDone || fitnessDays === undefined,
    items: whatsNewShown,
  });

  const startSignIn = async (lib: Library) => {
    await chooseWelcome(lib, "sign-in");
    setOnboarding("signin");
    refresh();
  };

  const signedInFromWelcome = () => {
    setOnboarding(null);
    setSetupOffer(true);
    setScreen("settings");
    sync.current?.trigger(true);
  };

  useEffect(() => {
    applyTextSize(readTextSize());
  }, []);

  const theme = library?.theme;
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);

  const startSetup = async (lib: Library) => {
    await chooseWelcome(lib, "set-up");
    setOnboarding("setup");
    refresh();
  };

  const closePopup = async (lib: Library) => {
    setOnboarding(null);
    await closeOnboarding(lib);
    refresh();
  };

  const resume = () => {
    if (!rideFiles || !interrupted) return;
    const sim = createSimulation(interrupted.state.lastTs + 1000);
    const result = Ride.recover({
      file: rideFiles.file(interrupted.id, interrupted.lines),
      clock: sim.clock,
    });
    if (!result.ok) return setError(result.message);
    setInterrupted(null);
    setRiding({ kind: "recovered", ride: result.ride, sim });
  };

  const discard = async () => {
    if (!rideFiles || !interrupted) return;
    if (
      !(await askConfirm(
        "Discard the interrupted Ride? Its Ride File will be deleted and cannot be recovered.",
      ))
    )
      return;
    rideFiles.file(interrupted.id).clear();
    setInterrupted(null);
  };

  const leaveAccount = () => {
    setAccount(false);
    sync.current?.trigger(true);
  };

  const close = () => {
    setRiding(null);
    rideSync.current?.trigger();
    if (rideFiles) void findInterruptedRide(rideFiles).then(setInterrupted);
  };

  useEffect(() => {
    if (screen !== "settings") setAccount(false);
  }, [screen]);

  useEffect(() => {
    setRidingForRecovery(riding !== null);
  }, [riding]);

  useScrollToTop(`${screen}:${riding ? "ride" : ""}`);

  const [navPreference, setNavPreference] = useState(storedSidebarCollapsed);
  const [navOpenedForRide, setNavOpenedForRide] = useState(false);
  const navCollapsed = sidebarCollapsed({
    riding: riding !== null,
    preference: navPreference,
    openedForRide: navOpenedForRide,
  });
  useEffect(() => {
    setRideActive(riding !== null);
    return () => setRideActive(false);
  }, [riding]);
  useEffect(() => {
    if (riding === null) setNavOpenedForRide(false);
  }, [riding]);
  const toggleNav = () => {
    if (riding !== null) {
      setNavOpenedForRide(navCollapsed);
      return;
    }
    saveSidebarCollapsed(!navPreference);
    setNavPreference(!navPreference);
  };
  let sidebarCurrent: Screen | null = screen;
  if (riding) sidebarCurrent = null;

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-read after any refresh or screen change
  useEffect(() => {
    if (!accountEnabled()) return setWho(null);
    let live = true;
    loadAuth()
      .then((auth) => {
        const user = auth.user();
        if (live) setWho(user ? (user.name ?? user.email ?? "you") : null);
      })
      .catch(
        () => live && setWho(hasRememberedSession() ? OFFLINE_LABEL : null),
      );
    return () => {
      live = false;
    };
  }, [screen, account, dataVersion, onboarding]);
  const accountState = {
    who,
    open: () => {
      setOpenConnections(false);
      setAccount(false);
      setScreen("settings");
    },
  };
  const viewRefreshKey = `${interrupted?.id ?? ""}:${dataVersion}`;
  return (
    <PlanTokenProvider token={appToken}>
      <SettingsSaverProvider token={appToken}>
        <AccountContext.Provider value={accountState}>
          <main
            id="main"
            data-nav={navigationType === "POP" ? "back" : undefined}
            tabIndex={-1}
            className={`app-main app-main--sidebar${navCollapsed ? " app-main--sidebar-collapsed" : ""}`}
          >
            <ConfirmHost />
            {error ? <p role="alert">{error}</p> : null}
            {screen === "settings" && !account ? null : <SettingsSaveFailure />}
            {storageNotice && riding === null ? (
              <StorageNotice
                text={storageNotice}
                onDismiss={() => setStorageNotice(null)}
              />
            ) : null}
            {writeError ? (
              <p role="alert">
                The Ride File could not be saved to browser storage:{" "}
                {writeError}
              </p>
            ) : null}
            {library && riding && detour.onDevices ? (
              <DevicesScreen
                devices={devices}
                remote={remote}
                known={known}
                onBack={() => setDetour(backFromDevices)}
              />
            ) : library && rideFiles && riding ? (
              <RideScreen
                source={riding}
                {...rideSettings(library, cachedAccountSettings)}
                account={cachedAccountSettings}
                onChoice={(c) => saveChoice.mutate(c)}
                rideFiles={screenRides ?? rideFiles}
                devices={devices}
                onOpenDevices={() => setDetour(openDevices)}
                known={known}
                remote={remote}
                spotify={spotify}
                musicSources={musicSources}
                appleMusic={appleMusic}
                appleMusicSources={appleMusicSources}
                onOpenSettings={() => {
                  setRiding(null);
                  setScreen("settings");
                }}
                onSave={(rideId, mode = "send") => {
                  const sync = rideSync.current;
                  if (!sync) return Promise.resolve("not-saved");
                  const tried = triedSaves.current;
                  const again = tried.has(rideId);
                  tried.add(rideId);
                  return saveFinishedRide(
                    {
                      sent: (id) => (again ? sync.resend(id) : sync.sent(id)),
                      loadList: async () => {
                        const t = await appToken();
                        if (!t) throw new Error("Sign in required.");
                        await queryClient.cancelQueries({
                          queryKey: ["calendar"],
                        });
                        const [from, to] = calendarListRange();
                        await queryClient.fetchQuery({
                          queryKey: ["calendar", from, to],
                          staleTime: 0,
                          queryFn: () => fetchCalendarRange(fetch, t, from, to),
                        });
                      },
                      giveUp: new Promise((resolve) =>
                        setTimeout(resolve, GIVE_UP_MS),
                      ),
                    },
                    rideId,
                    mode,
                  );
                }}
                onFinished={(rideId) => {
                  setRiding(null);
                  navigate(screenPath("calendar"), {
                    state: { justFinishedId: rideId },
                  });
                }}
                onOpenCalendar={() => {
                  setRiding(null);
                  navigate(screenPath("calendar"), {
                    state: { calendarList: true },
                  });
                }}
                onClose={close}
              />
            ) : library && screen === "settings" && account ? (
              <AccountScreen onSignedIn={leaveAccount} onBack={leaveAccount} />
            ) : library && screen === "settings" ? (
              <AccountSettings
                connectionsOpen={openConnections}
                spotify={spotify}
                musicSources={musicSources}
                appleMusic={appleMusic}
                appleMusicSources={appleMusicSources}
                onOpenAccount={() => setAccount(true)}
                library={library}
                commands={rideCommands}
                onChange={refresh}
                onBack={() => setScreen(START_SCREEN)}
                onRunSetup={() => setOnboarding("setup")}
                onDataChanged={() => {
                  setDataVersion((n) => n + 1);
                  setInterrupted(null);
                  refresh();
                }}
              />
            ) : library ? (
              <div className="screen" key={screen}>
                {screen === "devices" && (
                  <DevicesScreen
                    devices={devices}
                    remote={remote}
                    known={known}
                  />
                )}
                {showsResumeBanner(screen) && interrupted ? (
                  <ResumeBanner
                    interrupted={interrupted}
                    onResume={resume}
                    onDiscard={() => void discard()}
                  />
                ) : null}
                {screen === "workouts" && (
                  <AccountWorkouts
                    library={library}
                    waiting={waitingReader ?? undefined}
                    {...(openedWorkout ? { initialView: openedWorkout } : {})}
                    ftp={riderSettings(library, cachedAccountSettings).ftp}
                    onChange={refresh}
                    onOpenSettings={() => setScreen("settings")}
                    onRide={(workout) =>
                      setRiding({
                        kind: "new",
                        name: workout.name,
                        text: workout.text,
                      })
                    }
                  />
                )}
                {rideFiles && waitingReader && rideCommands ? (
                  <>
                    {screen === "calendar" && (
                      <AccountCalendar
                        waiting={waitingReader}
                        commands={rideCommands}
                        library={library}
                        refreshKey={viewRefreshKey}
                        startingForm={
                          riderSettings(library, cachedAccountSettings)
                            .startingForm
                        }
                        startInList={opensCalendarInList(location.state)}
                        justFinishedId={justFinishedId(location.state)}
                        onOpenSettings={() => setScreen("settings")}
                        onOpenConnections={() => {
                          setOpenConnections(true);
                          setScreen("settings");
                        }}
                        onStartRide={showWorkouts}
                        onRidePlan={(plan) =>
                          setRiding({
                            kind: "new",
                            name: plan.name,
                            text: plan.text,
                            ...(plan.rebuilt ? { rebuilt: true } : {}),
                            ...(plan.smoothed
                              ? { smoothed: plan.smoothed }
                              : {}),
                          })
                        }
                      />
                    )}
                    {screen === "fitness" && (
                      <AccountFitness
                        library={library}
                        onOpenWorkout={(source, id) => {
                          setOpenedWorkout({ kind: "detail", source, id });
                          setScreen("workouts");
                        }}
                        waiting={waitingReader}
                        refreshKey={viewRefreshKey}
                        startingForm={
                          riderSettings(library, cachedAccountSettings)
                            .startingForm
                        }
                        onStartRide={showWorkouts}
                      />
                    )}
                  </>
                ) : null}
              </div>
            ) : error ? null : (
              <LoadingScreen screen={screen} />
            )}
            {library && !riding && onboarding ? (
              <OnboardingDialog
                library={library}
                step={onboarding}
                onSetUp={() => void startSetup(library)}
                onSignIn={() => void startSignIn(library)}
                onBackToWelcome={() => setOnboarding("welcome")}
                onSignedIn={signedInFromWelcome}
                onClose={() => void closePopup(library)}
                onDone={() => {
                  setOnboarding(null);
                  refresh();
                }}
              />
            ) : null}
            {library && seasonAsk === "open" && riding === null ? (
              <SeasonPlanAskHost
                planToken={planToken}
                onSave={async (plan) => {
                  await saveSetting.mutateAsync({
                    key: "seasonPlan",
                    value: plan,
                  });
                }}
                onAsked={() => {
                  setSeasonAsk("done");
                  saveSetting
                    .mutateAsync({ key: "seasonPlanAsked", value: true })
                    .catch(() => undefined);
                }}
                onDone={() => setSeasonAsk("done")}
              />
            ) : null}
            {library && whatsNewVisible && riding === null ? (
              <WhatsNewDialog
                items={whatsNewShown}
                today={localDay(Date.now())}
                onGotIt={() => {
                  setWhatsNewDone(true);
                  const newest = WHATS_NEW[0];
                  if (newest)
                    saveSetting
                      .mutateAsync({ key: "whatsNewSeen", value: newest.id })
                      .catch(() => undefined);
                }}
              />
            ) : null}
            <Sidebar
              current={sidebarCurrent}
              disabled={sidebarDisabled({ riding: riding !== null })}
              collapsed={navCollapsed}
              onToggle={toggleNav}
              onSelect={selectScreen}
            />
            {showsMenu({ riding: riding !== null }) ? (
              <BottomMenu current={screen} onSelect={selectScreen} />
            ) : null}
          </main>
        </AccountContext.Provider>
      </SettingsSaverProvider>
    </PlanTokenProvider>
  );
}
