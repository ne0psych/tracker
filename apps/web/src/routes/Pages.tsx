/**
 * S15 — Pages list + create sheet (name + 5 icon tiles) and S15b detail as a
 * live widget host: the same widgets as Home, "+ Add widget" sheet, reorder and
 * remove preserved on the rows.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button, EmptyState, Fab, Icon, TextField, TopBar, type IconName } from "@ne0/neo-ui";
import { computeStreak, toDateKey } from "@ne0/domain";
import { db, uuid, type Page, type PageWidget } from "../db/db.js";
import { blocksForDate, habitsDueOn, tasksForDate } from "../data/queries.js";
import { loadStreakSettings, todayProgress } from "../data/points.js";
import { setHabitLog, toggleTask } from "../data/tasks.js";
import { HabitsDueWidget, LaterWidget, ScheduleWidget, StreakWidget, TasksWidget } from "../components/widgets.js";
import { Sheet } from "../components/bits.js";

const ICONS: { key: Page["iconKey"]; icon: IconName; label: string }[] = [
  { key: "star", icon: "bolt", label: "Star" },
  { key: "work", icon: "flag", label: "Work" },
  { key: "study", icon: "calendar", label: "Study" },
  { key: "health", icon: "flame", label: "Health" },
  { key: "home", icon: "home", label: "Home" },
];

const WIDGET_TYPES = ["streak", "schedule", "tasks", "habits", "later"] as const;

export default function Pages(): JSX.Element {
  const navigate = useNavigate();
  const [pages, setPages] = useState<Page[]>([]);
  const [draft, setDraft] = useState<{ title: string; iconKey: Page["iconKey"] } | null>(null);

  const refresh = useCallback(async () => {
    setPages((await db.pages.orderBy("orderIndex").toArray()));
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Pages" onBack={() => navigate("/")} />
      <div className="neo-content">
        {pages.length === 0 ? (
          <EmptyState icon="home" title="No pages yet" body="Pages are personal dashboards — compose your own widgets." />
        ) : (
          pages.map((p) => {
            const icon = ICONS.find((i) => i.key === p.iconKey) ?? ICONS[0];
            return (
              <button key={p.id} type="button" className="neo-list-row" style={{ width: "100%", borderRadius: "var(--radius-sm)" }} onClick={() => navigate(`/pages/${p.id}`)}>
                <span className="neo-list-row__tile"><Icon name={icon!.icon} size={20} /></span>
                <span className="neo-list-row__title">{p.title}</span>
                <Icon name="chevron-right" size={18} />
              </button>
            );
          })
        )}
      </div>
      <Fab icon="plus" label="New page" onClick={() => setDraft({ title: "", iconKey: "star" })} />

      <Sheet open={draft !== null} title="New page" onClose={() => setDraft(null)}>
        {draft && (
          <>
            <TextField label="Name" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            <div style={{ display: "flex", gap: "var(--sp-m)", justifyContent: "center" }}>
              {ICONS.map((ic) => (
                <button
                  key={ic.key}
                  type="button"
                  aria-label={ic.label}
                  aria-pressed={draft.iconKey === ic.key}
                  onClick={() => setDraft({ ...draft, iconKey: ic.key })}
                  style={{
                    width: 64, height: 72, borderRadius: "var(--radius-md)", cursor: "pointer",
                    display: "grid", placeItems: "center", alignContent: "center", gap: 4,
                    background: "var(--surface-alt)", border: draft.iconKey === ic.key ? "2px solid var(--accent)" : "2px solid transparent",
                    color: draft.iconKey === ic.key ? "var(--accent)" : "var(--text-secondary)",
                  }}
                >
                  <Icon name={ic.icon} size={28} />
                  <span className="neo-mono-label">{ic.label}</span>
                </button>
              ))}
            </div>
            <Button
              label="Create"
              disabled={!draft.title.trim()}
              fullWidth
              onClick={async () => {
                await db.pages.add({ id: uuid(), title: draft.title.trim(), iconKey: draft.iconKey, orderIndex: pages.length, createdAt: Date.now() });
                setDraft(null);
                refresh();
              }}
            />
          </>
        )}
      </Sheet>
    </div>
  );
}

/** S15b — live widget host. */
export function PageDetail(): JSX.Element {
  const { pageId } = useParams();
  const navigate = useNavigate();
  const [page, setPage] = useState<Page | null>(null);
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

  const today = toDateKey(new Date());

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
    refresh().catch(() => {});
  }, [refresh]);

  if (!page || !data) return <div className="neo-screen" />;

  const icon = ICONS.find((i) => i.key === page.iconKey) ?? ICONS[0]!;

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title={page.title} onBack={() => navigate("/pages")} />
      <div className="neo-content">
        <div className="neo-widget-grid">
          {widgets.map((w) => {
            switch (w.widgetType) {
              case "streak":
                return <StreakWidget key={w.id} count={data.streak.current} best={data.streak.best} freezes={0} points={data.points.points} goal={data.points.goal} />;
              case "schedule":
                return <ScheduleWidget key={w.id} blocks={data.blocks} />;
              case "tasks":
                return <TasksWidget key={w.id} tasks={data.tasks} onToggle={async (t) => { await toggleTask(t); refresh(); }} />;
              case "habits":
                return (
                  <HabitsDueWidget key={w.id} habits={data.habits} logged={data.loggedIds}
                    onToggle={async (h) => { await setHabitLog(h.id, today, data.loggedIds.has(h.id) ? null : 2); refresh(); }} />
                );
              case "later":
                return <LaterWidget key={w.id} ideas={data.parked} />;
              default:
                return null;
            }
          })}
        </div>

        <button type="button" className="neo-btn neo-btn--secondary" style={{ width: "100%" }} onClick={() => setAdding(true)}>
          <Icon name="plus" size={18} /> Add widget
        </button>

        {widgets.length > 0 && (
          <div className="neo-card" style={{ padding: 0 }}>
            {widgets.map((w, i) => (
              <div key={w.id} className="neo-list-row" style={{ cursor: "default" }}>
                <div className="neo-list-row__body">
                  <span className="neo-list-row__title" style={{ textTransform: "capitalize" }}>{w.widgetType}</span>
                </div>
                <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label="Move up" disabled={i === 0}
                  onClick={async () => {
                    const prev = widgets[i - 1];
                    if (!prev) return;
                    await db.pageWidgets.update(w.id, { orderIndex: prev.orderIndex });
                    await db.pageWidgets.update(prev.id, { orderIndex: w.orderIndex });
                    refresh();
                  }}>
                  <span style={{ display: "grid", transform: "rotate(180deg)" }} aria-hidden="true"><Icon name="chevron-down" size={16} /></span>
                </button>
                <button type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }} aria-label={`Remove ${w.widgetType}`}
                  onClick={async () => { await db.pageWidgets.delete(w.id); refresh(); }}>
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Sheet open={adding} title="Add widget" onClose={() => setAdding(false)}>
        <div style={{ display: "grid", gap: "var(--sp-m)" }}>
          {WIDGET_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              className="neo-btn neo-btn--secondary"
              style={{ textTransform: "capitalize", justifyContent: "center" }}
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
        <p className="neo-mono-body" style={{ margin: 0 }}>Tap a widget type to add it. Remove or reorder below the dashboard.</p>
      </Sheet>
    </div>
  );
}
