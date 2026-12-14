import { Component, lazy, Suspense, useEffect, useState, type ErrorInfo } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { db } from "./db/db.js";
import Home from "./routes/Home.js";
import Onboarding from "./routes/Onboarding.js";
import Today from "./routes/Today.js";
import LockScreen, { isUnlocked, markLocked } from "./routes/Lock.js";
import { AppShell } from "./components/shell/app-shell.js";
import { useIdentity } from "./state/identity.js";
import { isEnrolled, subscribeSync, syncNow } from "./data/sync.js";

const CONTENT_TABLES = [
  "plans", "planBlocks", "planBlockLogs", "planLabs", "planMilestones", "planTopics", "planPhases", "planTracks", "planRuns",
  "goals", "keyResults", "habits", "habitLogs", "tasks", "journalEntries", "notes", "trackers",
  "trackerEntries", "pages", "pageWidgets", "parkedIdeas", "reminders", "focusSessions", "streakDays",
  "reviews", "practiceProfiles", "practiceLogs", "readingList", "bountyReports",
] as const;

async function workspaceIsInitialized(): Promise<boolean> {
  const [legacyMarker, sharedMarker] = await Promise.all([
    db.meta.get("onboardingDone"),
    db.settings.get("onboardingDone"),
  ]);
  if (legacyMarker || sharedMarker) {
    if (!sharedMarker) await db.settings.put({ key: "onboardingDone", value: legacyMarker!.value });
    return true;
  }

  // Existing installs may predate the shared onboarding marker. Any real workspace
  // content means setup is already complete; migrate that fact to the syncable table.
  for (const name of CONTENT_TABLES) {
    if (await db.table(name).limit(1).count()) {
      const value = new Date().toISOString();
      await Promise.all([
        db.settings.put({ key: "onboardingDone", value }),
        db.meta.put({ key: "onboardingDone", value }),
      ]);
      return true;
    }
  }
  return false;
}

// Route-level code splitting — Home/Onboarding/Today eager, rest on demand.
const Plans = lazy(() => import("./routes/Plans.js"));
const PlanDetail = lazy(() => import("./routes/PlanDetail.js"));
const Habits = lazy(() => import("./routes/Habits.js"));
const HabitDetail = lazy(() => import("./routes/HabitDetail.js"));
const Journal = lazy(() => import("./routes/Journal.js"));
const Notes = lazy(() => import("./routes/Notes.js"));
const Later = lazy(() => import("./routes/Later.js"));
const Pages = lazy(() => import("./routes/Pages.js"));
const PageDetail = lazy(() => import("./routes/Pages.js").then((m) => ({ default: m.PageDetail })));
const Trackers = lazy(() => import("./routes/Trackers.js"));
const TrackerDetail = lazy(() => import("./routes/Trackers.js").then((m) => ({ default: m.TrackerDetail })));
const Goals = lazy(() => import("./routes/Goals.js"));
const Practice = lazy(() => import("./routes/Practice.js"));
const Review = lazy(() => import("./routes/Review.js"));
const Insights = lazy(() => import("./routes/Insights.js"));
const Streak = lazy(() => import("./routes/Streak.js"));
const Focus = lazy(() => import("./routes/Focus.js"));
const Reminders = lazy(() => import("./routes/Reminders.js"));
const Search = lazy(() => import("./routes/Search.js"));
const Backup = lazy(() => import("./routes/Backup.js"));
const Import = lazy(() => import("./routes/Import.js"));
const Prompts = lazy(() => import("./routes/Prompts.js"));
const Settings = lazy(() => import("./routes/Settings.js"));
const About = lazy(() => import("./routes/About.js"));
const Library = lazy(() => import("./routes/Library.js"));
const Reading = lazy(() => import("./routes/Reading.js"));
const Bounty = lazy(() => import("./routes/Bounty.js"));
const BountyDetail = lazy(() => import("./routes/BountyDetail.js"));

class RouteErrorBoundary extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Keep implementation details out of the interface; the reload action lets
    // a user recover from a broken lazy chunk after a deployment.
  }

  render(): React.ReactNode {
    if (this.state.failed) {
      return (
        <section className="mx-auto my-8 max-w-xl rounded-2xl border border-border bg-card p-6" role="alert">
          <h2 className="font-semibold">This page could not be opened</h2>
          <p className="mt-1 text-sm text-muted-foreground">Reload Ne0 to retry. Your saved workspace data is unchanged.</p>
          <button className="mt-4 min-h-11 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground" onClick={() => window.location.reload()}>
            Reload page
          </button>
        </section>
      );
    }
    return this.props.children;
  }
}

const R = (el: React.ReactNode) => (
  <RouteErrorBoundary>
    <Suspense
      fallback={
        <div className="mx-auto flex min-h-64 max-w-5xl items-center justify-center p-6" role="status" aria-live="polite">
          <span className="size-5 animate-spin rounded-full border-2 border-primary/25 border-t-primary" aria-hidden="true" />
          <span className="sr-only">Loading page…</span>
        </div>
      }
    >
      {el}
    </Suspense>
  </RouteErrorBoundary>
);

