/**
 * S10 — Insights: This week | This month, stat tiles (Focus h / Habits % /
 * Tasks), focus-by-track bars, habit show-up rate, tasks-per-day bar chart
 * (stub bars for zero), journal mood+energy sparklines, streak card.
 * Share preview = 360dp poster rendered to canvas → PNG → Web Share / download.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { computeStreak, isoWeekMonday, toDateKey } from "@ne0/domain";
import { BarChart, Button, Segmented, Sparkline, StreakBadge, TopBar } from "@ne0/neo-ui";
import { db } from "../db/db.js";
import { loadStreakSettings } from "../data/points.js";
import { parseSchedule } from "../data/queries.js";
import { isDueOn } from "@ne0/domain";

const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function Insights(): JSX.Element {
  const navigate = useNavigate();
  const [period, setPeriod] = useState<"This week" | "This month">("This week");
  const [stats, setStats] = useState<{ focusMin: number; habitPct: number | null; tasks: number; mood: number[]; energy: number[]; perDay: number[]; dayLabels: string[] } | null>(null);
  const [streak, setStreak] = useState({ current: 0 });
  const posterRef = useRef<HTMLDivElement>(null);

  const today = toDateKey(new Date());

  const refresh = useCallback(async () => {
    const now = new Date();
    const start = period === "This week" ? new Date(`${isoWeekMonday(today)}T00:00:00`) : new Date(now.getFullYear(), now.getMonth(), 1);
    const days: string[] = [];
    for (let t = start.getTime(); t <= now.getTime(); t += DAY) days.push(toDateKey(new Date(t)));

    const [sessions, habits, logs, tasks, journal, settings, history] = await Promise.all([
      db.focusSessions.toArray(),
      db.habits.toArray(),
      db.habitLogs.toArray(),
      db.tasks.toArray(),
      db.journalEntries.bulkGet(days),
      loadStreakSettings(),
      db.streakDays.toArray(),
    ]);

    const focusMin = sessions
      .filter((s) => s.state === "completed" && days.includes(toDateKey(new Date(s.startAt))))
      .reduce((n, s) => n + (s.actualMinutes ?? 0), 0);

    let due = 0;
    let logged = 0;
    for (const h of habits.filter((x) => !x.paused)) {
      const sched = parseSchedule(h.scheduleJson);
      for (const d of days) {
        if (isDueOn(sched, d)) {
          due += 1;
          if (logs.some((l) => l.habitId === h.id && l.date === d)) logged += 1;
        }
      }
    }

    const perDay = days.map((d) => tasks.filter((t) => t.done && t.date === d).length);
    const dayLabels = days.map((d) => {
      const dt = new Date(`${d}T00:00:00`);
      return dt.getUTCDate() % 5 === 0 || d === days[days.length - 1] ? String(dt.getUTCDate()) : "";
    });

    const s = computeStreak(history.map((x) => ({ date: x.date, points: x.points })), settings, today);
    setStreak({ current: s.current });
    setStats({
      focusMin,
      habitPct: due > 0 ? logged / due : null,
      tasks: perDay.reduce((a, b) => a + b, 0),
      mood: days.map((d) => journal.find((j) => j?.date === d)?.mood ?? 0),
      energy: days.map((d) => journal.find((j) => j?.date === d)?.energy ?? 0),
      perDay,
      dayLabels,
    });
  }, [period, today]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  async function share() {
    if (!stats) return;
    const canvas = drawPoster(stats, streak.current, period);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
    if (!blob) return;
    const file = new File([blob], "ne0-insights.png", { type: "image/png" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], title: "Ne0 insights" }).catch(() => {});
    } else {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "ne0-insights.png";
      a.click();
      URL.revokeObjectURL(a.href);
    }
  }

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Insights" onBack={() => navigate("/")} />
      <div className="neo-content">
        <Segmented options={["This week", "This month"]} value={period} onChange={(v) => setPeriod(v as "This week" | "This month")} />

        {!stats ? null : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "var(--sp-m)" }}>
              <Tile label="FOCUS" value={`${(stats.focusMin / 60).toFixed(1)}h`} />
              <Tile label="HABITS" value={stats.habitPct === null ? "—" : `${Math.round(stats.habitPct * 100)}%`} />
              <Tile label="TASKS" value={String(stats.tasks)} />
            </div>

            <div className="neo-card">
              <span className="neo-mono-label">TASKS PER DAY</span>
              <div style={{ marginTop: "var(--sp-m)" }}>
                <BarChart values={stats.perDay} labels={stats.dayLabels} />
              </div>
            </div>

            <div className="neo-card" style={{ display: "flex", gap: "var(--sp-xl)", flexWrap: "wrap" }}>
              <div>
                <span className="neo-mono-label">MOOD</span>
                <Sparkline values={stats.mood} />
              </div>
              <div>
                <span className="neo-mono-label">ENERGY</span>
                <Sparkline values={stats.energy} />
              </div>
            </div>

            <div className="neo-card" style={{ display: "flex", alignItems: "center", gap: "var(--sp-m)" }}>
              <StreakBadge count={streak.current} size={32} />
              <div>
                <span className="neo-mono-body" style={{ fontSize: "var(--type-mono-value-size)" }}>{streak.current}</span>
                <span className="neo-mono-label" style={{ display: "block" }}>DAY STREAK</span>
              </div>
            </div>

            {/* Share preview poster (360dp) */}
            <div
              ref={posterRef}
              style={{
                width: 360, maxWidth: "100%", background: "var(--surface)", border: "1px solid var(--outline)",
                borderRadius: "var(--radius-lg)", padding: 20, display: "grid", gap: 12, justifyItems: "start",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, width: "100%" }}>
                <span className="neo-topbar__avatar" aria-hidden="true">N</span>
                <div>
                  <strong>Ne0</strong>
                  <div className="neo-mono-label">OFFLINE · LOCAL DATA ONLY</div>
                </div>
                <span className="neo-chip neo-chip--selected" style={{ marginLeft: "auto" }}>{period}</span>
              </div>
              <span className="neo-mono-body">{period === "This week" ? isoWeekMonday(today) : `${MONTHS[now().getMonth()]} ${now().getFullYear()}`}</span>
              <div style={{ display: "flex", gap: 20 }}>
                <PosterStat value={`${(stats.focusMin / 60).toFixed(1)}h`} label="FOCUS" />
                <PosterStat value={stats.habitPct === null ? "—" : `${Math.round(stats.habitPct * 100)}%`} label="HABITS" />
                <PosterStat value={String(stats.tasks)} label="TASKS" />
                <PosterStat value={String(streak.current)} label="STREAK" />
              </div>
            </div>

            <Button icon="download" label="Share / save poster" fullWidth onClick={share} />
          </>
        )}
      </div>
    </div>
  );
}

