/**
 * S08 — More hub: registry-driven groups, search pill, profile strip.
 * Items link to live screens or phase stubs as the build progresses.
 */

import type { JSX } from "react";
import { useNavigate } from "react-router-dom";
import { Icon, ListRow, TopBar, type IconName } from "@ne0/neo-ui";

interface Item {
  label: string;
  icon: IconName;
  to: string;
}

const GROUPS: { title: string | null; items: Item[] }[] = [
  {
    title: "PLAN AND TRACK",
    items: [
      { label: "Day streak", icon: "flame", to: "/streak" },
      { label: "Insights", icon: "bolt", to: "/insights" },
      { label: "Goals", icon: "flag", to: "/goals" },
      { label: "Trackers", icon: "info", to: "/trackers" },
      { label: "Focus", icon: "play", to: "/focus" },
      { label: "Weekly review", icon: "calendar", to: "/review" },
      { label: "Pages", icon: "home", to: "/pages" },
    ],
  },
  {
    title: "CAPTURE AND FIND",
    items: [
      { label: "Journal", icon: "calendar", to: "/journal" },
      { label: "Notes", icon: "edit", to: "/notes" },
      { label: "Later list", icon: "lightbulb", to: "/later" },
      { label: "Library (my files)", icon: "download", to: "/library" },
      { label: "Search", icon: "search", to: "/search" },
    ],
  },
  {
    title: "BOUNTY",
    items: [{ label: "Bounty tracker", icon: "bug", to: "/bounty" }],
  },
  {
    title: "ALERTS",
    items: [{ label: "Reminders", icon: "bell", to: "/reminders" }],
  },
  {
    title: "DATA",
    items: [
      { label: "Import (packs)", icon: "upload", to: "/import" },
      { label: "AI import prompts", icon: "bolt", to: "/prompts" },
      { label: "Backup and export", icon: "download", to: "/backup" },
    ],
  },
  {
    title: "APP",
    items: [
      { label: "Settings", icon: "more", to: "/settings" },
      { label: "About and privacy", icon: "lock", to: "/about" },
    ],
  },
];

export default function More(): JSX.Element {
  const navigate = useNavigate();
  return (
    <div className="neo-screen">
      <TopBar variant="sub" title="More" onBack={() => navigate("/")} />
      <div className="neo-content">
        <button type="button" className="neo-btn neo-btn--secondary" style={{ width: "100%", justifyContent: "flex-start" }} onClick={() => navigate("/search")}>
          <Icon name="search" size={20} /> Search everything
        </button>

        <div className="neo-card" style={{ display: "flex", alignItems: "center", gap: "var(--sp-m)" }}>
          <span className="neo-topbar__avatar" aria-hidden="true">N</span>
          <div>
            <span style={{ fontWeight: 700 }}>Ne0</span>
            <div className="neo-mono-body">v1.0.0 · offline · local data only</div>
          </div>
          <Icon name="lock" size={16} />
        </div>

        {GROUPS.map((g) => (
          <section key={g.title}>
            {g.title && <h2 className="neo-mono-label" style={{ margin: "var(--sp-l) 0 var(--sp-s)" }}>{g.title}</h2>}
            <div className="neo-card" style={{ padding: 0 }}>
              {g.items.map((item) => (
                <ListRow key={item.label} icon={item.icon} title={item.label} trailing={<Icon name="chevron-right" size={18} />} onClick={() => navigate(item.to)} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
