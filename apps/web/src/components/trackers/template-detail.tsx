import type { JSX } from "react";
import type { Tracker, TrackerEntry } from "../../db/db.js";
import { trackerTemplateConfig } from "../../data/tracker-templates.js";
import { BrowserInternalsDetail, HuntDetail } from "./study-details.js";
import { GymDetail } from "./gym-detail.js";
import { PortSwiggerDetail } from "./portswigger-detail.js";

export function TemplateTrackerDetail({
  tracker,
  entries,
  onSave,
}: {
  tracker: Tracker;
  entries: TrackerEntry[];
  onSave: (entry: TrackerEntry) => Promise<void>;
}): JSX.Element | null {
  const config = trackerTemplateConfig(tracker);
  if (!config) return null;
  const props = { tracker, entries, config, onSave };
  switch (tracker.templateKey) {
    case "portswigger": return <PortSwiggerDetail {...props} />;
    case "gym": return <GymDetail {...props} />;
    case "browser-internals": return <BrowserInternalsDetail {...props} />;
    case "hunt": return <HuntDetail {...props} />;
    default: return null;
  }
}

export interface TemplateDetailProps {
  tracker: Tracker;
  entries: TrackerEntry[];
  config: Record<string, unknown>;
  onSave: (entry: TrackerEntry) => Promise<void>;
}
