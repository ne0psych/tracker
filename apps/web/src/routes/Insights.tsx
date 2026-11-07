/**
 * S10 — Insights: week/month stats, tasks-per-day chart, sparklines, streak,
 * share poster (canvas → PNG → Web Share / download).
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { computeStreak, isDueOn, isoWeekMonday, toDateKey } from "@ne0/domain";
import { Download, TrendingUp } from "lucide-react";
import { db } from "../db/db.js";
import { loadStreakSettings } from "../data/points.js";
import { parseSchedule } from "../data/queries.js";
import { Page, PageHeader, StatCard } from "../ui/misc.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Segmented } from "../ui/tabs.js";
import { Sparkline } from "../ui/sparkline.js";
import { cn } from "../lib/utils.js";

const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

interface Stats {
  focusMin: number;
  habitPct: number | null;
  tasks: number;
  mood: number[];
  energy: number[];
  perDay: number[];
  dayLabels: string[];
  streak: number;
}

export default function Insights(): JSX.Element {
  const [period, setPeriod] = useState<"This week" | "This month">("This week");
  const [stats, setStats] = useState<Stats | null>(null);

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

    setStats({
      focusMin,
      habitPct: due > 0 ? logged / due : null,
      tasks: perDay.reduce((a, b) => a + b, 0),
      mood: days.map((d) => journal.find((j) => j?.date === d)?.mood ?? 0),
      energy: days.map((d) => journal.find((j) => j?.date === d)?.energy ?? 0),
      perDay,
      dayLabels,
      streak: s.current,
    });
  }, [period, today]);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  async function share() {
    if (!stats) return;
    const canvas = drawPoster(stats, period);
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
    <Page>
      <PageHeader
        title="Insights"
        description="Computed from your data — no AI, no estimates."
        actions={<Segmented options={["This week", "This month"]} value={period} onChange={(v) => setPeriod(v as "This week" | "This month")} />}
      />

      {!stats ? (
        <div className="p-6" />
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Focus" value={`${(stats.focusMin / 60).toFixed(1)}h`} />
            <StatCard label="Habits" value={stats.habitPct === null ? "—" : `${Math.round(stats.habitPct * 100)}%`} hint="show-up rate" />
            <StatCard label="Tasks" value={String(stats.tasks)} hint="completed" />
            <StatCard label="Streak" value={String(stats.streak)} hint="days" />
          </div>

          <Card>
            <CardContent className="p-5">
              <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tasks per day</p>
              <div className="flex h-24 items-end gap-1">
                {stats.perDay.map((v, i) => (
                  <div key={i} className="flex flex-1 flex-col items-center gap-1" title={stats.dayLabels[i]}>
                    <div
                      className={cn("w-full rounded-t", v === 0 ? "bg-muted" : "bg-primary")}
                      style={{ height: `${v === 0 ? 3 : Math.max(8, (v / Math.max(...stats.perDay, 1)) * 88)}px` }}
                    />
                    {stats.dayLabels[i] && <span className="font-mono text-[9px] text-muted-foreground">{stats.dayLabels[i]}</span>}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2">
            <Card>
              <CardContent className="p-5">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Mood trend</p>
                <Sparkline values={stats.mood} width={300} height={44} />
              </CardContent>
            </Card>
            <Card>
              <CardContent className="p-5">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Energy trend</p>
                <Sparkline values={stats.energy} width={300} height={44} />
              </CardContent>
            </Card>
          </div>

          <Card className="border-primary/25">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="flex size-11 items-center justify-center rounded-lg bg-primary/15">
                <TrendingUp className="size-5 text-primary" />
              </div>
              <div className="flex-1">
                <p className="font-semibold">Share your period</p>
                <p className="text-sm text-muted-foreground">360dp poster card → PNG → share sheet or download.</p>
              </div>
              <Button onClick={share}><Download className="size-4" /> Share</Button>
            </CardContent>
          </Card>
        </div>
      )}
    </Page>
  );
}

/** Draws the share poster programmatically — deterministic, no DOM cloning. */
function drawPoster(stats: Stats, period: string): HTMLCanvasElement {
  const W = 720, H = 560;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#0a0a0a";
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(255,255,255,0.12)";
  ctx.strokeRect(1, 1, W - 2, H - 2);

  ctx.fillStyle = "#80cd00";
  ctx.beginPath();
  ctx.roundRect(40, 44, 64, 64, 16);
  ctx.fill();
  ctx.fillStyle = "#0f1a00";
  ctx.font = "700 34px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("N", 72, 77);
  ctx.fillStyle = "#fafafa";
  ctx.textAlign = "left";
  ctx.font = "700 30px 'Inter Variable', sans-serif";
  ctx.fillText("Ne0", 124, 66);
  ctx.fillStyle = "#a1a1aa";
  ctx.font = "500 15px 'Inter Variable', sans-serif";
  ctx.fillText("OFFLINE · LOCAL DATA ONLY", 124, 92);

  ctx.fillStyle = "#80cd00";
  ctx.beginPath();
  ctx.roundRect(W - 210, 48, 170, 42, 21);
  ctx.fill();
  ctx.fillStyle = "#0f1a00";
  ctx.font = "700 17px 'Inter Variable', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(period.toUpperCase(), W - 125, 70);

  ctx.fillStyle = "#a1a1aa";
  ctx.font = "500 20px ui-monospace, monospace";
  ctx.textAlign = "left";
  ctx.fillText(new Date().toDateString(), 40, 168);

  const cells: [string, string][] = [
    [`${(stats.focusMin / 60).toFixed(1)}h`, "FOCUS"],
    [stats.habitPct === null ? "—" : `${Math.round(stats.habitPct * 100)}%`, "HABITS"],
    [String(stats.tasks), "TASKS"],
    [String(stats.streak), "STREAK"],
  ];
  cells.forEach(([value, label], i) => {
    const x = 40 + i * 170;
    ctx.fillStyle = "#fafafa";
    ctx.font = "600 44px ui-monospace, monospace";
    ctx.fillText(value, x, 300);
    ctx.fillStyle = "#737373";
    ctx.font = "500 14px 'Inter Variable', sans-serif";
    ctx.fillText(label, x, 336);
  });

  ctx.fillStyle = "#737373";
  ctx.font = "500 15px 'Inter Variable', sans-serif";
  ctx.fillText("ne0 · personal operating system", 40, H - 48);
  return canvas;
}
