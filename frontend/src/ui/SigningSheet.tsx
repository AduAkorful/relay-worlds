import { useEffect, useRef, useState } from "react";
import type { AccountSheet } from "../wallet/account";
import { actionLabel } from "../wallet/actions";
import { cue, effect } from "../sound/sound";

export type TxSheet =
  | { stage: "confirm"; title: string; facts: [string, string][]; busy: boolean; fallback: string; onSign: () => void; signLabel?: string }
  | { stage: "broadcast"; hash: string; txUrl: string; action: string }
  | { stage: "unknown"; hash: string; txUrl: string; action: string; onResume: () => void }
  | { stage: "confirmed"; title: string; detail: string; link?: [string, string] }
  | { stage: "rejected" }
  | { stage: "failed"; message: string; fallback: string };

type SheetProps = {
  chainId: string;
  account: AccountSheet | null;
  tx: TxSheet | null;
  onDismiss: () => void;
  onSwitch: () => void;
};

export function SigningSheet({ chainId, account, tx, onDismiss, onSwitch }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [hiddenHash, setHiddenHash] = useState("");
  const tracked = tx?.stage === "broadcast" || tx?.stage === "unknown" ? tx : null;
  const hidden = Boolean(!account && tracked && hiddenHash === tracked.hash);
  const open = Boolean(account ?? tx) && !hidden;
  const lastStage = useRef(tx?.stage ?? "");
  useEffect(() => {
    const stage = tx?.stage ?? "";
    if (stage === lastStage.current) return;
    lastStage.current = stage;
    if (stage === "broadcast") effect("quill");
    else if (stage === "confirmed") effect("seal");
    else if (stage === "rejected" || stage === "failed") cue("refuse");
  }, [tx?.stage]);

  useEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, [open]);

  function dismiss() {
    if (!account && tracked) setHiddenHash(tracked.hash);
    else onDismiss();
  }

  return (
    <>
      {hidden && <button className="quiet-button transaction-status" onClick={() => setHiddenHash("")}>{tracked ? actionLabel(tracked.action) : ""} · Check transaction</button>}
      <dialog className="signing-sheet" aria-labelledby="sheet-title" ref={ref} onCancel={(event) => { event.preventDefault(); dismiss(); }}>
        {account ? <AccountBody chainId={chainId} sheet={account} onSwitch={onSwitch} onDismiss={dismiss} /> : tx && <TxBody sheet={tx} onDismiss={dismiss} />}
      </dialog>
    </>
  );
}

function AccountBody({ chainId, sheet, onSwitch, onDismiss }: { chainId: string; sheet: AccountSheet; onSwitch: () => void; onDismiss: () => void }) {
  if (sheet.stage === "install") {
    return (
      <>
        <h2 id="sheet-title" className="sheet-title">Install Adena</h2>
        <p><a href="https://adena.app/">Get the Adena browser extension</a>, then connect it here.</p>
        <div className="sheet-actions"><button className="quiet-button" type="button" onClick={onDismiss}>Close</button></div>
      </>
    );
  }
  if (sheet.stage === "locked") {
    return (
      <>
        <h2 id="sheet-title" className="sheet-title">Adena is locked</h2>
        <p>Unlock Adena, then try again.</p>
        <div className="sheet-actions"><button className="quiet-button" type="button" onClick={onDismiss}>Close</button></div>
      </>
    );
  }
  if (sheet.stage === "rejected") {
    return (
      <>
        <h2 id="sheet-title" className="sheet-title">Not connected</h2>
        <p>Adena didn't send that.</p>
        <div className="sheet-actions"><button className="quiet-button" type="button" onClick={onDismiss}>Close</button></div>
      </>
    );
  }
  if (sheet.stage === "wrongNetwork") {
    return (
      <>
        <h2 id="sheet-title" className="sheet-title">Wrong network</h2>
        <p>Adena is on {sheet.actual || "another network"}. This app is on {chainId}.</p>
        <div className="sheet-actions">
          <button className="quiet-button" type="button" onClick={onDismiss}>Close</button>
          <button className="flame-button" type="button" onClick={onSwitch}>Switch network</button>
        </div>
      </>
    );
  }
  if (sheet.stage === "noAccount") {
    return (
      <>
        <h2 id="sheet-title" className="sheet-title">No account</h2>
        <p>Adena has no account on this network.</p>
        <div className="sheet-actions"><button className="quiet-button" type="button" onClick={onDismiss}>Close</button></div>
      </>
    );
  }
  return (
    <>
      <h2 id="sheet-title" className="sheet-title">Adena couldn't connect</h2>
      <p>{sheet.message}</p>
      <div className="sheet-actions"><button className="quiet-button" type="button" onClick={onDismiss}>Close</button></div>
    </>
  );
}

function TxBody({ sheet, onDismiss }: { sheet: TxSheet; onDismiss: () => void }) {
  if (sheet.stage === "confirm") {
    return (
      <>
        <h2 id="sheet-title" className="sheet-title">{sheet.title}</h2>
        <dl className="sheet-facts">
          {sheet.facts.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd className="sheet-path">{value}</dd></div>
          ))}
        </dl>
        <div className="sheet-foot">
          {!sheet.busy && sheet.fallback && <a className="quiet-button" href={sheet.fallback}>Open the form instead</a>}
          <div className="sheet-actions">
            <button className="quiet-button" type="button" onClick={onDismiss} disabled={sheet.busy}>Cancel</button>
            <button className="flame-button" type="button" onClick={sheet.onSign} disabled={sheet.busy}>{sheet.busy ? "Waiting for Adena…" : sheet.signLabel ?? "Sign with Adena"}</button>
          </div>
        </div>
      </>
    );
  }
  if (sheet.stage === "broadcast" || sheet.stage === "unknown") {
    return (
      <>
        <h2 id="sheet-title" className="sheet-title">{sheet.stage === "unknown" ? "Confirmation unknown" : "Sent"}</h2>
        <p>{actionLabel(sheet.action)} · {sheet.stage === "unknown" ? "The node has not returned a receipt." : "Waiting for the chain."}</p>
        {sheet.txUrl
          ? <a className="sheet-path" href={sheet.txUrl}>{sheet.hash}</a>
          : <p className="sheet-path">{sheet.hash}</p>}
        <div className="sheet-actions">
          <button className="quiet-button" onClick={onDismiss}>Close</button>
          {sheet.stage === "unknown" && <button className="flame-button" onClick={sheet.onResume}>Resume checking</button>}
        </div>
      </>
    );
  }
  if (sheet.stage === "confirmed") {
    return (
      <>
        <h2 id="sheet-title" className="sheet-title">{sheet.title}</h2>
        <p>{sheet.detail}</p>
        <div className="sheet-actions">
          <button className="quiet-button" onClick={onDismiss}>Close</button>
          {sheet.link && <a className="flame-button" href={sheet.link[0]}>{sheet.link[1]}</a>}
        </div>
      </>
    );
  }
  if (sheet.stage === "rejected") {
    return (
      <>
        <h2 id="sheet-title" className="sheet-title">Not sent</h2>
        <p>Adena didn't send that.</p>
        <div className="sheet-actions"><button className="quiet-button" type="button" onClick={onDismiss}>Close</button></div>
      </>
    );
  }
  return (
    <>
      <h2 id="sheet-title" className="sheet-title">The chain refused it</h2>
      <p>{sheet.message}</p>
      <div className="sheet-foot">
        {sheet.fallback && <a className="quiet-button" href={sheet.fallback}>Open the form instead</a>}
        <button className="quiet-button" type="button" onClick={onDismiss}>Close</button>
      </div>
    </>
  );
}
