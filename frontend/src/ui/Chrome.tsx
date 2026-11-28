import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { setSoundEnabled, useSound } from "../sound/sound";
import { Baton, useWorld } from "../worlds/context";

export type Seat = "a" | "b" | "spectator";

export function shortAddress(address: string): string {
  return `${address.slice(0, 8)}…${address.slice(-4)}`;
}

/**
 * The Relay Worlds mark: a seal cut down a wavy seam, like a torn ticket. Each player keeps a half,
 * and the light only burns where the halves meet. `lit` plays the halves closing and the flame catching.
 */
export function RelayMark({ size = 26, lit = false }: { size?: number; lit?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className={`relay-mark${lit ? " is-lit" : ""}`}>
      <path className="relay-half relay-half--a" d="M29.5 5.5C15.5 6 5 17.5 5 32s10.5 26 24.5 26.5c-2.6-4.3 1.8-8.4-.6-12.9-2.3-4.3 2.2-8.5-.2-12.9-2.3-4.3 2.4-8.4 0-12.8-2.3-4.4 2.1-8.6.8-14.4Z" fill="none" stroke="var(--frame)" strokeWidth="2.8" strokeLinejoin="round" />
      <path className="relay-half relay-half--b" d="M34.5 5.5C48.5 6 59 17.5 59 32s-10.5 26-24.5 26.5c2.6-4.3-1.8-8.4.6-12.9 2.3-4.3-2.2-8.5.2-12.9 2.3-4.3-2.4-8.4 0-12.8 2.3-4.4-2.1-8.6-.8-14.4Z" fill="none" stroke="var(--frame)" strokeWidth="2.8" strokeLinejoin="round" />
      <g className="relay-flame">
        <path d="M32 19c4.6 6.2 7.2 10.4 7.2 14.6A7.2 7.2 0 0 1 32 40.8a7.2 7.2 0 0 1-7.2-7.2c0-4.2 2.6-8.4 7.2-14.6Z" fill="var(--turn)" />
        <path d="M32 28.5c1.9 2.6 3 4.4 3 6.1a3 3 0 0 1-6 0c0-1.7 1.1-3.5 3-6.1Z" fill="var(--turn-hot)" />
      </g>
    </svg>
  );
}

/** The wordmark: "Relay" in engraved capitals, "Worlds" in the italic. */
export function Wordmark() {
  return <span className="wordmark"><span className="wordmark-sc">Relay</span> <em>Worlds</em></span>;
}

export type WalletView = { kind: "disconnected" } | { kind: "connected"; address: string; role: string; warnNetwork: boolean };

type WalletHandlers = {
  wallet: WalletView;
  onConnect?: () => void;
  onDisconnect?: () => void;
};

export function TopBar({ seat, runId, inWorld = false, showBaton = true, children, wallet, onConnect, onDisconnect }: { seat?: Seat; runId?: string; inWorld?: boolean; showBaton?: boolean; children?: ReactNode } & WalletHandlers) {
  const world = useWorld();
  const sound = useSound();
  const soundLabel = sound ? "Sound is on. Turn off sound" : "Sound is off. Turn on sound";
  return (
    <header className="topbar">
      <a className="brand" href="/" aria-label="Relay Worlds home">
        <RelayMark size={28} />
        <Wordmark />
      </a>
      {inWorld && (
        <a className="world-chip" href={`/w/${world.id}`} aria-label={`${world.name} world`}>
          <world.Mark size={18} />
          <span>{world.name}</span>
        </a>
      )}
      {runId && (
        <div className="topbar-run">
          {showBaton && <Baton seed={runId} size={14} state="idle" />}
          <span>RUN {runId.padStart(3, "0")}</span>
        </div>
      )}
      <div className="topbar-tools">
        <a className="topbar-link" href="/how-to-play" aria-current={window.location.pathname === "/how-to-play" ? "page" : undefined}>How to play</a>
        {children}
        <button type="button" className="icon-button" aria-pressed={sound} aria-label={soundLabel} title={soundLabel} onClick={() => setSoundEnabled(!sound)}>
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
            {sound ? <path d="M16 9a5 5 0 0 1 0 6M18.5 7a8 8 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /> : <path d="M17 9l4 6M21 9l-4 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
          </svg>
        </button>
        <WalletChip seat={seat} wallet={wallet} onConnect={onConnect} onDisconnect={onDisconnect} />
      </div>
    </header>
  );
}

export function WalletChip({ wallet, onConnect, onDisconnect }: { seat?: Seat } & WalletHandlers) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(timer);
  }, [copied]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (wallet.kind === "connected") {
    return (
      <div className="wallet-wrap" ref={wrapRef}>
        <button type="button" className="wallet-chip" aria-expanded={open} aria-haspopup="menu" onClick={() => setOpen((value) => !value)}>
          <span className={`wallet-dot ${wallet.warnNetwork ? "is-warn" : ""}`} title={wallet.warnNetwork ? "The wallet is on another network" : undefined} />
          <span className="mono">{shortAddress(wallet.address)}</span>
          <span className="wallet-role">{wallet.role}</span>
        </button>
        {open && (
          <div className="wallet-menu" role="menu">
            <button type="button" className="text-link wallet-exact" onClick={() => {
              try { void navigator.clipboard?.writeText(wallet.address).catch(() => undefined); } catch { /* the note still shows */ }
              setCopied(true);
            }}>{wallet.address}</button>
            <span aria-live="polite">{copied ? "Copied" : ""}</span>
            <button type="button" className="quiet-button" onClick={() => { setOpen(false); onDisconnect?.(); }}>Disconnect</button>
          </div>
        )}
      </div>
    );
  }

  return <button type="button" className="wallet-chip wallet-chip--connect" onClick={onConnect}>Connect wallet</button>;
}
