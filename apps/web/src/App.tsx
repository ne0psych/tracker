import { useEffect, useState } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useRegisterSW } from "virtual:pwa-register/react";
import { BottomNav, type NavTab } from "@ne0/neo-ui";
import { db } from "./db/db.js";
import Home from "./routes/Home.js";
import Onboarding from "./routes/Onboarding.js";
import Stub from "./routes/Stub.js";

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
        {/* Phase 1+ routes land here; every deep link resolves offline (shell served by SW) */}
        <Route path="/today" element={<Stub title="Today" phase={1} icon="calendar" />} />
        <Route path="/plans" element={<Stub title="Plans" phase={1} icon="flag" />} />
        <Route path="/habits" element={<Stub title="Habits" phase={1} icon="refresh" />} />
        <Route path="/more" element={<Stub title="More" phase={1} icon="more" />} />
        <Route path="/bounty" element={<Stub title="Bounty tracker" phase={5.5} icon="bug" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      {onboardingDone && <BottomNav tabs={TABS} active={TAB_KEYS[pathname] ?? "home"} />}
      <UpdateBanner />
    </>
  );
}
