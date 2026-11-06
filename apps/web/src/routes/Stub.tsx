/** Placeholder for screens landing in later phases. Honest empty states (§5.1). */

import { EmptyState, TopBar } from "@ne0/neo-ui";
import { useNavigate } from "react-router-dom";
import type { JSX } from "react";
import { Icon } from "@ne0/neo-ui";

export default function Stub({
  title,
  phase,
  icon,
}: {
  title: string;
  phase: number;
  icon: string;
}): JSX.Element {
  const navigate = useNavigate();
  return (
    <div className="neo-screen">
      <TopBar variant="sub" title={title} onBack={() => navigate(-1)} />
      <div className="neo-content" style={{ paddingTop: "var(--sp-x3)" }}>
        <EmptyState
          icon={icon as never}
          title="Coming in this build's next phase"
          body={`The ${title} screen is specced in the migration guide and lands in Phase ${phase}. The shell, data layer and design system are already in place.`}
        />
        <p className="neo-mono-body" style={{ textAlign: "center", display: "flex", gap: 6, justifyContent: "center", alignItems: "center" }}>
          <Icon name="lock" size={14} /> zero network requests for your data
        </p>
      </div>
    </div>
  );
}
