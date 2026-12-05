import { useEffect, useRef, useState } from "react";
import type { AppConfig } from "../config";
import type { Progress } from "../chain/progress";
import { isPackagePath } from "../config";
import { transactionLink } from "../gno";
import { clockLine, orchardFacts, readTiers, tierName, tierSummary, type TierRow } from "../chain/tiers";
import { floorAnchor, hexOf } from "../keys/anchor";
import { makeFloorKey, pairSecret } from "../keys/floorKey";
import { PlayerName } from "../ui/PlayerName";
import type { TxSheet } from "../ui/SigningSheet";
import { browserAdena, sendCall } from "../wallet/adena";
import { hasOutstanding, remember } from "../wallet/watch";
import { readSeat, seatCodeFromHash, seatLink, storedSeatCode, type SeatRow } from "../chain/seats";
import { QrCode } from "../ui/QrCode";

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
  const [seat, setSeat] = useState<SeatRow | null>(null);
  useEffect(() => {
    if (!isPackagePath(lobby)) return;
    const controller = new AbortController();
    readSeat(config, lobby, progress.runId, controller.signal)
      .then((row) => { if (!controller.signal.aborted) setSeat(row); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [config, lobby, progress.runId, progress.seats.b, progress.inviteDismissed]);
  const generation = useRef(0);
  const invited = address !== "" && address === progress.seats.b;
  const host = address !== "" && address === progress.seats.a;
  const openSeat = !!seat?.seatOpen && !progress.seats.b;
  // A coded seat's code arrives in the link's fragment. Player A's browser keeps its own copy.
  const linkCode = seatCodeFromHash(window.location.hash);
  const hostCode = host ? storedSeatCode(config, lobby, progress.runId) : "";
  const missingCode = host && openSeat && !!seat?.coded && !hostCode;
  const inviteUrl = openSeat
    ? seatLink(window.location.origin, worldId, progress.runId, seat?.coded ? hostCode : "")
    : window.location.origin + window.location.pathname;
  // The Duel's tiers carry a move clock. Its runs are always open, so there is no clue to split.
  const clocked = !!tier && tier.moveSeconds > 0;
  // An Orchard tier carries a hillside. Its runs are open too.
  const hillside = tier?.orchard ?? null;
  const terms: [string, string][] = clocked && tier
    ? [["Run", progress.runId], ["Clock", clockLine(tier)], ["You play", "Dusk, black, second"]]
    : hillside && tier
    ? [["Run", progress.runId], ...orchardFacts(tier, hillside, "b")]
    : [["Run", progress.runId], ["Clue", progress.split ? "Split" : "Open"]];

  async function prepare(kind: "accept" | "take" | "dismiss" | "withdraw" = "accept") {
    setProblem("");
    if (!address) { onConnect(); return; }
    if (!isPackagePath(lobby)) return;
    const joining = kind === "accept" || kind === "take";
    if (kind === "take" && seat?.coded && !linkCode) {
      setProblem("This seat needs the invite link from Player A.");
      return;
    }
    const mine = ++generation.current;
    let pub = "";
    let anchor = "";
    try {
      if (progress.split && joining) {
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
    const action = { accept: "AcceptRun", take: "TakeSeat", dismiss: "DismissInvite", withdraw: "WithdrawRun" }[kind];
    const title = { accept: "Accept the run", take: "Take seat B", dismiss: "Dismiss the invitation", withdraw: "Withdraw the invitation" }[kind];
    const args: Record<string, string> = kind === "take"
      ? { runID: progress.runId, code: seat?.coded ? linkCode : "", pub, anchor }
      : joining ? { runID: progress.runId, pub, anchor } : { runID: progress.runId };
    // The seat code stays out of the gnoweb form's URL. Whoever signs there pastes it from the link.
    const fallback = transactionLink(config, lobby, action, kind === "take" ? { ...args, code: "" } : args);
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
        remember(config, { hash: result.hash, kind: action === "AcceptRun" || action === "TakeSeat" ? "accept" : "move", action, worldId, target: lobby, address, runId: progress.runId });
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
        <Seat label="Player B" army={clocked ? "Dusk" : ""} address={progress.seats.b} yours={invited} open={openSeat} />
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
            <p>Everything is in plain sight: the hillside, both pouches and the whole almanac. The harvest after season {hillside.seasons} is your shared score{tier.budget ? ", and the block budget counts from acceptance" : ""}. One session key approval lets you plant with no popups. Without it, each planting is one approval in Adena.</p>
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
          <b>{progress.inviteDismissed
            ? seat?.withdrawn ? "Player A withdrew this invitation" : "The invitation was dismissed"
            : openSeat ? "Seat B is open" : "The invitation is open"}</b>
          {progress.inviteDismissed ? <p><a href="/runs">Open My runs</a></p> : host ? (
            <>
              <p>{openSeat
                ? seat?.coded ? "Send this link to the friend you want to play with. The first wallet to accept from it takes seat B." : "Anyone can take seat B from this world's page. You can also send the link."
                : <>Send this link to <PlayerName address={progress.seats.b} />. The invitation also shows up for that wallet as soon as it connects to Relay Worlds, on any page.</>}</p>
              {missingCode ? (
                <p>This browser does not hold the link for this seat. Withdraw it and post a new one to get a link.</p>
              ) : (
                <ShareLink url={inviteUrl} />
              )}
              {problem && <p className="field-error" role="alert">{problem}</p>}
              <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => { void prepare("withdraw"); }}>Withdraw the invitation</button>
            </>
          ) : openSeat ? (
            !address ? (
              <button className="flame-button" onClick={onConnect}>Connect a wallet to take seat B</button>
            ) : seat?.coded && !linkCode ? (
              <p>This seat is for a friend of Player A. Open the invite link they sent you.</p>
            ) : (
              <>
                <p>Take seat B with your wallet and the run opens for both of you. The form is there if you would rather sign outside this page.</p>
                {problem && <p className="field-error" role="alert">{problem}</p>}
                <button className="flame-button" type="button" disabled={nodeDown} onClick={() => { generation.current += 1; onSheet(null); void prepare("take"); }}>
                  Take seat B
                </button>
              </>
            )
          ) : invited ? (
            <>
              <p>Accept it with your wallet. The form is there if you would rather sign outside this page.</p>
              {problem && <p className="field-error" role="alert">{problem}</p>}
              <button className="flame-button" type="button" disabled={nodeDown} onClick={() => { generation.current += 1; onSheet(null); void prepare(); }}>
                Accept the run
              </button>
              <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => { void prepare("dismiss"); }}>Dismiss invite</button>
            </>
          ) : !address ? (
            <>
              <p>Connect your wallet. If you wrote this invitation, you get its link to share. If you are <PlayerName address={progress.seats.b} />, you can accept it.</p>
              <button className="flame-button" onClick={onConnect}>Connect wallet</button>
            </>
          ) : (
            <p>This invitation is for <PlayerName address={progress.seats.b} />. Switch Adena to that wallet to accept it.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function ShareLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(false);
  const [qr, setQr] = useState(false);
  const canShare = typeof navigator.share === "function";
  return (
    <>
      <div className="share-actions">
        <button className="flame-button" type="button" onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
          } catch {
            setShown(true);
          }
        }}>Copy invite link</button>
        {canShare && <button className="quiet-button" type="button" onClick={() => { void navigator.share({ title: "Relay Worlds", text: "Play a run with me.", url }).catch(() => undefined); }}>Share…</button>}
        <button className="quiet-button" type="button" onClick={() => setShown(true)}>Show link</button>
        <button className="quiet-button" type="button" aria-expanded={qr} onClick={() => setQr((open) => !open)}>{qr ? "Hide QR code" : "QR code"}</button>
      </div>
      {copied && <p role="status">Invite link copied.</p>}
      {shown && <label className="field">Invite link<input readOnly value={url} onFocus={(event) => event.target.select()} /></label>}
      {qr && (
        <figure className="share-qr">
          <QrCode text={url} label="QR code of the invite link" />
          <figcaption>Scan it with your partner's phone. The seat code travels with it.</figcaption>
        </figure>
      )}
    </>
  );
}

function Seat({ label, army, address, yours, open = false }: { label: string; army: string; address: string; yours: boolean; open?: boolean }) {
  return (
    <div className={yours ? "invite-seat is-you" : "invite-seat"}>
      <span className="seat-avatar" aria-hidden="true">{label.slice(-1)}</span>
      <b>{label}</b>
      {army && <small>{army}</small>}
      {address ? <small><PlayerName address={address} /></small> : <small>{open ? "Open seat" : "Waiting"}</small>}
    </div>
  );
}
