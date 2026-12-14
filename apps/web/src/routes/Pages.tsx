/** S15 — Pages: create with icon tiles; detail = live widget host. */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUp, ChevronRight, Plus, Trash2 } from "lucide-react";
import { computeStreak, localDateKey } from "@ne0/domain";
import { db, uuid, type Page as PageRow, type PageWidget } from "../db/db.js";
import { blocksForDate, habitsDueOn, tasksForDate } from "../data/queries.js";
import { loadStreakSettings, todayProgress } from "../data/points.js";
import { setHabitLog, toggleTask } from "../data/tasks.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Button } from "../ui/button.js";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card.js";
import { Field, Input } from "../ui/input.js";
import { Sheet } from "../ui/sheet.js";
import { cn } from "../lib/utils.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

const ICONS: { key: PageRow["iconKey"]; label: string; char: string }[] = [
  { key: "star", label: "Star", char: "★" },
  { key: "work", label: "Work", char: "⚑" },
  { key: "study", label: "Study", char: "✎" },
  { key: "health", label: "Health", char: "♥" },
  { key: "home", label: "Home", char: "⌂" },
];

const WIDGET_TYPES = ["streak", "schedule", "tasks", "habits", "later"] as const;

export default function Pages(): JSX.Element {
  const navigate = useNavigate();
  const [pages, setPages] = useState<PageRow[]>([]);
  const [draft, setDraft] = useState<{ title: string; iconKey: PageRow["iconKey"] } | null>(null);

  const refresh = useCallback(async () => {
    setPages(await db.pages.orderBy("orderIndex").toArray());
  }, []);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  return (
    <Page>
      <PageHeader
        title="Pages"
        description="Personal dashboards you compose yourself."
        actions={<Button onClick={() => setDraft({ title: "", iconKey: "star" })}><Plus /> New page</Button>}
      />

      {pages.length === 0 ? (
        <EmptyState icon={Plus} title="No pages yet" description="Pages are personal dashboards — pick a name, an icon, then add widgets." />
      ) : (
        <Card>
          <CardContent className="p-2">
            <div className="divide-y divide-border">
              {pages.map((p) => {
                const icon = ICONS.find((i) => i.key === p.iconKey) ?? ICONS[0];
                return (
                  <button key={p.id} type="button" className="flex w-full items-center gap-3 px-2 py-3 text-left transition-colors hover:bg-accent/50" onClick={() => navigate(`/pages/${p.id}`)}>
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-lg text-primary">{icon!.char}</span>
                    <span className="min-w-0 flex-1 break-words text-left text-sm font-medium leading-5">{p.title}</span>
                    <ChevronRight className="size-4 text-muted-foreground" />
                  </button>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}

      <Sheet open={draft !== null} title="New page" onClose={() => setDraft(null)}>
        {draft && (
          <>
            <Field label="Name"><Input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
            <Field label="Icon">
              <div className="flex gap-2">
                {ICONS.map((ic) => (
                  <button
                    key={ic.key}
                    type="button"
                    aria-label={ic.label}
                    aria-pressed={draft.iconKey === ic.key}
                    onClick={() => setDraft({ ...draft, iconKey: ic.key })}
                    className={cn(
                      "flex size-16 flex-col items-center justify-center gap-1 rounded-xl border transition-colors",
                      draft.iconKey === ic.key ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/40",
                    )}
                  >
                    <span className="text-xl">{ic.char}</span>
                    <span className="text-[10px]">{ic.label}</span>
                  </button>
                ))}
              </div>
            </Field>
            <Button
              className="w-full"
              disabled={!draft.title.trim()}
              onClick={async () => {
                await db.pages.add({ id: uuid(), title: draft.title.trim(), iconKey: draft.iconKey, orderIndex: pages.length, createdAt: Date.now() });
                setDraft(null);
                refresh();
              }}
            >
              Create page
            </Button>
          </>
        )}
      </Sheet>
    </Page>
  );
}

export function PageDetail(): JSX.Element {
  const { pageId } = useParams();
  const navigate = useNavigate();
  const [page, setPage] = useState<PageRow | null>(null);
  const [widgets, setWidgets] = useState<PageWidget[]>([]);
  const [adding, setAdding] = useState(false);
  const [data, setData] = useState<{
    streak: { current: number; best: number };
    points: { points: number; goal: number };
    blocks: Awaited<ReturnType<typeof blocksForDate>>;
    tasks: Awaited<ReturnType<typeof tasksForDate>>;
    habits: Awaited<ReturnType<typeof habitsDueOn>>;
    loggedIds: Set<string>;
    parked: { id: string; text: string }[];
  } | null>(null);

  const today = localDateKey(new Date());

  const refresh = useCallback(async () => {
    if (!pageId) return;
    const p = await db.pages.get(pageId);
    setPage(p ?? null);
    setWidgets((await db.pageWidgets.where("pageId").equals(pageId).toArray()).sort((a, b) => a.orderIndex - b.orderIndex));
    const [settings, history, points, blocks, tasks, habits, logs, parked] = await Promise.all([
      loadStreakSettings(),
      db.streakDays.toArray(),
      todayProgress(),
      blocksForDate(today),
      tasksForDate(today),
      habitsDueOn(today),
      db.habitLogs.where("date").equals(today).toArray(),
      db.parkedIdeas.orderBy("createdAt").reverse().limit(3).toArray(),
    ]);
    const streak = computeStreak(history.map((d) => ({ date: d.date, points: d.points })), settings, today);
    setData({
      streak: { current: streak.current, best: streak.best },
      points,
      blocks,
      tasks,
      habits,
      loggedIds: new Set(logs.map((l) => l.habitId)),
      parked: parked.map((x) => ({ id: x.id, text: x.text })),
    });
  }, [pageId, today]);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  if (!page || !data) return <div className="p-6" />;
  const icon = ICONS.find((i) => i.key === page.iconKey) ?? ICONS[0]!;

  return (
    <Page>
      <button type="button" onClick={() => navigate("/pages")} className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden="true" /> Pages
      </button>
      <PageHeader title={`${icon!.char}  ${page.title}`} />

      {widgets.length === 0 ? (
        <EmptyState icon={Plus} title="An empty canvas" description="Add widgets to compose this page — same blocks as the dashboard." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {widgets.map((w) => (
            <Card key={w.id}>
              <CardHeader className="flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-semibold capitalize text-muted-foreground">{w.widgetType}</CardTitle>
              </CardHeader>
              <CardContent>
                {w.widgetType === "streak" && (
                  <p className="text-2xl font-bold tabular-nums">{data.streak.current} <span className="text-sm font-normal text-muted-foreground">day streak · best {data.streak.best}</span></p>
                )}
                {w.widgetType === "schedule" && (
                  data.blocks.length === 0 ? <p className="text-sm text-muted-foreground">Nothing scheduled.</p> :
                  <div className="space-y-1">{data.blocks.slice(0, 5).map((b) => <p key={b.id} className={cn("break-words text-sm leading-5", b.done && "text-muted-foreground line-through")}>{b.title}</p>)}</div>
                )}
                {w.widgetType === "tasks" && (
                  <div className="space-y-1">
                    {data.tasks.slice(0, 6).map((t) => (
                      <label key={t.id} className="flex cursor-pointer items-center gap-2 text-sm">
                        <input type="checkbox" checked={t.done} onChange={async () => { await toggleTask(t); refresh(); }} className="size-4 rounded border-input accent-[var(--primary)]" aria-label={t.title} />
                        <span className={cn("min-w-0 flex-1 break-words", t.done && "text-muted-foreground line-through")}>{t.title}</span>
                      </label>
                    ))}
                    {data.tasks.length === 0 && <p className="text-sm text-muted-foreground">No tasks today.</p>}
                  </div>
                )}
                {w.widgetType === "habits" && (
                  <div className="space-y-1">
                    {data.habits.map((h) => (
                      <label key={h.id} className="flex cursor-pointer items-center gap-2 text-sm">
                        <input type="checkbox" checked={data.loggedIds.has(h.id)} onChange={async () => { await setHabitLog(h.id, today, data.loggedIds.has(h.id) ? null : 2); refresh(); }} className="size-4 rounded border-input accent-[var(--primary)]" aria-label={h.name} />
                        <span className={cn("min-w-0 flex-1 break-words", data.loggedIds.has(h.id) && "text-muted-foreground line-through")}>{h.name}</span>
                      </label>
                    ))}
                    {data.habits.length === 0 && <p className="text-sm text-muted-foreground">Nothing due today.</p>}
                  </div>
                )}
                {w.widgetType === "later" && (
                  data.parked.length === 0 ? <p className="text-sm text-muted-foreground">Nothing parked.</p> :
                  <div className="space-y-1">{data.parked.map((i) => <p key={i.id} className="break-words text-sm leading-5 text-muted-foreground">· {i.text}</p>)}</div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => setAdding(true)}><Plus /> Add widget</Button>
      </div>

      {widgets.length > 0 && (
        <Card className="mt-4">
          <CardContent className="p-2">
            <div className="divide-y divide-border">
              {widgets.map((w, i) => (
                <div key={w.id} className="flex items-center gap-2 px-2 py-2">
                  <span className="flex-1 text-sm font-medium capitalize">{w.widgetType}</span>
                  <Button variant="ghost" size="sm" disabled={i === 0} onClick={async () => {
                    const prev = widgets[i - 1];
                    if (!prev) return;
                    await db.pageWidgets.update(w.id, { orderIndex: prev.orderIndex });
                    await db.pageWidgets.update(prev.id, { orderIndex: w.orderIndex });
                    refresh();
                  }}><ArrowUp className="size-4" aria-hidden="true" /></Button>
                  <Button variant="ghost" size="icon" aria-label={`Remove ${w.widgetType}`} onClick={async () => { await db.pageWidgets.delete(w.id); refresh(); }}>
                    <Trash2 />
                  </Button>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <Sheet open={adding} title="Add widget" onClose={() => setAdding(false)}>
        <div className="grid gap-2">
          {WIDGET_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              className="rounded-lg border border-border px-4 py-3 text-left text-sm font-medium capitalize transition-colors hover:border-primary/40 hover:bg-accent/50"
              onClick={async () => {
                await db.pageWidgets.add({ id: uuid(), pageId: page.id, widgetType: t, orderIndex: widgets.length });
                setAdding(false);
                refresh();
              }}
            >
              {t}
            </button>
          ))}
        </div>
      </Sheet>
    </Page>
  );
}
