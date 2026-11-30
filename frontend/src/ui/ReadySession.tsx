// "Ready the hall" (or the rooms, or the hillside): the one wallet approval that lets this page
// sign a player's moves in one world. The chain decides whether the key works. This card only
// shows what the chain says about it.

import { useState } from "react";
import type { AppConfig } from "../config";
import { gnot, sessionTerms, type WorldSession, type ReadyOutcome } from "../session/useSession";
import type { SessionScope } from "../session/scope";
import type { TxSheet } from "./SigningSheet";

type Props = {
  config: AppConfig;
  scope: SessionScope;
  session: WorldSession;
  /** What happens without a key, such as "a slow approval can lose on time". */
  without?: string;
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
export function outcomeLine(outcome: ReadyOutcome, without = ""): string {
  switch (outcome.kind) {
    case "ready": return "";
    case "install": return "Install or unlock Adena to approve the key.";
    case "unsupported": return `This wallet can't approve a session key. You can still play with one wallet popup per move${without ? `, but ${without}` : ""}.`;
    case "rejected": return "The wallet declined the key. Nothing was sent.";
    case "failed": return outcome.message;
  }
}

export function ReadySession({ config, scope, session, without = "", nodeDown, onRegister, onForget, onSheet, onConnect }: Props) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function approve() {
    setNote("");
    let terms: { cap: string; fee: string };
    try {
      terms = await sessionTerms(config, scope);
    } catch (error) {
      setNote(error instanceof Error ? error.message : "The chain's gas price could not be read.");
      return;
    }
    onSheet({
      stage: "confirm",
      title: scope.title,
      facts: [["Allows", scope.allows], ["Lasts", "6 hours"], ["Spending cap", `${terms.cap}. Each move pays a ${terms.fee} fee plus the storage it writes`]],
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
      setNote(outcomeLine(outcome, without));
    } catch (error) {
      setNote(error instanceof Error ? error.message : "The key could not be registered.");
    } finally {
      setBusy(false);
    }
  }

  async function drop(revoke: boolean) {
    setBusy(true);
    try {
      setNote(outcomeLine(await onForget(revoke), without));
    } finally {
      setBusy(false);
    }
  }

  const { status } = session;
  const heading = status === "ready" ? scope.readyTitle : status === "waiting" || busy ? scope.busyTitle : status === "checking" ? "Checking the session key…" : scope.title;
  return (
    <div className="waiting-card ready-hall" aria-live="polite">
      <div>
        <b>{heading}</b>
        {status === "ready" && <p>This page signs your moves, with no popup, {untilLine(session.expiresAt)}. {gnot(session.capLeft)} of the cap is left{session.movesLeft >= 0 ? `, about ${session.movesLeft} more ${session.movesLeft === 1 ? "move" : "moves"} at what your moves have cost so far` : ""}.</p>}
        {(status === "none" || status === "error") && !busy && <p>Approve one session key in Adena. It lets this page sign {scope.reach} for six hours, with a capped amount for fees and storage. It cannot move your tokens or call anything else. Anyone who copies this browser's storage could {scope.risk} until it expires.</p>}
        {status === "expired" && <p>The key has expired. Approve a new one to keep playing without popups.</p>}
        {status === "spent" && <p>The key's spending cap is used up. Approve a new one to keep playing without popups.</p>}
        {status === "elsewhere" && <p>This key was approved for other realms. Approve a new one here.</p>}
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
