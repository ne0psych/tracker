/**
 * S27 — About and privacy. Single column max 560dp, body 15/24, header, fact
 * chips, privacy paragraph, permissions bullets, licenses, contact mailto.
 */

import type { JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Chip, TopBar } from "@ne0/neo-ui";

export default function About(): JSX.Element {
  const navigate = useNavigate();
  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="About and privacy" onBack={() => navigate("/settings")} />
      <div className="neo-content" style={{ maxWidth: 560 }}>
        <div style={{ display: "grid", gap: "var(--sp-xs)", justifyItems: "start" }}>
          <h2 className="neo-title-small" style={{ margin: 0, fontSize: 22 }}>Ne0</h2>
          <span className="neo-mono-body">1.0.0 · package app.ne0</span>
          <p style={{ margin: 0 }}>
            Your personal operating system — plans, routines, habits, focus, notes and reviews.
            Everything stays on this device. No account.
          </p>
        </div>

        <div style={{ display: "flex", gap: "var(--sp-s)", flexWrap: "wrap" }}>
          <Chip label="No account" icon="lock" />
          <Chip label="No network permission" icon="wifiOff" />
          <Chip label="Local data only" icon="home" />
        </div>

        <h2 className="neo-section" style={{ margin: 0 }}>Privacy</h2>
        <p style={{ margin: 0 }}>
          Ne0 stores everything in your browser's local storage on this device. There is no account,
          no analytics and no telemetry. The app makes no network requests for your data. The only
          deliberate exceptions, each one opt-in: fetching from a bug-bounty platform you connect
          yourself (via a stateless proxy that stores nothing), and encrypted sync if you enable it.
        </p>

        <h2 className="neo-section" style={{ margin: 0 }}>Permissions</h2>
        <ul style={{ margin: 0, paddingLeft: 20 }}>
          <li>Notifications — only for reminders you create.</li>
          <li>File access — only for folders you pick, for the library index and auto-backup. Files are indexed in place; nothing is copied or uploaded.</li>
          <li>Screen wake — only while a focus session runs.</li>
        </ul>

        <h2 className="neo-section" style={{ margin: 0 }}>Licenses</h2>
        <p style={{ margin: 0 }}>
          Manrope and JetBrains Mono are bundled under the SIL Open Font License. The app is built
          with React, Dexie, Hono and Workbox under their respective MIT licenses.
        </p>

        <h2 className="neo-section" style={{ margin: 0 }}>Contact</h2>
        <a href="mailto:support@ne0.app" className="neo-mono-body" style={{ color: "var(--accent)", textDecoration: "underline" }}>
          support@ne0.app
        </a>
      </div>
    </div>
  );
}
