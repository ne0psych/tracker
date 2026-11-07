import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { db } from "./db/db.js";
import Home from "./routes/Home.js";
import Onboarding from "./routes/Onboarding.js";
import Today from "./routes/Today.js";
import LockScreen, { isUnlocked, markLocked } from "./routes/Lock.js";
import { AppShell } from "./components/shell/app-shell.js";
import { useIdentity } from "./state/identity.js";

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
const Bounty = lazy(() => import("./routes/Bounty.js"));
const BountyDetail = lazy(() => import("./routes/BountyDetail.js"));
const BountyConnections = lazy(() => import("./routes/BountyConnections.js"));

const R = (el: React.ReactNode) => <Suspense fallback={<div className="p-6" />}>{el}</Suspense>;

/** Bounty module is owner-only — members land on the dashboard. */
function OwnerOnly({ children }: { children: React.ReactNode }): JSX.Element {
  const role = useIdentity((s) => s.role);
  if (role === "member") return <Navigate to="/" replace />;
  return <>{children}</>;
}

export default function App() {
  const [onboardingDone, setOnboardingDone] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    (async () => {
      const [appLockRow, onboardingRow] = await Promise.all([
        db.meta.get("appLock"),
        db.meta.get("onboardingDone"),
      ]);
      setOnboardingDone(onboardingRow !== undefined);
      if (appLockRow?.value === "1" && !isUnlocked()) setLocked(true);
    })();

    const onVis = () => {
      if (document.visibilityState !== "hidden") return;
      markLocked();
      void db.meta.get("appLock").then((row) => {
        if (row?.value === "1") setLocked(true);
      });
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  if (onboardingDone === null) return null;
  if (locked && onboardingDone) return <LockScreen onUnlock={() => setLocked(false)} />;

  return (
    <AppShell>
      <Routes>
        <Route
          path="/onboarding"
          element={onboardingDone ? <Navigate to="/" replace /> : <Onboarding onDone={() => setOnboardingDone(true)} />}
        />
        <Route path="/" element={onboardingDone ? <Home /> : <Navigate to="/onboarding" replace />} />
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
        <Route path="/bounty" element={R(<OwnerOnly><Bounty /></OwnerOnly>)} />
        <Route path="/bounty/connections" element={R(<OwnerOnly><BountyConnections /></OwnerOnly>)} />
        <Route path="/bounty/:reportId" element={R(<OwnerOnly><BountyDetail /></OwnerOnly>)} />
        {/* old hub folded into the sidebar / mobile menu */}
        <Route path="/more" element={<Navigate to="/" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}
