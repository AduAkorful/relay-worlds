// "Ready the hall": the one wallet approval that lets this page sign a player's Duel moves.
// The chain decides whether the key works. This card only shows what the chain says about it.

import { useState } from "react";
import type { AppConfig } from "../config";
import { hallTerms, type HallSession, type ReadyOutcome } from "../session/useHallSession";
import type { TxSheet } from "../ui/SigningSheet";

type Props = {
  config: AppConfig;
  session: HallSession;
  nodeDown: boolean;
  onRegister: () => Promise<ReadyOutcome>;
  onForget: (revoke: boolean) => Promise<ReadyOutcome>;
  onSheet: (sheet: TxSheet | null) => void;
  onConnect: () => void;
};

/** A short local time for when the key stops working. */
export function untilLine(expiresAt: number): string {
  if (!expiresAt) return "";
  const time = new Date(expiresAt * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `until about ${time}`;
}

/** The sentence an outcome leaves on the card, or "" when there is nothing to say. */
export function outcomeLine(outcome: ReadyOutcome): string {
  switch (outcome.kind) {
    case "ready": return "";
    case "install": return "Install or unlock Adena to approve the key.";
    case "unsupported": return "This wallet can't approve a session key. You can still play with one wallet popup per move, but a slow approval can lose on time.";
    case "rejected": return "The wallet declined the key. Nothing was sent.";
    case "failed": return outcome.message;
  }
}

export function ReadyHall({ config, session, nodeDown, onRegister, onForget, onSheet, onConnect }: Props) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function approve() {
    setNote("");
    let terms: { cap: string; fee: string };
    try {
      terms = await hallTerms(config);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "The chain's gas price could not be read.");
      return;
    }
    onSheet({
      stage: "confirm",
      title: "Ready the hall",
      facts: [["Allows", "Your moves in this world's hall, nothing else"], ["Lasts", "6 hours"], ["Fee cap", `${terms.cap}, about 120 moves at ${terms.fee}`]],
      busy: false,
      fallback: "",
      onSign: () => { void send(); },
    });
  }

  async function send() {
    onSheet(null);
    setBusy(true);
    try {
      const outcome = await onRegister();
      if (outcome.kind === "install") onConnect();
      setNote(outcomeLine(outcome));
    } catch (error) {
      setNote(error instanceof Error ? error.message : "The key could not be registered.");
    } finally {
      setBusy(false);
    }
  }

  async function drop(revoke: boolean) {
    setBusy(true);
    try {
      setNote(outcomeLine(await onForget(revoke)));
    } finally {
      setBusy(false);
    }
  }

  const { status } = session;
  const heading = status === "ready" ? "The hall is ready" : status === "waiting" || busy ? "Readying the hall…" : status === "checking" ? "Checking the hall…" : "Ready the hall";
  return (
    <div className="waiting-card ready-hall" aria-live="polite">
      <div>
        <b>{heading}</b>
        {status === "ready" && <p>This page signs your moves, with no popup, {untilLine(session.expiresAt)}. The cap pays for about {session.movesLeft} more {session.movesLeft === 1 ? "move" : "moves"}.</p>}
        {(status === "none" || status === "error") && !busy && <p>Approve one session key in Adena. It lets this page sign your moves in this hall for six hours, with a capped amount for fees. It cannot move your tokens or call anything else. Anyone who copies this browser's storage could play your Duel games until it expires.</p>}
        {status === "expired" && <p>The key has expired. Approve a new one to keep playing without popups.</p>}
        {status === "spent" && <p>The key's fee cap is used up. Approve a new one to keep playing without popups.</p>}
        {status === "elsewhere" && <p>This key belongs to another hall. Approve one for this hall.</p>}
        {status === "error" && session.message && <p className="field-error" role="alert">{session.message}</p>}
        {note && <p role="status">{note}</p>}
        {status !== "ready" && status !== "checking" && status !== "waiting" && (
          <button className="flame-button" type="button" disabled={nodeDown || busy} onClick={() => { void approve(); }}>
            Approve the session key
          </button>
        )}
        {status === "ready" && (
          <span className="ready-hall-actions">
            <button className="quiet-button" type="button" disabled={busy} onClick={() => { void drop(false); }}>Forget it on this browser</button>
            <button className="quiet-button" type="button" disabled={busy || nodeDown} onClick={() => { void drop(true); }}>Revoke it</button>
          </span>
        )}
      </div>
    </div>
  );
}
