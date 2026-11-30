import { useEffect, useRef, useState } from "react";
import type { AppConfig } from "../config";
import type { Progress } from "../chain/progress";
import { isPackagePath } from "../config";
import { transactionLink } from "../gno";
import { clockLine, orchardFacts, readTiers, tierSummary, type TierRow } from "../chain/tiers";
import { floorAnchor, hexOf } from "../keys/anchor";
import { makeFloorKey, pairSecret } from "../keys/floorKey";
import { shortAddress } from "../ui/Chrome";
import type { TxSheet } from "../ui/SigningSheet";
import { browserAdena, sendCall } from "../wallet/adena";
import { hasOutstanding, remember } from "../wallet/watch";

export function AcceptRun({ config, worldId, lobby, progress, address, nodeDown, onConnect, onSheet }: {
  config: AppConfig;
  worldId: string;
  lobby: string;
  progress: Progress;
  address: string;
  nodeDown: boolean;
  onConnect: () => void;
  onSheet: (sheet: TxSheet | null) => void;
}) {
  const canSign = useRef(!nodeDown);
  canSign.current = !nodeDown;
  const [copied, setCopied] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [problem, setProblem] = useState("");
  const [tier, setTier] = useState<TierRow | null>(null);
  useEffect(() => {
    if (!isPackagePath(lobby)) return;
    const controller = new AbortController();
    readTiers(config, lobby, controller.signal)
      .then((rows) => { if (!controller.signal.aborted) setTier(rows.find((row) => row.id === progress.tier) ?? null); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [config, lobby, progress.tier]);
  const generation = useRef(0);
  const invited = address !== "" && address === progress.seats.b;
  const inviteUrl = window.location.origin + window.location.pathname;
  // The Duel's tiers carry a move clock. Its runs are always open, so there is no clue to split.
  const clocked = !!tier && tier.moveSeconds > 0;
  // An Orchard tier carries a hillside. Its runs are open too.
  const hillside = tier?.orchard ?? null;
  const terms: [string, string][] = clocked && tier
    ? [["Run", progress.runId], ["Clock", clockLine(tier)], ["You play", "Dusk, black, second"]]
    : hillside && tier
    ? [["Run", progress.runId], ...orchardFacts(tier, hillside, "b")]
    : [["Run", progress.runId], ["Clue", progress.split ? "Split" : "Open"]];

  async function prepare(dismiss = false) {
    setProblem("");
    if (!address) { onConnect(); return; }
    if (!isPackagePath(lobby)) return;
    const mine = ++generation.current;
    let pub = "";
    let anchor = "";
    try {
      if (progress.split && !dismiss) {
        if (!progress.keys.pubA) throw new Error("The invitation has no key yet.");
        if (progress.floors.length < 1) throw new Error("This run has no floors yet.");
        pub = (await makeFloorKey()).publicHex;
        const secret = await pairSecret(pub, progress.keys.pubA);
        anchor = hexOf(await floorAnchor(secret, BigInt(progress.runId), progress.floors.length));
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "This browser can't keep a floor key.");
      return;
    }
    if (generation.current !== mine) return;
    const args: Record<string, string> = dismiss ? { runID: progress.runId } : { runID: progress.runId, pub, anchor };
    const action = dismiss ? "DismissInvite" : "AcceptRun";
    const title = dismiss ? "Dismiss the invitation" : "Accept the run";
    const fallback = transactionLink(config, lobby, action, args);
    onSheet({
      stage: "confirm",
      title,
      facts: terms,
      busy: false,
      fallback,
      onSign: () => { void sign(mine, action, title, Object.values(args), fallback); },
    });
  }

  async function sign(mine: number, action: string, title: string, args: string[], fallback: string) {
    if (generation.current !== mine || !canSign.current) { onSheet(null); return; }
    if (hasOutstanding(config, address, lobby, progress.runId, action)) {
      onSheet(null);
      setProblem("This invitation already has a transaction awaiting confirmation.");
      return;
    }
    const client = browserAdena();
    if (!client) { onConnect(); return; }
    onSheet({ stage: "confirm", title, facts: terms, busy: true, fallback, onSign: () => undefined });
    try {
      const result = await sendCall(client, config.chainId, address, lobby, action, args);
      if (result.kind === "sent") {
        remember(config, { hash: result.hash, kind: action === "AcceptRun" ? "accept" : "move", action, worldId, target: lobby, address, runId: progress.runId });
        if (generation.current === mine) onSheet(null);
        return;
      }
      if (generation.current !== mine) return;
      if (result.kind === "rejected") { onSheet({ stage: "rejected" }); return; }
      onSheet({ stage: "failed", message: result.kind === "failed" ? result.message : "Adena could not sign.", fallback });
    } catch (error) {
      if (generation.current !== mine) return;
      onSheet({ stage: "failed", message: error instanceof Error ? error.message : "Adena could not sign.", fallback });
    }
  }

  return (
    <div className="invite-stage">
      <div className="invite-table">
        <Seat label="Player A" army={clocked ? "Dawn" : ""} address={progress.seats.a} yours={address !== "" && address === progress.seats.a} />
        <div className="invite-facts">
          <span className="eyebrow">{tierName(progress.tier)}</span>
          <b>{clocked && tier ? `${tier.moveSeconds} s a move` : hillside ? `${hillside.mounds} mounds` : progress.split ? "Split" : "Open"}</b>
        </div>
        <Seat label="Player B" army={clocked ? "Dusk" : ""} address={progress.seats.b} yours={invited} />
      </div>
      <div className="invite-terms">
        {tier && <p>{tierSummary(tier)}</p>}
        {clocked ? (
          <>
            <p>Player A leads the Dawn army, white, and moves first. Player B leads the Dusk army, black. A move after the grace is refused, and the waiting player may claim the game on time.</p>
            <p>After you accept, each of you readies the hall with one wallet approval, so your moves need no popup. The first move's clock starts when the acceptance lands.</p>
          </>
        ) : hillside && tier ? (
          <>
            <p>You share one hillside. Player A plants first in odd seasons and Player B in even seasons. Each of you plants one tree a season from your own pouch, and the season's weather strikes once you both have.</p>
            <p>Everything is in plain sight: the hillside, both pouches and the whole almanac. The harvest after season {hillside.seasons} is your shared score{tier.budget ? ", and the block budget counts from acceptance" : ""}. Each planting is one approval in Adena.</p>
          </>
        ) : (
          <>
            <p>{progress.split
              ? "Split: each of you sees half of every clue, so keep talking while you play. Keep this browser; it holds your half."
              : "Open: you both see every clue. Each room still accepts only one of you."}</p>
            <p>The seats swap rooms every floor. Between floors, either of you can propose a bank, and the other confirms it.</p>
          </>
        )}
      </div>
      <div className="waiting-card">
        <div>
          <b>{progress.inviteDismissed ? "The invitation was dismissed" : "The invitation is open"}</b>
          {progress.inviteDismissed ? <p><a href="/runs">Open My runs</a></p> : invited ? (
            <>
              <p>Accept it with your wallet. The form is there if you would rather sign outside this page.</p>
              {problem && <p className="field-error" role="alert">{problem}</p>}
              <button className="flame-button" type="button" disabled={nodeDown} onClick={() => { generation.current += 1; onSheet(null); void prepare(); }}>
                Accept the run
              </button>
              <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => { void prepare(true); }}>Dismiss invite</button>
            </>
          ) : address === progress.seats.a ? (
            <>
              <p>Send the invitation to Player B.</p>
              <button className="flame-button" onClick={async () => {
                try {
                  await navigator.clipboard.writeText(inviteUrl);
                  setCopied(true);
                } catch {
                  setShowInvite(true);
                }
              }}>Copy invite</button>
              {copied && <p role="status">Invitation copied.</p>}
              {showInvite && <label className="field">Invitation link<input readOnly value={inviteUrl} onFocus={(event) => event.target.select()} /></label>}
              {problem && <p role="alert">{problem}</p>}
            </>
          ) : !address ? (
            <button className="flame-button" onClick={onConnect}>Connect the invited wallet</button>
          ) : (
            <p>Player B accepts from the invited wallet.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function Seat({ label, army, address, yours }: { label: string; army: string; address: string; yours: boolean }) {
  return (
    <div className={yours ? "invite-seat is-you" : "invite-seat"}>
      <span className="seat-avatar" aria-hidden="true">{label.slice(-1)}</span>
      <b>{label}</b>
      {army && <small>{army}</small>}
      {address ? <small><abbr className="mono" title={address}>{shortAddress(address)}</abbr></small> : <small>Waiting</small>}
    </div>
  );
}

function tierName(id: string): string {
  return id ? id.charAt(0).toUpperCase() + id.slice(1) : "Tier";
}
