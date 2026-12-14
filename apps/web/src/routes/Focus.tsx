/**
 * S13 — Focus. Timestamp-derived timer (end = startAt + planned), survives
 * reload; pause shifts startAt on resume; wake lock; ring on a clean card.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { localDateKey } from "@ne0/domain";
import { Pause, Play, Timer as TimerIcon } from "lucide-react";
import { db, uuid, type FocusSession } from "../db/db.js";
import { recomputeDayPoints } from "../data/points.js";
import { allHabits } from "../data/queries.js";
import { Page, PageHeader } from "../ui/misc.js";
import { Badge } from "../ui/badge.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Ring } from "../ui/misc.js";
import { Sheet } from "../ui/sheet.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

type WakeLockSentinel = { release: () => Promise<void> };

const PRESETS = [15, 25, 45, 60];

export default function Focus(): JSX.Element {
  const [session, setSession] = useState<FocusSession | null>(null);
  const [remaining, setRemaining] = useState(0);
  const [elapsedMin, setElapsedMin] = useState(0);
  const [label, setLabel] = useState("");
  const [minutes, setMinutes] = useState(25);
  const [trackId, setTrackId] = useState<string | null>(null);
  const [habits, setHabits] = useState<{ id: string; name: string }[]>([]);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [paused, setPaused] = useState(false);
  const wakeLock = useRef<WakeLockSentinel | null>(null);

  const refresh = useCallback(async () => {
    const running = await db.focusSessions.where("state").equals("running").toArray();
    const current = running.sort((a, b) => b.startAt - a.startAt)[0] ?? null;
    setSession(current);
    setPaused(current?.pausedAt !== undefined);
    setHabits((await allHabits()).map((h) => ({ id: h.id, name: h.name })));
  }, []);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  useEffect(() => {
    if (!session) return;
    const end = session.startAt + session.plannedMinutes * 60_000;
    const tick = () => {
      const now = session.pausedAt ?? Date.now();
      const remainingNow = Math.max(0, end - now);
      setRemaining(remainingNow);
      setElapsedMin(Math.floor((now - session.startAt) / 60_000));
      if (session.pausedAt === undefined && remainingNow <= 0) void finish("completed");
    };
    tick();
    if (session.pausedAt !== undefined) return;
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, session?.startAt, session?.plannedMinutes, session?.pausedAt]);

  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<WakeLockSentinel> } };
    if (session && nav.wakeLock) {
      nav.wakeLock.request("screen").then((l) => (wakeLock.current = l)).catch(() => {});
    }
    return () => {
      wakeLock.current?.release().catch(() => {});
      wakeLock.current = null;
    };
  }, [session]);

  async function start() {
    const s: FocusSession = {
      id: uuid(),
      label: label.trim() || "Focus",
      trackId: trackId ?? undefined,
      startAt: Date.now(),
      plannedMinutes: minutes,
      state: "running",
    };
    await db.focusSessions.add(s);
    setSession(s);
  }

  async function finish(state: "completed" | "canceled" | "interrupted") {
    if (!session) return;
    const actual = state === "completed" || state === "interrupted"
      ? Math.max(1, Math.round(((session.pausedAt ?? Date.now()) - session.startAt) / 60_000))
      : 0;
    await db.focusSessions.update(session.id, { state, actualMinutes: actual });
    if (state === "completed") {
      navigator.vibrate?.(100);
      await recomputeDayPoints(localDateKey(new Date()));
    }
    setSession(null);
    setPaused(false);
  }

  async function togglePause() {
    if (!session) return;
    if (!paused) {
      const pausedAt = Date.now();
      await db.focusSessions.update(session.id, { pausedAt });
      setSession({ ...session, pausedAt });
      setPaused(true);
    } else {
      const p = session.pausedAt ?? Date.now();
      const shifted = session.startAt + (Date.now() - p);
      const { pausedAt: _pausedAt, ...resumed } = session;
      const next = { ...resumed, startAt: shifted, state: "running" as const };
      await db.focusSessions.put(next);
      setSession(next);
      setPaused(false);
    }
  }

  const size = 240;
  const frac = session ? Math.min(1, remaining / (session.plannedMinutes * 60_000)) : 0;
  const mm = String(Math.floor(remaining / 60_000)).padStart(2, "0");
  const ss = String(Math.floor((remaining % 60_000) / 1000)).padStart(2, "0");

  return (
    <Page>
      {!session ? (
        <div className="mx-auto max-w-md">
          <PageHeader title="Focus" description="One session, one thing. The timer survives closing the page." />
          <div className="space-y-4">
            <Card>
              <CardContent className="grid gap-4 p-5">
                <div className="flex flex-wrap gap-2">
                  {PRESETS.map((m) => (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={minutes === m}
                      onClick={() => setMinutes(m)}
                      className={cn(
                        "min-h-11 rounded-lg border px-4 text-sm font-semibold transition-colors",
                        minutes === m ? "border-primary bg-primary/15 text-primary" : "border-border text-muted-foreground hover:border-primary/40",
                      )}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
                <Field label="Label (optional)"><Input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Deep work, reading…" /></Field>
                {habits.length > 0 && (
                  <Field label="Track">
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" aria-pressed={trackId === null} onClick={() => setTrackId(null)}
                        className={cn("min-h-11 rounded-full border px-4 text-sm font-medium", trackId === null ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground")}>
                        No track
                      </button>
                      {habits.map((h) => (
                        <button key={h.id} type="button" aria-pressed={trackId === h.id} onClick={() => setTrackId(h.id)}
                          className={cn("min-h-11 max-w-full break-words rounded-full border px-4 text-sm font-medium", trackId === h.id ? "border-primary/40 bg-primary/15 text-primary" : "border-border text-muted-foreground")}>
                          {h.name}
                        </button>
                      ))}
                    </div>
                  </Field>
                )}
              </CardContent>
            </Card>
            <Button size="lg" className="w-full" onClick={start}>
              <Play className="size-4" /> Start {minutes} minutes
            </Button>
          </div>
        </div>
      ) : (
          <div className="mx-auto flex max-w-md flex-col items-center gap-6 py-6">
            <Badge variant="default" className="gap-1.5"><TimerIcon className="size-3" /> {session.label}</Badge>
            <Ring size={size} stroke={14} progress={frac}>
              {/* timer text alone inside the dial (QA item 5) */}
              <span className="font-mono text-5xl font-bold tabular-nums">{mm}:{ss}</span>
            </Ring>
            <p className="font-mono text-sm text-muted-foreground" aria-live="polite">
              {paused ? "Paused" : "Running…"} {elapsedMin} of {session.plannedMinutes} min elapsed
            </p>
            <div className="flex w-full justify-center gap-3">
              <Button variant="destructive" onClick={() => setConfirmCancel(true)}>Cancel</Button>
              <Button variant="secondary" size="icon" className="size-10" aria-label={paused ? "Resume" : "Pause"} onClick={togglePause}>
                {paused ? <Play /> : <Pause />}
              </Button>
              <Button variant="outline" onClick={() => finish("completed")}>Finish</Button>
            </div>
          </div>
      )}

      <Sheet open={confirmCancel} title="Cancel this session?" onClose={() => setConfirmCancel(false)}>
        <p className="text-sm text-muted-foreground">The minutes already elapsed are kept as interrupted — they just don't score.</p>
        <Button variant="destructive" className="w-full" onClick={async () => { setConfirmCancel(false); await finish("canceled"); }}>Cancel session</Button>
        <Button variant="secondary" className="w-full" onClick={() => setConfirmCancel(false)}>Keep going</Button>
      </Sheet>
    </Page>
  );
}
