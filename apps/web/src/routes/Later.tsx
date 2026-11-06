/**
 * S19 — Later list (R-02): input + add (disabled until text), idea rows with
 * delete + Undo snackbar and To-task action. Empty state verbatim.
 */

import { useCallback, useEffect, useState, type JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Icon, RuleCard, TopBar, EmptyState } from "@ne0/neo-ui";
import { addDays, toDateKey } from "@ne0/domain";
import { db, uuid, type ParkedIdea } from "../db/db.js";
import { addTask, parkIdea } from "../data/tasks.js";

export default function Later(): JSX.Element {
  const navigate = useNavigate();
  const [ideas, setIdeas] = useState<ParkedIdea[]>([]);
  const [text, setText] = useState("");
  const [lastDeleted, setLastDeleted] = useState<ParkedIdea | null>(null);
  const today = toDateKey(new Date());

  const refresh = useCallback(async () => {
    setIdeas((await db.parkedIdeas.orderBy("createdAt").toArray()).reverse());
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="Later list" onBack={() => navigate("/")} />
      <div className="neo-content">
        <RuleCard ruleId="RULE R-02" text="If it is not in the plan, it does not happen this week." />

        <div style={{ display: "flex", gap: "var(--sp-s)" }}>
          <input
            className="neo-field__input"
            style={{ flex: 1, minHeight: 48 }}
            placeholder="Park an idea…"
            aria-label="Park an idea"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && text.trim() && parkIdea(text.trim()).then(() => { setText(""); refresh(); })}
          />
          <button
            type="button"
            className="neo-btn neo-btn--primary neo-btn--compact"
            style={{ height: 56, width: 56, padding: 0 }}
            aria-label="Add idea"
            disabled={!text.trim()}
            onClick={() => parkIdea(text.trim()).then(() => { setText(""); refresh(); })}
          >
            <Icon name="plus" size={22} />
          </button>
        </div>

        {ideas.length === 0 ? (
          <EmptyState icon="lightbulb" title="No parked ideas" body="Ideas that are not in the plan wait here." />
        ) : (
          <div className="neo-card" style={{ padding: 0 }}>
            {ideas.map((i) => (
              <div key={i.id} className="neo-list-row" style={{ cursor: "default" }}>
                <span className="neo-list-row__tile"><Icon name="lightbulb" size={18} /></span>
                <div className="neo-list-row__body">
                  <span className="neo-list-row__title">{i.text}</span>
                  <span className="neo-mono-body">{new Date(i.createdAt).toLocaleDateString()}</span>
                </div>
                <button
                  type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }}
                  aria-label={`Turn ${i.text} into a task`}
                  onClick={async () => {
                    await addTask(i.text, addDays(today, 7));
                    await db.parkedIdeas.delete(i.id);
                    refresh();
                  }}
                >
                  <Icon name="check" size={18} />
                </button>
                <button
                  type="button" className="neo-topbar__icon-btn" style={{ width: 40, height: 40 }}
                  aria-label={`Delete ${i.text}`}
                  onClick={async () => {
                    setLastDeleted(i);
                    await db.parkedIdeas.delete(i.id);
                    refresh();
                  }}
                >
                  <Icon name="close" size={18} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {lastDeleted && (
        <div className="neo-snackbar" role="status">
          <div style={{ display: "flex", justifyContent: "space-between", gap: "var(--sp-m)", alignItems: "center" }}>
            <span>Deleted “{lastDeleted.text.slice(0, 24)}…”</span>
            <button
              type="button"
              style={{ background: "none", border: 0, color: "inherit", fontWeight: 700, cursor: "pointer" }}
              onClick={async () => {
                await db.parkedIdeas.add({ id: uuid(), text: lastDeleted.text, createdAt: lastDeleted.createdAt });
                setLastDeleted(null);
                refresh();
              }}
            >
              Undo
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
