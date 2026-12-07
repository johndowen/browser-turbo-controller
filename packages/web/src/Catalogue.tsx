import { type LapTableRow, parseWorkout, planWorkout } from "@turbo/core";
import { type ReactNode, useState } from "react";
import { ControlBar, type ControlBarProps } from "./ControlBar.js";
import {
  Button,
  Card,
  Chip,
  Section as CollapsibleSection,
  Dialog,
  EmptyState,
  FilterBar,
  Notice,
  PageHeader,
  StatPill,
  StatusPill,
} from "./components.js";
import { Icon } from "./icons.js";
import { LapsCard } from "./LapTable.js";
import { PowerProfile } from "./PowerProfile.js";
import {
  CurrentLapCard,
  PowerDial,
  ReadoutTile,
  RideSaved,
  SummaryStrip,
} from "./RideReadouts.js";
import { AppMark, SidebarItem } from "./Sidebar.js";

const BAR: ControlBarProps = {
  dock: "bottom",
  onDock: () => undefined,
  paused: false,
  over: false,
  intensity: 100,
  lowerDisabled: false,
  raiseDisabled: false,
  onToggle: () => undefined,
  onLower: () => undefined,
  onRaise: () => undefined,
  onSkip: () => undefined,
  onLap: () => undefined,
  onFinish: () => undefined,
  onDiscard: () => undefined,
};

const LAP_ROWS: LapTableRow[] = [
  {
    stepIndex: 0,
    label: "Warmup",
    repetition: null,
    recovery: false,
    startSeconds: 0,
    durationSeconds: 600,
    elapsedSeconds: 540,
    targetFromWatts: 150,
    targetToWatts: 150,
    targetFromPercent: 60,
    targetToPercent: 60,
    status: "completed",
    skipped: false,
    averagePower: 148,
    averageHeartRate: 121,
    heartRateTarget: null,
    secondsOnTarget: null,
  },
  {
    stepIndex: 1,
    label: "Tempo",
    repetition: null,
    recovery: false,
    startSeconds: 600,
    durationSeconds: 600,
    elapsedSeconds: 240,
    targetFromWatts: 225,
    targetToWatts: 225,
    targetFromPercent: 90,
    targetToPercent: 90,
    status: "current",
    skipped: false,
    averagePower: null,
    averageHeartRate: null,
    heartRateTarget: null,
    secondsOnTarget: null,
  },
  {
    stepIndex: 2,
    label: "Cool down",
    repetition: null,
    recovery: false,
    startSeconds: 1200,
    durationSeconds: 600,
    elapsedSeconds: null,
    targetFromWatts: 175,
    targetToWatts: 125,
    targetFromPercent: 70,
    targetToPercent: 50,
    status: "upcoming",
    skipped: false,
    averagePower: null,
    averageHeartRate: null,
    heartRateTarget: null,
    secondsOnTarget: null,
  },
];
const ZONE_FOUR = { id: "Z4", name: "Tempo", colour: "#f0a020" };

const SAMPLE = parseWorkout("Main\n-10m 60%\n-10m 90%\n-10m 70%");
const CATALOGUE_PLAN = planWorkout(
  SAMPLE.ok ? SAMPLE.workout : { steps: [] },
  250,
);
const CATALOGUE_PERCENT = CATALOGUE_PLAN.percent ?? [];

function Section({ name, children }: { name: string; children: ReactNode }) {
  return (
    <Card as="section" aria-label={name}>
      <h3>{name}</h3>
      <div className="catalogue__row">{children}</div>
    </Card>
  );
}

