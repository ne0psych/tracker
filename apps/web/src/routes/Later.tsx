/** S19 — Later list (R-02): park ideas, to-task, delete + undo. */

import { useCallback, useEffect, useState, type JSX } from "react";
import { addDays, localDateKey } from "@ne0/domain";
import { Check, Lightbulb, Plus, X } from "lucide-react";
import { db, uuid, type ParkedIdea } from "../db/db.js";
import { addTask, parkIdea } from "../data/tasks.js";
import { Page, PageHeader, EmptyState } from "../ui/misc.js";
import { Button } from "../ui/button.js";
import { Card, CardContent } from "../ui/card.js";
import { Input } from "../ui/input.js";
import { useSyncRefresh } from "../data/use-sync-refresh.js";

export default function Later(): JSX.Element {
  const [ideas, setIdeas] = useState<ParkedIdea[]>([]);
  const [text, setText] = useState("");
  const [lastDeleted, setLastDeleted] = useState<ParkedIdea | null>(null);
  const today = localDateKey(new Date());

  const refresh = useCallback(async () => {
    setIdeas((await db.parkedIdeas.orderBy("createdAt").toArray()).reverse());
  }, []);

  useEffect(() => {
    refresh().catch(() => window.dispatchEvent(new Event('ne0:app-error')));
  }, [refresh]);
  useSyncRefresh(refresh);

  return (
    <Page>
      <PageHeader title="Later list" description="R-02 · If it is not in the plan, it does not happen this week." />

      <div className="flex gap-2">
        <Input
          placeholder="Park an idea…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && text.trim() && parkIdea(text.trim()).then(() => { setText(""); refresh(); })}
          aria-label="Park an idea"
        />
        <Button size="icon" aria-label="Add idea" disabled={!text.trim()} onClick={() => parkIdea(text.trim()).then(() => { setText(""); refresh(); })}>
          <Plus />
        </Button>
      </div>

      <div className="mt-4">
        {ideas.length === 0 ? (
          <EmptyState icon={Lightbulb} title="No parked ideas" description="Ideas that aren't in the plan wait here until next week." />
        ) : (
          <Card>
            <CardContent className="p-2">
              <div className="divide-y divide-border">
                {ideas.map((i) => (
                  <div key={i.id} className="flex items-center gap-3 px-2 py-3">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                      <Lightbulb className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="break-words text-sm font-medium leading-5">{i.text}</p>
                      <p className="font-mono text-xs text-muted-foreground">{new Date(i.createdAt).toLocaleDateString()}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Turn ${i.text} into a task`}
                      onClick={async () => {
                        await addTask(i.text, addDays(today, 7));
                        await db.parkedIdeas.delete(i.id);
                        refresh();
                      }}
                    >
                      <Check />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${i.text}`}
                      onClick={async () => {
                        setLastDeleted(i);
                        await db.parkedIdeas.delete(i.id);
                        refresh();
                      }}
                    >
                      <X />
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {lastDeleted && (
        <div className="fixed inset-x-4 bottom-20 z-40 flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-sm shadow-xl lg:bottom-6">
          <span className="truncate">Deleted “{lastDeleted.text.slice(0, 24)}…”</span>
          <button
            type="button"
            className="shrink-0 font-semibold text-primary"
            onClick={async () => {
              await db.parkedIdeas.add({ id: uuid(), text: lastDeleted.text, createdAt: lastDeleted.createdAt });
              setLastDeleted(null);
              refresh();
            }}
          >
            Undo
          </button>
        </div>
      )}
    </Page>
  );
}
