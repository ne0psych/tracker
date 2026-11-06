/** S01 — Onboarding (first run only). Copy verbatim per Appendix A. */

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button, Callout, Chip } from "@ne0/neo-ui";
import { db } from "../db/db.js";

export default function Onboarding({ onDone }: { onDone: () => void }) {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [choice, setChoice] = useState<"empty" | "import">("empty");

  async function start() {
    if (choice === "import") return; // import pack arrives in Phase 4 (guide §15)
    setBusy(true);
    await db.meta.put({ key: "onboardingDone", value: new Date().toISOString() });
    onDone();
    navigate("/", { replace: true });
  }

  return (
    <div className="neo-onboarding">
      <span className="neo-onboarding__avatar" aria-hidden="true">N</span>
      <h1 className="neo-title" style={{ margin: 0 }}>Ne0</h1>
      <p style={{ margin: 0 }}>
        Your personal operating system — plans, routines, habits, focus, notes and reviews.
        Everything stays on this device. No account.
      </p>
      <p className="neo-mono-body" style={{ margin: 0 }}>offline · local data only</p>

      <h2 className="neo-section" style={{ margin: 0 }}>How do you want to start?</h2>
      <div className="neo-onboarding__choices">
        <button
          type="button"
          className={`neo-choice-tile ${choice === "empty" ? "neo-choice-tile--selected" : ""}`}
          onClick={() => setChoice("empty")}
          aria-pressed={choice === "empty"}
        >
          <strong>Start with an empty workspace</strong>
          <span className="neo-list-row__subtitle">A clean slate — add plans and habits yourself.</span>
        </button>
        <button
          type="button"
          className={`neo-choice-tile ${choice === "import" ? "neo-choice-tile--selected" : ""}`}
          onClick={() => setChoice("import")}
          aria-pressed={choice === "import"}
        >
          <strong>Import a plan pack (JSON)</strong>
          <span className="neo-list-row__subtitle">File import arrives with Backup and export.</span>
        </button>
      </div>

      {choice === "import" && (
        <Callout kind="info">
          The JSON importer ships with Backup and export (guide Phase 4). For now, start empty —
          nothing is lost by choosing this later from the More hub.
        </Callout>
      )}

      <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap", justifyContent: "center" }}>
        <Chip label="No account" icon="lock" />
        <Chip label="Local data only" icon="wifiOff" />
      </div>

      <Button label="Start empty" onClick={start} disabled={busy} fullWidth />
      <p className="neo-mono-body" style={{ margin: 0 }}>
        Everything stays on this device. No network requests for your data.
      </p>
    </div>
  );
}