export function Catalogue() {
  const [range, setRange] = useState<string>("6w");
  const [open, setOpen] = useState(false);
  return (
    <main id="main" tabIndex={-1} className="catalogue">
      <PageHeader
        title="Component catalogue"
        tagline="Every component in every state."
        trailing={<Chip>Header trailing</Chip>}
      />
      <Section name="Button">
        <Button variant="primary">Primary</Button>
        <Button>Secondary</Button>
        <Button variant="danger">Danger</Button>
        <Button compact>Compact</Button>
        <Button compact variant="danger">
          Compact danger
        </Button>
        <Button disabled>Disabled</Button>
        <Button block aria-current="true">
          Block row (current)
        </Button>
      </Section>
      <Section name="Chip">
        <Chip>Label</Chip>
        <Chip selected={false} onClick={() => undefined}>
          Filter off
        </Chip>
        <Chip onClick={() => undefined}>Action chip</Chip>
        <Chip selected onClick={() => undefined}>
          Filter on
        </Chip>
        <Chip disabled selected={false} onClick={() => undefined}>
          Filter disabled
        </Chip>
      </Section>
      <Section name="Filter bar">
        <FilterBar
          label="Range"
          value={range}
          onChange={setRange}
          options={[
            { value: "2w", label: "2 weeks" },
            { value: "6w", label: "6 weeks" },
            { value: "1y", label: "1 year" },
          ]}
        />
      </Section>
      <Section name="Labelled filter bar">
        <FilterBar
          label="Type"
          heading="TYPE"
          value="a"
          onChange={() => undefined}
          options={[
            { value: "a", label: "Selected" },
            { value: "b", label: "Not selected" },
            { value: "c", label: "Disabled", disabled: true },
          ]}
        />
      </Section>
      <Section name="Power profile">
        <PowerProfile
          plan={CATALOGUE_PLAN}
          percent={CATALOGUE_PERCENT}
          ftp={250}
          colour="var(--color-accent)"
        />
      </Section>
      <Section name="Power dial">
        <PowerDial power={212} target={225} finished={false} zone={ZONE_FOUR} />
        <PowerDial power={null} target={null} finished={false} zone={null} />
        <PowerDial power={900} target={350} finished={false} zone={ZONE_FOUR} />
        <PowerDial power={180} target={null} finished zone={ZONE_FOUR} />
      </Section>
      <Section name="Readout tile">
        <ReadoutTile label="Heart rate" value="142" unit="bpm" />
        <ReadoutTile label="Cadence" value="–" unit="rpm" />
      </Section>
      <Section name="Summary strip">
        <SummaryStrip
          averagePower="187"
          workKj={112}
          load="24"
          plannedLoad="of 60 planned"
        />
        <SummaryStrip averagePower="–" workKj={null} load="–" plannedLoad="" />
      </Section>
      <Section name="Current Lap card">
        <CurrentLapCard
          position="2 of 3"
          name="Tempo"
          target="225 W · 90% FTP"
          timeLeft="7:12"
          elapsed="12:48"
          toGo="17:12"
        >
          <PowerProfile
            plan={CATALOGUE_PLAN}
            percent={CATALOGUE_PERCENT}
            ftp={250}
            colour="var(--color-accent)"
          />
        </CurrentLapCard>
        <CurrentLapCard
          position="3 of 3"
          name="Cool-down"
          target={null}
          timeLeft={null}
          elapsed="30:00"
          toGo="0:00"
        />
      </Section>
      <Section name="Laps card">
        <LapsCard
          rows={LAP_ROWS}
          open
          onToggle={() => undefined}
          timeLeft="7:12"
        />
        <LapsCard
          rows={LAP_ROWS}
          open={false}
          onToggle={() => undefined}
          timeLeft="7:12"
        />
      </Section>
      <Section name="App mark">
        <AppMark />
      </Section>
      <Section name="Sidebar nav item">
        <div className="sidebar-catalogue">
          <SidebarItem
            icon="workouts"
            label="Default"
            onClick={() => undefined}
          />
          <SidebarItem
            icon="calendar"
            label="Current screen"
            current
            onClick={() => undefined}
          />
        </div>
        <p>Focus the item with Tab to see its focus ring.</p>
      </Section>
      <Section name="Card">
        <Card>A card groups one thing.</Card>
        <Card onSelect={() => undefined}>A card that opens what it shows.</Card>
        <Card onSelect={() => undefined} selected>
          A selected card.
        </Card>
        <Card status="success">A card with a success status.</Card>
        <Card status="danger">A card with a danger status.</Card>
        <Card status="muted">A card with a muted status.</Card>
        <Card compact>A compact card, tighter padding.</Card>
      </Section>
      <Section name="Collapsible section">
        <CollapsibleSection title="Open section" defaultOpen>
          Content shown when open.
        </CollapsibleSection>
        <CollapsibleSection title="Closed section">
          Content shown when opened with Enter or Space.
        </CollapsibleSection>
      </Section>
      <Section name="Stat pill">
        <div className="stat-pill-row">
          <StatPill label="Duration" value="45:00" />
          <StatPill label="Load" value="52" />
        </div>
      </Section>
      <Section name="Status pill">
        <div className="stat-pill-row">
          <StatusPill>Not set up</StatusPill>
          <StatusPill tone="busy">Looking for it</StatusPill>
          <StatusPill tone="ok">Connected: HRM-Pro</StatusPill>
        </div>
      </Section>
      <Section name="Empty state">
        <EmptyState
          icon={<Icon name="calendar" />}
          title="Nothing here yet"
          actions={<Button variant="primary">Next action</Button>}
        >
          One short sentence about this screen.
        </EmptyState>
      </Section>
      <Section name="Ride control bar">
        <div className="control-bar-catalogue">
          <ControlBar {...BAR} />
          <ControlBar {...BAR} dock="top" paused />
          <ControlBar
            {...BAR}
            intensity={125}
            raiseDisabled
            extra={<Button>Pair Turbo</Button>}
          />
          <ControlBar {...BAR} over intensity={75} lowerDisabled />
        </div>
      </Section>
      <Section name="Ride saved">
        <RideSaved
          duration="0:09"
          distance="0.02"
          load="1"
          onOpenCalendar={() => {}}
          onBack={() => {}}
        />
        <RideSaved duration="0:09" distance="0.02" load="1" onBack={() => {}} />
      </Section>
      <Section name="Notice">
        <Notice>Information: calm style, then it goes away.</Notice>
        <Notice tone="problem" action={<Button>Open Devices</Button>}>
          Stronger style with a warning icon; stays until resolved.
        </Notice>
      </Section>
      <Section name="Dialog">
        <Button onClick={() => setOpen(true)}>Open dialog</Button>
        {open ? (
          <Dialog label="Example" onBackdropClick={() => setOpen(false)}>
            <p className="dialog__message">A dialog over the page.</p>
            <div className="dialog__actions">
              <Button onClick={() => setOpen(false)}>Close</Button>
            </div>
          </Dialog>
        ) : null}
      </Section>
    </main>
  );
}
