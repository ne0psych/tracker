import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useRegisterSW } from "virtual:pwa-register/react";
import { BottomNav, type NavTab } from "@ne0/neo-ui";
import { db } from "./db/db.js";
import Home from "./routes/Home.js";
import Onboarding from "./routes/Onboarding.js";
import Stub from "./routes/Stub.js";
import Today from "./routes/Today.js";
import Plans from "./routes/Plans.js";
import PlanDetail from "./routes/PlanDetail.js";
import Habits from "./routes/Habits.js";
import HabitDetail from "./routes/HabitDetail.js";
import Journal from "./routes/Journal.js";
import Notes from "./routes/Notes.js";
import Later from "./routes/Later.js";
import Pages, { PageDetail } from "./routes/Pages.js";
import Trackers, { TrackerDetail } from "./routes/Trackers.js";
import Goals from "./routes/Goals.js";
import More from "./routes/More.js";
import Review from "./routes/Review.js";
import Insights from "./routes/Insights.js";
import Streak from "./routes/Streak.js";

const TABS: NavTab[] = [
  { key: "home", label: "Home", icon: "home", href: "/" },
  { key: "today", label: "Today", icon: "check", href: "/today" },
  { key: "plans", label: "Plans", icon: "flag", href: "/plans" },
  { key: "habits", label: "Habits", icon: "refresh", href: "/habits" },
  { key: "more", label: "More", icon: "more", href: "/more" },
];

const TAB_KEYS: Record<string, string> = {
  "/": "home",
  "/today": "today",
  "/plans": "plans",
  "/habits": "habits",
  "/more": "more",
};

/** SW update flow (§9.4): explicit reload prompt, never auto-reload. */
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
  const { pathname } = useLocation();

  useEffect(() => {
    db.meta.get("onboardingDone").then((row) => setOnboardingDone(row !== undefined));
  }, []);

  if (onboardingDone === null) return null;

  return (
    <>
      <Routes>
        <Route
          path="/onboarding"
          element={onboardingDone ? <Navigate to="/" replace /> : <Onboarding onDone={() => setOnboardingDone(true)} />}
        />
        <Route
          path="/"
          element={onboardingDone ? <Home /> : <Navigate to="/onboarding" replace />}
        />
        {/* Phase 1 core loops are live; remaining screens land phase by phase */}
        <Route path="/today" element={<Today />} />
        <Route path="/plans" element={<Plans />} />
        <Route path="/plans/:planId" element={<PlanDetail />} />
        <Route path="/plans/:planId/edit" element={<Plans />} />
        <Route path="/habits" element={<Habits />} />
        <Route path="/habits/:habitId" element={<HabitDetail />} />
        <Route path="/more" element={<More />} />
        {/* Phase 2 — capture & knowledge */}
        <Route path="/journal" element={<Journal />} />
        <Route path="/notes" element={<Notes />} />
        <Route path="/later" element={<Later />} />
        <Route path="/pages" element={<Pages />} />
        <Route path="/pages/:pageId" element={<PageDetail />} />
        <Route path="/trackers" element={<Trackers />} />
        <Route path="/trackers/:trackerId" element={<TrackerDetail />} />
        <Route path="/goals" element={<Goals />} />
        {/* Phase 3 — review & insights */}
        <Route path="/streak" element={<Streak />} />
        <Route path="/insights" element={<Insights />} />
        <Route path="/review" element={<Review />} />
        {/* Phase 4+ stubs */}
        <Route path="/focus" element={<Stub title="Focus" phase={4} icon="play" />} />
        <Route path="/library" element={<Stub title="Library" phase={4} icon="download" />} />
        <Route path="/search" element={<Stub title="Search" phase={4} icon="search" />} />
        <Route path="/reminders" element={<Stub title="Reminders" phase={4} icon="bell" />} />
        <Route path="/import" element={<Stub title="Import" phase={4} icon="upload" />} />
        <Route path="/prompts" element={<Stub title="AI import prompts" phase={4} icon="bolt" />} />
        <Route path="/backup" element={<Stub title="Backup and export" phase={4} icon="download" />} />
        <Route path="/settings" element={<Stub title="Settings" phase={4} icon="more" />} />
        <Route path="/about" element={<Stub title="About and privacy" phase={4} icon="lock" />} />
        <Route path="/bounty" element={<Stub title="Bounty tracker" phase={5.5} icon="bug" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {onboardingDone && <BottomNav tabs={TABS} active={TAB_KEYS[pathname] ?? "home"} />}
      <UpdateBanner />
    </>
  );
}
