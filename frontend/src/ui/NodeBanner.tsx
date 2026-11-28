import { useEffect, useState } from "react";
import { nodePauseHint, useHealth } from "../chain/health";
import type { AppConfig } from "../config";

/** The last good read, kept on screen while the node is unreachable. */
export function NodeBanner({ config }: { config: AppConfig }) {
  const health = useHealth(config);
  const [shown, setShown] = useState(health.down);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (health.down) {
      setShown(true);
      setLeaving(false);
      return;
    }
    if (!shown) return;
    setLeaving(true);
    const timer = window.setTimeout(() => {
      setShown(false);
      setLeaving(false);
    }, 320);
    return () => window.clearTimeout(timer);
  }, [health.down, shown]);

  if (!shown || health.pending) return null;
  const lead = health.ago > 0
    ? `Showing the last state we read, ${health.ago}s ago.`
    : "The node isn't answering.";
  return (
    <p className={`node-banner ${leaving ? "is-leaving" : ""}`} role="status">
      {lead} Retrying in {health.retryIn}s. {nodePauseHint}
    </p>
  );
}