function now(): Date {
  return new Date();
}

function Tile({ label, value }: { label: string; value: string }): JSX.Element {
  return (
    <div style={{ background: "var(--surface)", border: "1px solid var(--outline)", borderRadius: "var(--radius-md)", padding: "var(--sp-m)", textAlign: "center" }}>
      <span className="neo-mono-label">{label}</span>
      <div className="neo-mono-body" style={{ fontSize: "var(--type-mono-value-size)" }}>{value}</div>
    </div>
  );
}

function PosterStat({ value, label }: { value: string; label: string }): JSX.Element {
  return (
    <div>
      <div className="neo-mono-body" style={{ fontSize: 24, fontWeight: 600 }}>{value}</div>
      <span className="neo-mono-label">{label}</span>
    </div>
  );
}

/** Draws the 360dp share poster programmatically (header N + «Ne0» + tagline,
    period chip, range, stats row) — deterministic, no DOM cloning. */
function drawPoster(
  stats: { focusMin: number; habitPct: number | null; tasks: number },
  streak: number,
  period: string,
): HTMLCanvasElement {
  const W = 720, H = 560; // 2× of 360dp for crispness
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "#D5D3CA";
  ctx.strokeRect(1, 1, W - 2, H - 2);

  // avatar + wordmark
  ctx.fillStyle = "#1B7A43";
  ctx.beginPath();
  ctx.arc(56, 64, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "600 26px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", 56, 65);
  ctx.fillStyle = "#1A1B1E";
  ctx.textAlign = "left";
  ctx.font = "700 30px ui-sans-serif, system-ui";
  ctx.fillText("Ne0", 96, 62);
  ctx.fillStyle = "#767A83";
  ctx.font = "500 15px ui-monospace, monospace";
  ctx.fillText("OFFLINE · LOCAL DATA ONLY", 96, 86);

  // period chip
  ctx.fillStyle = "#E3F3E9";
  ctx.beginPath();
  ctx.roundRect(W - 200, 44, 160, 40, 20);
  ctx.fill();
  ctx.fillStyle = "#1B7A43";
  ctx.font = "700 18px ui-sans-serif, system-ui";
  ctx.textAlign = "center";
  ctx.fillText(period.toUpperCase(), W - 120, 65);

  // range line
  ctx.fillStyle = "#4A4D55";
  ctx.font = "500 20px ui-monospace, monospace";
  ctx.textAlign = "left";
  ctx.fillText(new Date().toDateString(), 40, 160);

  // stats row
  const cells: [string, string][] = [
    [`${(stats.focusMin / 60).toFixed(1)}h`, "FOCUS"],
    [stats.habitPct === null ? "—" : `${Math.round(stats.habitPct * 100)}%`, "HABITS"],
    [String(stats.tasks), "TASKS"],
    [String(streak), "STREAK"],
  ];
  cells.forEach(([value, label], i) => {
    const x = 40 + i * 170;
    ctx.fillStyle = "#1A1B1E";
    ctx.font = "600 44px ui-monospace, monospace";
    ctx.fillText(value, x, 300);
    ctx.fillStyle = "#767A83";
    ctx.font = "500 14px ui-monospace, monospace";
    ctx.fillText(label, x, 336);
  });

  // footer
  ctx.fillStyle = "#767A83";
  ctx.font = "500 15px ui-monospace, monospace";
  ctx.fillText("ne0 · personal operating system", 40, H - 48);
  return canvas;
}
