import { useEffect, useRef, useState } from "react";
import type { AppConfig } from "../config";
import { useConfig } from "../configContext";
import { tierName } from "../chain/tiers";
import { inviteHref, inviteKey, markInvitesSeen, seenInvites, useInvites, type Invite } from "../wallet/invites";
import { PlayerName } from "./PlayerName";

/** The connected wallet's pending invitations: a count in the top bar, and a notice for each new one. */
export function InviteBell({ address }: { address: string }) {
  const config = useConfig();
  if (!config || !address) return null;
  return <Bell config={config} address={address} />;
}

function Bell({ config, address }: { config: AppConfig; address: string }) {
  const invites = useInvites(config, address);
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => seenInvites(config, address));
  const wrapRef = useRef<HTMLDivElement>(null);
  const here = window.location.pathname.replace(/\/+$/, "");

  useEffect(() => { setSeen(seenInvites(config, address)); }, [config, address]);

  // The invitation's own page is the notice; landing there counts as seeing it.
  useEffect(() => {
    const current = invites.filter((invite) => inviteHref(invite) === here).map(inviteKey);
    if (current.length && current.some((key) => !seen.has(key))) {
      markInvitesSeen(config, address, current);
      setSeen(seenInvites(config, address));
    }
  }, [invites, here, seen, config, address]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => { if (!wrapRef.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open]);

  if (invites.length === 0) return null;
  const fresh = invites.filter((invite) => !seen.has(inviteKey(invite)) && inviteHref(invite) !== here);
  const dismiss = (list: Invite[]) => {
    markInvitesSeen(config, address, list.map(inviteKey));
    setSeen(seenInvites(config, address));
  };

  return (
    <>
      <div className="invite-wrap" ref={wrapRef}>
        <button
          type="button"
          className="invite-bell"
          aria-expanded={open}
          aria-haspopup="true"
          aria-label={`${invites.length} pending invitation${invites.length === 1 ? "" : "s"}`}
          onClick={() => { setOpen((value) => !value); dismiss(invites); }}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 6h16v12H4z M4 7l8 6 8-6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" /></svg>
          <span className="invite-count">{invites.length}</span>
        </button>
        {open && (
          <div className="invite-menu" role="dialog" aria-label="Pending invitations">
            <b>Invitations for you</b>
            <ul>
              {invites.map((invite) => (
                <li key={inviteKey(invite)}>
                  <a href={inviteHref(invite)}>
                    <span className="invite-line"><InviteFrom invite={invite} /> invited you to <em>{invite.worldName}</em></span>
                    <small>Run {invite.id.padStart(3, "0")} · {tierName(invite.tier)}</small>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {fresh[0] && (
        <aside className="invite-toast" role="status" aria-live="polite">
          <span className="invite-toast-kicker">New invitation</span>
          <p><InviteFrom invite={fresh[0]} /> invited you to <em>{fresh[0].worldName}</em>{fresh.length > 1 ? `, and ${fresh.length - 1} more` : ""}.</p>
          <div className="invite-toast-actions">
            <a className="flame-button" href={inviteHref(fresh[0])} onClick={() => dismiss([fresh[0]!])}>Open the invitation</a>
            <button type="button" className="quiet-button" onClick={() => dismiss(fresh)}>Later</button>
          </div>
        </aside>
      )}
    </>
  );
}

function InviteFrom({ invite }: { invite: Invite }) {
  return invite.from ? <b><PlayerName address={invite.from} /></b> : <b>A player</b>;
}

