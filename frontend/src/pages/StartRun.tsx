import { useEffect, useRef, useState } from "react";
import type { AppConfig } from "../config";
import { isPackagePath } from "../config";
import { isAccountAddress, transactionLink } from "../gno";
import { clockLine, isOpenTier, orchardFacts, readTiers, type TierRow, tierLabel, tierSummary } from "../chain/tiers";
import { makeFloorKey } from "../keys/floorKey";
import { makeSeatCode, seatHash } from "../chain/seats";
import { nodePauseHint } from "../chain/health";
import { SigningSheet, type TxSheet } from "../ui/SigningSheet";
import { useAccount } from "../wallet/account";
import { browserAdena, sendCall, type WalletProblem } from "../wallet/adena";
import { dismissTx, hasOutstanding, remember, usePending } from "../wallet/watch";

export function StartRun({ config, worldId, lobby, retired, nodeDown }: {
  config: AppConfig;
  worldId: string;
  lobby: string;
  retired: boolean;
  nodeDown: boolean;
}) {
  const account = useAccount(config);
  const address = account.wallet.kind === "connected" ? account.wallet.address : "";
  const pending = usePending(config, address);
  const [tiers, setTiers] = useState<TierRow[]>([]);
  const [tierId, setTierId] = useState("");
  const [split, setSplit] = useState(true);
  const [invited, setInvited] = useState("");
  // Who takes seat B: a friend with the link, anyone who finds the open seat, or a wallet named here.
  const [partner, setPartner] = useState<"link" | "anyone" | "named">("link");
  const [problem, setProblem] = useState("");
  const [local, setLocal] = useState<TxSheet | null>(null);
  const generation = useRef(0);
  const canSign = useRef(!nodeDown && !retired);
  canSign.current = !nodeDown && !retired;

  useEffect(() => {
    if (retired || !isPackagePath(lobby)) return;
    const controller = new AbortController();
    void readTiers(config, lobby, controller.signal).then((rows) => {
      setTiers(rows);
      setTierId(rows[0]?.id ?? "");
      setSplit(rows[0]?.splitDefault ?? false);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setProblem(error instanceof Error ? error.message : "The tier table could not be read.");
    });
    return () => controller.abort();
  }, [config, lobby, retired]);

  const tier = tiers.find((row) => row.id === tierId) ?? null;
  // A clocked world (the Duel) and a hillside (Orchard) are always open: both players see everything.
  const clocked = !!tier && tier.moveSeconds > 0;
  const hillside = tier?.orchard ?? null;
  const open = !!tier && isOpenTier(tier);

  function chooseTier(id: string) {
    const next = tiers.find((row) => row.id === id);
    setTierId(id);
    if (next) setSplit(next.splitLocked ? true : next.splitDefault);
  }

  async function prepare() {
    setProblem("");
    if (!tier || !isPackagePath(lobby)) return;
    const named = partner === "named";
    if (named && !isAccountAddress(invited)) { setProblem("Invite a valid wallet."); return; }
    if (named && account.wallet.kind === "connected" && invited === account.wallet.address) {
      setProblem("Invite a valid wallet different from your own.");
      return;
    }
    if (account.wallet.kind !== "connected") { account.connect(); return; }
    const splitRun = split && !open;
    if (splitRun && !crypto.subtle?.generateKey) {
      setProblem(tier.splitLocked
        ? "This browser can't keep a floor key, and this tier keeps the clue split."
        : "This browser can't keep a floor key. Leave the clue open to start from the form.");
      return;
    }
    const mine = ++generation.current;
    let pub = "";
    let code = "";
    let hash = "";
    try {
      if (splitRun) pub = (await makeFloorKey()).publicHex;
      if (partner === "link") {
        code = makeSeatCode();
        hash = await seatHash(code);
      }
    } catch (error) {
      setProblem(error instanceof Error ? error.message : "This browser can't keep a floor key.");
      return;
    }
    if (generation.current !== mine) return;
    const action = named ? "CreateRun" : "PostSeat";
    const args: Record<string, string> = named
      ? { invited, tierID: tier.id, split: splitRun ? "true" : "false", stake: "0", pub }
      : { tierID: tier.id, split: splitRun ? "true" : "false", stake: "0", pub, seatHash: hash };
    const fallback = transactionLink(config, lobby, action, args);
    const seatB: [string, string] = named ? ["Invited", invited] : ["Seat B", partner === "link" ? "A friend with your link" : "Anyone, listed on this page"];
    setLocal({
      stage: "confirm",
      title: "Sign the invitation",
      facts: clocked
        ? [seatB, ["Tier", tierLabel(tier)], ["Clock", clockLine(tier)], ["You play", "Dawn, white, first"], ["Stake", "0"]]
        : hillside
        ? [seatB, ["Tier", tierLabel(tier)], ...orchardFacts(tier, hillside, "a"), ["Stake", "0"]]
        : [seatB, ["Tier", tierLabel(tier)], ["Clue", splitRun ? "Split" : "Open"], ["Stake", "0"]],
      busy: false,
      fallback,
      onSign: () => { void sign(mine, account.wallet.kind === "connected" ? account.wallet.address : "", action, args, code, fallback); },
    });
  }

  async function sign(mine: number, caller: string, action: string, args: Record<string, string>, code: string, fallback: string) {
    if (generation.current !== mine || !caller) return;
    if (!canSign.current) { setLocal(null); return; }
    if (hasOutstanding(config, caller, lobby, "", action)) {
      setLocal(null);
      setProblem("An invitation is still awaiting confirmation. Check its transaction before sending another.");
      return;
    }
    const client = browserAdena();
    if (!client) { account.connect(); return; }
    setLocal((current) => current?.stage === "confirm" ? { ...current, busy: true } : current);
    let result: Awaited<ReturnType<typeof sendCall>>;
    try {
      result = await sendCall(client, config.chainId, caller, lobby, action, action === "CreateRun"
        ? [args.invited, args.tierID, args.split, args.stake, args.pub]
        : [args.tierID, args.split, args.stake, args.pub, args.seatHash]);
    } catch (error) {
      if (generation.current !== mine) return;
      setLocal({ stage: "failed", message: error instanceof Error ? error.message : "Adena could not sign.", fallback });
      return;
    }
    if (result.kind === "sent") {
      remember(config, { hash: result.hash, kind: "create", action, worldId, target: lobby, address: caller, invited: args.invited ?? "", runId: "", ...(code ? { seatCode: code } : {}) });
      if (generation.current === mine) setLocal(null);
      return;
    }
    if (generation.current !== mine) return;
    setLocal(sheetFor(result, fallback));
  }

  const tx = local ?? (account.sheet ? null : pending);
  const sheet = (
    <SigningSheet
      chainId={config.chainId}
      account={account.sheet}
      tx={tx}
      onDismiss={() => { generation.current += 1; setLocal(null); account.dismiss(); if (!local && !account.sheet) dismissTx(config, address); }}
      onSwitch={account.useNetwork}
    />
  );

  if (retired) {
    return (
      <>
        <p className="field-hint" role="status">This world is retired in the app. Existing runs and direct realm calls remain available.</p>
        {sheet}
      </>
    );
  }

  return (
    <>
      <fieldset className="field partner-choice">
        <legend>Who plays with you</legend>
        <div className="segmented" role="radiogroup" aria-label="Who plays with you">
          {([["link", "A friend, by link"], ["anyone", "Anyone"], ["named", "A wallet I name"]] as const).map(([value, label]) => (
            <button key={value} type="button" role="radio" aria-checked={partner === value} onClick={() => { setPartner(value); setProblem(""); }}>{label}</button>
          ))}
        </div>
        <small className="field-hint">{partner === "link"
          ? "You get a link to send. The first wallet that opens it and accepts plays seat B."
          : partner === "anyone"
          ? "The seat is listed on this page. The first wallet that takes it plays with you."
          : "Only the wallet you name can accept."}</small>
      </fieldset>
      {partner === "named" && <label className="field">
        <span>Invite</span>
        <input value={invited} autoComplete="off" spellCheck={false} aria-label="Invited wallet" onChange={(event) => { setInvited(event.target.value.trim()); setProblem(""); }} />
      </label>}
      <label className="field">
        <span>Tier</span>
        <select aria-label="Tier" value={tierId} onChange={(event) => chooseTier(event.target.value)}>
          {tiers.map((row) => <option key={row.id} value={row.id}>{tierLabel(row)}</option>)}
        </select>
      </label>
      {!open && <label className="check-line">
        <input
          type="checkbox"
          checked={tier ? (tier.splitLocked ? true : split) : split}
          disabled={!tier || tier.splitLocked}
          onChange={(event) => setSplit(event.target.checked)}
        />
        <span>Split the clue</span>
      </label>}
      {tier && (clocked
        ? <p className="field-hint">{tierSummary(tier)} You play Dawn. Your partner plays Dusk.</p>
        : hillside
        ? <p className="field-hint">{tierSummary(tier)} You plant first in odd seasons, your partner in even seasons. Everything is in plain sight.</p>
        : <p className="field-hint">
          {tierSummary(tier)}{" "}
          {tier.splitLocked ? "Split is required. " : ""}Both players agree to bank cleared floors.
        </p>)}
      {problem && <p className="field-error" role="alert">{problem}</p>}
      <button className="flame-button" type="button" disabled={nodeDown || !tier} title={nodeDown ? nodePauseHint : undefined} onClick={() => { void prepare(); }}>
        Sign the invitation
      </button>
      {sheet}
    </>
  );
}

function sheetFor(result: WalletProblem, fallback: string): TxSheet {
  if (result.kind === "rejected") return { stage: "rejected" };
  if (result.kind === "failed") return { stage: "failed", message: result.message, fallback };
  if (result.kind === "locked") return { stage: "failed", message: "Adena is locked. Unlock it, then try again.", fallback };
  return { stage: "failed", message: "Adena could not sign.", fallback };
}
