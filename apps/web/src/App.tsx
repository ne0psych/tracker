import { lazy, Suspense, useEffect, useState } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { useRegisterSW } from "virtual:pwa-register/react";
import { db } from "./db/db.js";
import Home from "./routes/Home.js";
import Onboarding from "./routes/Onboarding.js";
import Today from "./routes/Today.js";
import LockScreen, { isUnlocked, markLocked } from "./routes/Lock.js";
import ResponsiveNav from "./components/ResponsiveNav.js";

// Route-level code splitting (§15 Phase 6 perf budget): Home/Onboarding/Today
// stay eager; everything else loads on demand (TTI budget: mid-tier Android).
const Plans = lazy(() => import("./routes/Plans.js"));
const PlanDetail = lazy(() => import("./routes/PlanDetail.js"));
const Habits = lazy(() => import("./routes/Habits.js"));
const HabitDetail = lazy(() => import("./routes/HabitDetail.js"));
const More = lazy(() => import("./routes/More.js"));
const Journal = lazy(() => import("./routes/Journal.js"));
const Notes = lazy(() => import("./routes/Notes.js"));
const Later = lazy(() => import("./routes/Later.js"));
const Pages = lazy(() => import("./routes/Pages.js"));
const PageDetail = lazy(() => import("./routes/Pages.js").then((m) => ({ default: m.PageDetail })));
const Trackers = lazy(() => import("./routes/Trackers.js"));
const TrackerDetail = lazy(() => import("./routes/Trackers.js").then((m) => ({ default: m.TrackerDetail })));
const Goals = lazy(() => import("./routes/Goals.js"));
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

/** SW update flow (§9.4): explicit reload prompt, never auto-reload mid-session. */
function UpdateBanner() {
  const { offlineReady, needRefresh, updateServiceWorker } = useRegisterSW();
  if (!(offlineReady || needRefresh)) return null;
  return (
    <div
      role="status"
      style={{
        position: "fixed",
        insetInline: "var(--gutter)",
        bottom: "calc(var(--bottom-nav) + var(--sp-l))",
        zIndex: 20,
        display: "flex",
        gap: "var(--sp-m)",
        alignItems: "center",
        justifyContent: "space-between",
        background: "var(--text)",
        color: "var(--bg)",
        padding: "var(--sp-m) var(--sp-l)",
        borderRadius: "var(--radius-sm)",
      }}
    >
      <span>{needRefresh ? "Update ready" : "App ready to work offline"}</span>
      {needRefresh && (
        <button
          type="button"
          onClick={() => updateServiceWorker(true)}
          style={{ background: "none", border: 0, color: "inherit", fontWeight: 700, cursor: "pointer" }}
        >
          Reload
        </button>
      )}
    </div>
  );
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
      // Lock gate: cold start with App lock on and no session unlock.
      if (appLockRow?.value === "1" && !isUnlocked()) setLocked(true);
    })();

    // Re-lock on return from background (§S01 lock state).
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
  // Lock gate renders ZERO user data (QA item 12).
  if (locked && onboardingDone) return <LockScreen onUnlock={() => setLocked(false)} />;

  return (
    <>
      {onboardingDone && <ResponsiveNav />}
      <div className="neo-main">
        <Routes>
        <Route
          path="/onboarding"
          element={onboardingDone ? <Navigate to="/" replace /> : <Onboarding onDone={() => setOnboardingDone(true)} />}
        />
        <Route
          path="/"
          element={onboardingDone ? <Home /> : <Navigate to="/onboarding" replace />}
        />
        {/* Phase 1 — core loops */}
        <Route path="/today" element={<Today />} />
        <Route path="/plans" element={<Suspense fallback={null}><Plans /></Suspense>} />
        <Route path="/plans/:planId" element={<Suspense fallback={null}><PlanDetail /></Suspense>} />
        <Route path="/plans/:planId/edit" element={<Suspense fallback={null}><Plans /></Suspense>} />
        <Route path="/habits" element={<Suspense fallback={null}><Habits /></Suspense>} />
        <Route path="/habits/:habitId" element={<Suspense fallback={null}><HabitDetail /></Suspense>} />
        <Route path="/more" element={<Suspense fallback={null}><More /></Suspense>} />
        {/* Phase 2 — capture & knowledge */}
        <Route path="/journal" element={<Suspense fallback={null}><Journal /></Suspense>} />
        <Route path="/notes" element={<Suspense fallback={null}><Notes /></Suspense>} />
        <Route path="/later" element={<Suspense fallback={null}><Later /></Suspense>} />
        <Route path="/pages" element={<Suspense fallback={null}><Pages /></Suspense>} />
        <Route path="/pages/:pageId" element={<Suspense fallback={null}><PageDetail /></Suspense>} />
        <Route path="/trackers" element={<Suspense fallback={null}><Trackers /></Suspense>} />
        <Route path="/trackers/:trackerId" element={<Suspense fallback={null}><TrackerDetail /></Suspense>} />
        <Route path="/goals" element={<Suspense fallback={null}><Goals /></Suspense>} />
        {/* Phase 3 — review & insights */}
        <Route path="/streak" element={<Suspense fallback={null}><Streak /></Suspense>} />
        <Route path="/insights" element={<Suspense fallback={null}><Insights /></Suspense>} />
        <Route path="/review" element={<Suspense fallback={null}><Review /></Suspense>} />
        {/* Phase 4 — platform */}
        <Route path="/focus" element={<Suspense fallback={null}><Focus /></Suspense>} />
        <Route path="/reminders" element={<Suspense fallback={null}><Reminders /></Suspense>} />
        <Route path="/search" element={<Suspense fallback={null}><Search /></Suspense>} />
        <Route path="/backup" element={<Suspense fallback={null}><Backup /></Suspense>} />
        <Route path="/import" element={<Suspense fallback={null}><Import /></Suspense>} />
        <Route path="/prompts" element={<Suspense fallback={null}><Prompts /></Suspense>} />
        <Route path="/settings" element={<Suspense fallback={null}><Settings /></Suspense>} />
        <Route path="/about" element={<Suspense fallback={null}><About /></Suspense>} />
        <Route path="/library" element={<Suspense fallback={null}><Library /></Suspense>} />
        {/* Phase 5.5 — bounty tracker (S28) */}
        <Route path="/bounty" element={<Suspense fallback={null}><Bounty /></Suspense>} />
        <Route path="/bounty/connections" element={<Suspense fallback={null}><BountyConnections /></Suspense>} />
        <Route path="/bounty/:reportId" element={<Suspense fallback={null}><BountyDetail /></Suspense>} />
        <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </div>
      <UpdateBanner />
    </>
  );
}
