import { useEffect, useState } from "react";
import { Epigraph, platformEpigraphs } from "../ui/Epigraph";
import type { FormEvent } from "react";
import type { AppConfig } from "../config";
import { TopBar } from "../ui/Chrome";
import { SigningSheet } from "../ui/SigningSheet";
import { useAccount } from "../wallet/account";
import { WorldScope } from "../worlds/context";
import type { World } from "../worlds/types";
import { parseRejoin } from "./rejoin";

export function MissingRunPage({ config, world, runId, malformed }: {
  config: AppConfig;
  world: World;
  runId?: string;
  malformed?: boolean;
}) {
  const account = useAccount(config);
  const [value, setValue] = useState("");
  const [invalid, setInvalid] = useState(false);
  useEffect(() => { document.title = `Run not found · ${world.name}`; }, [world.name]);

  function rejoin(event: FormEvent) {
    event.preventDefault();
    const parsed = parseRejoin(value, world.id);
    if (!parsed) {
      setInvalid(true);
      return;
    }
    window.location.assign(`/w/${parsed.worldId}/run/${parsed.runId}`);
  }

  return (
    <WorldScope world={world} className="app-shell">
      <TopBar seat="spectator" inWorld wallet={account.wallet} onConnect={account.connect} onDisconnect={account.disconnect} />
      <SigningSheet chainId={config.chainId} account={account.sheet} tx={null} onDismiss={account.dismiss} onSwitch={account.useNetwork} />
      <main className="plain-main">
        <h1 className="hero-title">
          {malformed || !runId ? "That run link isn't complete." : `There's no run ${runId} in ${world.name}.`}
        </h1>
        <Epigraph line={platformEpigraphs.missingRun} />
        <p>Check the link, or open a run by number</p>
        <form className="hub-rejoin" onSubmit={rejoin}>
          <label className="field field--inline">
            <span>Run number</span>
            <input
              value={value}
              placeholder="12, or a run link"
              aria-invalid={invalid || undefined}
              onChange={(event) => { setValue(event.target.value); setInvalid(false); }}
            />
            <button className="quiet-button" type="submit">Open →</button>
          </label>
          {invalid && <p className="field-error" role="alert">That isn't a run link or number.</p>}
        </form>
        <p><a href={`/w/${world.id}`}>Back to {world.name}</a></p>
      </main>
    </WorldScope>
  );
}
