/**
 * S02 — Home (Phase 0 skeleton). The 12-widget grid, user-ordered in Phase 1.
 * Widgets read only from the domain layer + Dexie (P7): the streak card runs
 * the real §7.1 engine over stored history.
 */

import { useEffect, useState } from "react";
import { computeStreak, DEFAULT_STREAK_SETTINGS, toDateKey, EMPTY_DAY } from "@ne0/domain";
import { Card, Ring, SectionHeader, StreakBadge, Chip } from "@ne0/neo-ui";
import { db } from "../db/db.js";

function greeting(): string {
  const h = new Date().getHours();
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function Home() {
  const [streak, setStreak] = useState<number>(0);
  const [best, setBest] = useState<number>(0);
  const now = new Date();
  const today = toDateKey(now);

  useEffect(() => {
    (async () => {
      const history = await db.streakDays.toArray();
      const r = computeStreak(
        history.map((d) => ({ date: d.date, points: d.points })),
        DEFAULT_STREAK_SETTINGS,
        today,
      );
      setStreak(r.current);
      setBest(r.best);
    })().catch(() => {});
  }, [today]);

  const dateLabel = `${WEEKDAYS[now.getDay()]}, ${MONTHS[now.getMonth()]} ${now.getDate()}`;

  return (
    <div className="neo-screen">
      <header className="neo-topbar">
        <span className="neo-topbar__avatar" aria-hidden="true">N</span>
        <h1 className="neo-topbar__title" style={{ margin: 0 }}>Ne0</h1>
      </header>
      <div className="neo-content">
        <Card>
          <p className="neo-mono-label" style={{ margin: "0 0 var(--sp-xs)" }}>{dateLabel}</p>
          <h2 className="neo-section" style={{ margin: 0 }}>{greeting()}</h2>
          <p className="neo-mono-body" style={{ margin: "var(--sp-xs) 0 0" }}>Today · no template · now {String(now.getHours()).padStart(2, "0")}:{String(now.getMinutes()).padStart(2, "0")}</p>
        </Card>

        <Card onClick={undefined}>
          <SectionHeader title="Day streak" />
          <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-l)", marginTop: "var(--sp-m)" }}>
            <StreakBadge count={streak} size={40} />
            <div style={{ display: "grid" }}>
              <span className="neo-title" style={{ fontSize: 40, lineHeight: "44px" }}>{streak}</span>
              <span className="neo-mono-body">day streak · Best {best}</span>
            </div>
            <div style={{ marginInlineStart: "auto" }}>
              <Ring size={64} stroke={10} progress={0} center={<span className="neo-mono-body">0%</span>} />
            </div>
          </div>
          <p className="neo-list-row__subtitle" style={{ margin: "var(--sp-m) 0 0" }}>
            Keep it going — points land as you complete blocks, habits, tasks, focus and journal
            entries. Widgets arrive screen by screen through Phase 1.
          </p>
        </Card>

        <Card inset>
          <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap" }}>
            <Chip label="Phase 0 · shell" icon="check" />
            <Chip label="Offline-first" icon="wifiOff" />
            <Chip label="Local data only" icon="lock" />
          </div>
        </Card>
      </div>
    </div>
  );
}

// Re-exported for the upcoming widget port (Phase 1) — keeps EMPTY_DAY import tied to domain usage.
export { EMPTY_DAY };