/** Bounty module is owner-only — members land on the dashboard. */
function OwnerOnly({ children }: { children: React.ReactNode }): JSX.Element {
  const role = useIdentity((s) => s.role);
  const loaded = useIdentity((s) => s.loaded);
  if (!loaded) return <div className="grid min-h-64 place-items-center text-sm text-muted-foreground" role="status">Checking access…</div>;
  if (role === "member") return <Navigate to="/" replace />;
  if (role !== "owner") return <Navigate to="/__gate" replace />;
  return <>{children}</>;
}

export default function App() {
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(false);
  const [startupError, setStartupError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let bootstrapped = false;
    const refreshWorkspaceState = async () => {
      try {
        const done = await workspaceIsInitialized();
        if (active) {
          setOnboardingDone(done);
          setStartupError(null);
        }
      } catch (error) {
        if (active) setStartupError(error instanceof Error ? error.message : "Could not open your workspace.");
      }
    };
    const unsubscribeSync = subscribeSync((state) => {
      if (bootstrapped && state.status === "idle") void refreshWorkspaceState();
    });
    void (async () => {
      try {
        const [appLockRow, doneLocally] = await Promise.all([
          db.meta.get("appLock"),
          workspaceIsInitialized(),
        ]);
        if (!active) return;
        if (appLockRow?.value === "1" && !isUnlocked()) setLocked(true);

        // Don't route a returning device into setup until its first cloud pull has had
        // a chance to restore the shared completion marker and workspace content.
        if (!doneLocally && isEnrolled()) {
          await Promise.race([
            syncNow().then(() => undefined, () => undefined),
            new Promise<void>((resolve) => window.setTimeout(resolve, 12_000)),
          ]);
        }
        if (active) {
          await refreshWorkspaceState();
          bootstrapped = true;
        }
      } catch (error) {
        if (active) {
          setStartupError(error instanceof Error ? error.message : "Could not open your workspace.");
          bootstrapped = true;
        }
      }
    })();

    const onVis = () => {
      if (document.visibilityState !== "hidden") return;
      markLocked();
      void db.meta.get("appLock").then((row) => {
        if (row?.value === "1") setLocked(true);
      });
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      active = false;
      unsubscribeSync();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  if (startupError) return (
    <main className="grid min-h-dvh place-items-center bg-background p-6">
      <section className="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center">
        <h1 className="text-lg font-semibold">Your workspace could not be opened</h1>
        <p className="mt-2 text-sm text-muted-foreground">{startupError}</p>
        <button className="mt-5 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground" onClick={() => window.location.reload()}>Try again</button>
      </section>
    </main>
  );
  if (onboardingDone === null) return <div className="grid min-h-dvh place-items-center bg-background text-sm text-muted-foreground">Opening your workspace…</div>;
  if (locked) return <LockScreen onUnlock={() => setLocked(false)} />;

  const explicitlyStartingNewWorkspace = new URLSearchParams(window.location.search).get("new") === "1";

  return (
    <AppShell workspaceNeedsRestore={!onboardingDone}>
      <Routes>
        <Route
          path="/onboarding"
          element={onboardingDone || !explicitlyStartingNewWorkspace
            ? <Navigate to="/" replace />
            : <Onboarding onDone={() => setOnboardingDone(true)} />}
        />
        {/* A blank local database can mean this device has not restored sync yet.
            Never send a returning user into destructive-looking first-run setup. */}
        <Route path="/" element={<Home />} />
        <Route path="/today" element={<Today />} />

        <Route path="/plans" element={R(<Plans />)} />
        <Route path="/plans/:planId" element={R(<PlanDetail />)} />
        <Route path="/plans/:planId/edit" element={R(<Plans />)} />
        <Route path="/habits" element={R(<Habits />)} />
        <Route path="/habits/:habitId" element={R(<HabitDetail />)} />
        <Route path="/journal" element={R(<Journal />)} />
        <Route path="/notes" element={R(<Notes />)} />
        <Route path="/later" element={R(<Later />)} />
        <Route path="/pages" element={R(<Pages />)} />
        <Route path="/pages/:pageId" element={R(<PageDetail />)} />
        <Route path="/trackers" element={R(<Trackers />)} />
        <Route path="/trackers/:trackerId" element={R(<TrackerDetail />)} />
        <Route path="/goals" element={R(<Goals />)} />
        <Route path="/practice" element={R(<Practice />)} />
        <Route path="/streak" element={R(<Streak />)} />
        <Route path="/insights" element={R(<Insights />)} />
        <Route path="/review" element={R(<Review />)} />
        <Route path="/focus" element={R(<Focus />)} />
        <Route path="/reminders" element={R(<Reminders />)} />
        <Route path="/search" element={R(<Search />)} />
        <Route path="/backup" element={R(<Backup />)} />
        <Route path="/import" element={R(<Import />)} />
        <Route path="/prompts" element={R(<Prompts />)} />
        <Route path="/settings" element={R(<Settings />)} />
        <Route path="/about" element={R(<About />)} />
        <Route path="/library" element={R(<Library />)} />
        <Route path="/reading" element={R(<Reading />)} />
        <Route path="/bounty" element={R(<OwnerOnly><Bounty /></OwnerOnly>)} />
        <Route path="/bounty/:reportId" element={R(<OwnerOnly><BountyDetail /></OwnerOnly>)} />
        {/* old hub folded into the sidebar / mobile menu */}
        <Route path="/more" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}
