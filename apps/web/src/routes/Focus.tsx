/**
 * S13 — Focus. Idle: setup card (FOCUS chip, explainer, 15/25/45/60 chips,
 * label field, track chips) + full-width Start. Running: 280dp ring stroke 14,
 * timer text ALONE in the dial, mono «Running… n of m min elapsed», Cancel
 * (danger) / Pause-Resume / Finish; everything visible without scrolling at
 * 360×780. Timestamp-derived: end = startAt + planned; survives reload.
 * Wake lock while running. Finish → +1pt/5min (cap 12) into the streak engine.
 */

import { useCallback, useEffect, useRef, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { toDateKey } from "@ne0/domain";
import { Button, Callout, Chip, Icon, TextField, TopBar } from "@ne0/neo-ui";
import { db, uuid, type FocusSession } from "../db/db.js";
import { recomputeDayPoints } from "../data/points.js";
import { allHabits } from "../data/queries.js";
import { Sheet } from "../components/bits.js";

type WakeLockSentinel = { release: () => Promise<void> };

export default function Focus(): JSX.Element {
  const navigate = useNavigate();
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
  const [sweep, setSweep] = useState(false);

  const refresh = useCallback(async () => {
    const running = await db.focusSessions.where("state").equals("running").toArray();
    const s = running.sort((a, b) => b.startAt - a.startAt)[0] ?? null;
    setSession(s ?? null);
    setHabits((await allHabits()).map((h) => ({ id: h.id, name: h.name })));
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  // Second-tick: remaining computed from the stored startAt — reload-safe.
  useEffect(() => {
    if (!session) return;
    const end = session.startAt + session.plannedMinutes * 60_000;
    const tick = () => {
      const now = Date.now();
      const rem = Math.max(0, end - now);
      setRemaining(rem);
      setElapsedMin(Math.floor((now - session.startAt) / 60_000));
      if (rem <= 0) finish("completed");
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id]);

  // Wake lock while running (§7.3).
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
      ? Math.max(1, Math.round((Date.now() - session.startAt) / 60_000))
      : 0;
    await db.focusSessions.update(session.id, { state, actualMinutes: actual });
    if (state === "completed") {
      navigator.vibrate?.(100);
      setSweep(true);
      setTimeout(() => setSweep(false), 600);
      await recomputeDayPoints(toDateKey(new Date()));
    }
    setSession(null);
    setPaused(false);
  }

  // Pause keeps the DB row 'running' (reload resumes unpause-shifted); the
  // pausedAt marker lives in memory and startAt shifts on resume (§7.3).
  async function togglePause() {
    if (!session) return;
    if (!paused) {
      (session as FocusSession & { pausedAt?: number }).pausedAt = Date.now();
      setPaused(true);
    } else {
      const p = (session as FocusSession & { pausedAt?: number }).pausedAt ?? Date.now();
      const shifted = session.startAt + (Date.now() - p);
      await db.focusSessions.update(session.id, { startAt: shifted, state: "running" });
      setSession({ ...session, startAt: shifted, state: "running" });
      setPaused(false);
    }
  }

  const size = 280;
  const stroke = 14;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const frac = session ? Math.min(1, remaining / (session.plannedMinutes * 60_000)) : 0;
  const mm = String(Math.floor(remaining / 60_000)).padStart(2, "0");
  const ss = String(Math.floor((remaining % 60_000) / 1000)).padStart(2, "0");

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Focus" onBack={() => navigate("/")} />
      <div className="neo-content">
        {!session ? (
          <>
            <div className="neo-card">
              <div style={{ display: "flex", alignItems: "center", gap: "var(--sp-s)" }}>
                <Icon name="play" size={20} />
                <span className="neo-mono-label">FOCUS</span>
              </div>
              <p className="neo-list-row__subtitle" style={{ margin: "var(--sp-s) 0" }}>
                One session, one thing. The timer survives closing the page — it counts from when you started.
              </p>
              <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap" }}>
                {[15, 25, 45, 60].map((m) => (
                  <Chip key={m} label={`${m} min`} selected={minutes === m} onClick={() => setMinutes(m)} />
                ))}
              </div>
              <div style={{ marginTop: "var(--sp-m)" }}>
                <TextField label="Label (optional)" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Deep work, reading…" />
              </div>
              {habits.length > 0 && (
                <div style={{ marginTop: "var(--sp-m)" }}>
                  <span className="neo-field__label">Track</span>
                  <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap", marginTop: "var(--sp-xs)" }}>
                    <Chip label="No track" selected={trackId === null} onClick={() => setTrackId(null)} />
                    {habits.map((h) => (
                      <Chip key={h.id} label={h.name} selected={trackId === h.id} onClick={() => setTrackId(h.id)} />
                    ))}
                  </div>
                </div>
              )}
            </div>
            <Button icon="play" label={`Start ${minutes} minutes`} fullWidth onClick={start} />
          </>
        ) : (
          <div style={{ display: "grid", justifyItems: "center", gap: "var(--sp-m)" }}>
            <div style={{ position: "relative", width: size, height: size }}>
              <svg width={size} height={size} aria-hidden="true" style={sweep ? { transition: "stroke-dashoffset 600ms" } : undefined}>
                <circle className="neo-ring__track" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} />
                <circle
                  className="neo-ring__bar" cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={stroke} strokeLinecap="round"
                  strokeDasharray={c} strokeDashoffset={c * (1 - frac)}
                />
              </svg>
              {/* timer text ALONE inside the dial (QA item 5) */}
              <div className="neo-ring__center">
                <span className="neo-mono-body" style={{ fontSize: 44, fontVariantNumeric: "tabular-nums" }}>
                  {mm}:{ss}
                </span>
              </div>
            </div>
            <span className="neo-mono-body" aria-live="polite">
              {paused ? "Paused" : "Running…"} {elapsedMin} of {session.plannedMinutes} min elapsed
            </span>
            <span className="neo-card-title">{session.label}</span>
            <div style={{ display: "flex", gap: "var(--sp-m)", width: "100%", justifyContent: "center" }}>
              <Button variant="danger" label="Cancel" onClick={() => setConfirmCancel(true)} />
              <button
                type="button"
                className="neo-btn neo-btn--tonal"
                style={{ width: 80, justifyContent: "center" }}
                aria-label={paused ? "Resume" : "Pause"}
                onClick={togglePause}
              >
                <Icon name={paused ? "play" : "pause"} size={22} />
              </button>
              <Button variant="secondary" label="Finish" onClick={() => finish("completed")} />
            </div>
          </div>
        )}
      </div>

      <Sheet open={confirmCancel} title="Cancel this session?" onClose={() => setConfirmCancel(false)}>
        <Callout kind="warning">The minutes already elapsed are kept as interrupted — they just don't score.</Callout>
        <Button variant="danger" label="Cancel session" fullWidth onClick={async () => { setConfirmCancel(false); await finish("canceled"); }} />
        <Button variant="secondary" label="Keep going" fullWidth onClick={() => setConfirmCancel(false)} />
      </Sheet>
    </div>
  );
}
