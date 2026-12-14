import { useEffect, useMemo, useState, type JSX } from "react";
import { Check, Clock3, Dumbbell } from "lucide-react";
import type { TrackerEntry } from "../../db/db.js";
import { uuid } from "../../db/db.js";
import { GYM_ROUTINES, type GymExercise, type GymRoutine } from "../../data/tracker-templates.js";
import { Button } from "../../ui/button.js";
import { Card, CardContent } from "../../ui/card.js";
import { Field, Input } from "../../ui/input.js";
import { Callout, Page, PageHeader, Progress } from "../../ui/misc.js";
import { localIsoDate, weekStart } from "./common.js";
import { entriesOfKind, numberField, textField } from "./common.js";
import type { TemplateDetailProps } from "./template-detail.js";

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;

function firstWorkoutDate(startDate: string | undefined): string {
  const today = localIsoDate();
  return startDate && startDate > today ? startDate : today;
}

function routineFor(date: string): GymRoutine | undefined {
  const day = DAY_KEYS[new Date(`${date}T12:00:00`).getDay()];
  return GYM_ROUTINES.find((routine) => routine.day === day);
}

export function GymDetail({ tracker, entries, config, onSave }: TemplateDetailProps): JSX.Element {
  const startDate = textField(config.startDate);
  const [date, setDate] = useState(() => firstWorkoutDate(startDate));
  const [error, setError] = useState("");
  const loggedSets = useMemo(() => entriesOfKind(entries, "gym-set"), [entries]);
  const routine = routineFor(date);
  const forDate = loggedSets.filter(({ entry, data }) => entry.date === date && data.routineId === routine?.id);
  const expectedSets = routine?.exercises.reduce((sum, exercise) => sum + exercise.sets, 0) ?? 0;
  const doneSets = forDate.length;
  const thisWeekRoutines = new Set(loggedSets.filter(({ entry }) => entry.date >= weekStart()).map(({ entry, data }) => `${entry.date}:${data.routineId}`));
  const recentSessions = [...new Set(loggedSets.map(({ entry, data }) => `${entry.date}|${String(data.routineId)}`))]
    .sort((a, b) => b.localeCompare(a)).slice(0, 6);

  return (
    <Page>
      <PageHeader title={tracker.name} description={`${textField(config.program, "Upper Lower Beginner")} · six scheduled training days and Sunday recovery.`} />
      <div className="space-y-4">
        <Card className="border-primary/25">
          <CardContent className="grid gap-4 p-4 sm:grid-cols-[1fr_auto] sm:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">This week</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{thisWeekRoutines.size}<span className="ml-1 text-base font-medium text-muted-foreground">/ 6 sessions</span></p>
              <Progress className="mt-3" value={thisWeekRoutines.size / 6} label="Workouts completed this week" />
            </div>
            <Field label="Workout date" className="sm:w-52">
              <Input type="date" min={startDate || undefined} value={date} onChange={(event) => setDate(event.target.value)} />
            </Field>
          </CardContent>
        </Card>

        {!routine ? (
          <Callout tone="info" icon={Dumbbell}>Recovery day. No workout is scheduled for this date.</Callout>
        ) : (
          <>
            <Card>
              <CardContent className="grid gap-3 p-4">
                <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{date === localIsoDate() ? "Today" : date}</p>
                    <h2 className="mt-1 text-lg font-semibold">{routine.name}</h2>
                  </div>
                  <span className="shrink-0 rounded-lg border border-border px-3 py-2 text-sm tabular-nums">{doneSets}/{expectedSets} sets</span>
                </div>
                <Progress value={expectedSets ? doneSets / expectedSets : 0} label={`${routine.name} set completion`} />
              </CardContent>
            </Card>
            <div className="space-y-3">
              {routine.exercises.map((exercise) => (
                <ExerciseCard
                  key={`${date}:${routine.id}:${exercise.id}`}
                  trackerId={tracker.id}
                  date={date}
                  routine={routine}
                  exercise={exercise}
                  entries={forDate.filter(({ data }) => data.exerciseId === exercise.id)}
                  onSave={onSave}
                  onError={setError}
                />
              ))}
            </div>
          </>
        )}

        {error && <Callout tone="destructive">{error}</Callout>}
        <section>
          <h2 className="mb-2 text-sm font-semibold text-muted-foreground">RECENT WORKOUTS</h2>
          <Card><CardContent className="divide-y divide-border p-2">
            {recentSessions.length === 0 ? <p className="p-3 text-sm text-muted-foreground">Your completed sets will appear here.</p> : recentSessions.map((key) => {
              const [sessionDate, routineId] = key.split("|");
              const session = GYM_ROUTINES.find((item) => item.id === routineId);
              const count = loggedSets.filter(({ entry, data }) => entry.date === sessionDate && data.routineId === routineId).length;
              return <div key={key} className="flex min-w-0 flex-wrap items-center justify-between gap-2 px-2 py-3 text-sm">
                <span className="font-medium">{session?.name ?? "Workout"}</span>
                <span className="font-mono text-xs text-muted-foreground">{sessionDate} · {count} sets</span>
              </div>;
            })}
          </CardContent></Card>
        </section>
      </div>
    </Page>
  );
}

function ExerciseCard({
  trackerId, date, routine, exercise, entries, onSave, onError,
}: {
  trackerId: string;
  date: string;
  routine: GymRoutine;
  exercise: GymExercise;
  entries: { entry: TrackerEntry; data: Record<string, unknown> }[];
  onSave: (entry: TrackerEntry) => Promise<void>;
  onError: (message: string) => void;
}): JSX.Element {
  const [reps, setReps] = useState("");
  const [weight, setWeight] = useState("");
  const [duration, setDuration] = useState("");
  const [saving, setSaving] = useState(false);
  const [restUntil, setRestUntil] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const completed = new Map(entries.map(({ data }) => [numberField(data.setNumber), data]));
  let nextSet = 0;
  for (let i = 1; i <= exercise.sets; i++) if (!completed.has(i)) { nextSet = i; break; }

  useEffect(() => {
    if (!restUntil) return;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((restUntil - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining === 0) setRestUntil(null);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [restUntil]);

  async function completeSet() {
    if (!nextSet || saving) return;
    const actual = exercise.time ? duration.trim() : reps.trim();
    if (!actual) return;
    setSaving(true);
    onError("");
    const now = Date.now();
    const id = `gym:${date}:${routine.id}:${exercise.id}:${nextSet}`;
    const data = {
      kind: "gym-set", routineId: routine.id, routineName: routine.name, exerciseId: exercise.id,
      exerciseName: exercise.name, setNumber: nextSet, targetReps: exercise.reps,
      targetTime: exercise.time, reps: exercise.time ? undefined : actual,
      weight: weight.trim() || undefined, duration: exercise.time ? actual : undefined,
      restSeconds: exercise.restSeconds,
    };
    const record: TrackerEntry = {
      id, trackerId, date, value: weight.trim() || actual,
      note: exercise.time ? actual : `${actual} reps${weight.trim() ? ` · ${weight.trim()} kg` : ""}`,
      dataJson: JSON.stringify(data), createdAt: entries.find((item) => item.entry.id === id)?.entry.createdAt ?? now, updatedAt: now,
    };
    try {
      await onSave(record);
      setReps("");
      setWeight("");
      setDuration("");
      if (exercise.restSeconds > 0) setRestUntil(Date.now() + exercise.restSeconds * 1000);
    } catch (error) {
      onError(error instanceof Error ? error.message : "Could not save the set.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardContent className="grid gap-3 p-4">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="break-words font-semibold leading-5">{exercise.name}</h3>
            <p className="mt-1 text-xs text-muted-foreground">{exercise.sets} sets · {exercise.reps ? `${exercise.reps} reps` : exercise.time} · {exercise.restSeconds ? `${exercise.restSeconds}s rest` : "no rest"}</p>
          </div>
          <span className="shrink-0 rounded-md border border-border px-2 py-1 font-mono text-xs">{completed.size}/{exercise.sets}</span>
        </div>
        <div className="flex flex-wrap gap-1.5" aria-label="Set completion">
          {Array.from({ length: exercise.sets }, (_, index) => {
            const setNo = index + 1;
            const logged = completed.get(setNo);
            return <span key={setNo} className={`inline-flex min-h-8 items-center gap-1 rounded-md border px-2 text-xs ${logged ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground"}`}>
              {logged && <Check className="size-3.5" />} Set {setNo}{logged ? ` · ${textField(logged.reps, textField(logged.duration))}` : ""}
            </span>;
          })}
        </div>
        {nextSet > 0 && <>
          <div className="grid min-w-0 gap-2 md:grid-cols-2">
            {exercise.time ? <Field label="Completed time"><Input value={duration} onChange={(event) => setDuration(event.target.value)} placeholder={exercise.time} /></Field> : <>
              <Field label="Reps"><Input inputMode="numeric" value={reps} onChange={(event) => setReps(event.target.value)} placeholder={exercise.reps ?? "Actual reps"} /></Field>
              <Field label="Weight (kg, optional)"><Input inputMode="decimal" value={weight} onChange={(event) => setWeight(event.target.value)} placeholder="Bodyweight or load" /></Field>
            </>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={saving || !(exercise.time ? duration.trim() : reps.trim())} onClick={completeSet}>{saving ? "Saving…" : `Complete set ${nextSet}`}</Button>
            {restUntil && <span className="inline-flex min-h-10 items-center gap-1 text-sm text-muted-foreground" role="status"><Clock3 className="size-4" /> Rest {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}</span>}
          </div>
        </>}
      </CardContent>
    </Card>
  );
}
