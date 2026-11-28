import type { ReactNode, RefObject } from "react";
import type { BatonState, World } from "../worlds/types";
import { Baton, WorldScope } from "../worlds/context";
import { TopBar } from "./Chrome";
import type { Seat, WalletView } from "./Chrome";
import { Rail } from "./Rail";
import type { Holder, ProofEntry, RoomKey } from "./Rail";

type Props = {
  world: World;
  seat: Seat;
  current: RoomKey | "complete";
  holder: Holder;
  flame?: BatonState;
  inFlight?: boolean;
  overlay?: ReactNode;
  runId: string;
  log?: ProofEntry[];
  players: { a: string; b: string };
  wallet?: WalletView;
  onConnect?: () => void;
  onDisconnect?: () => void;
  railNote?: string;
  notice?: ReactNode;
  dimmed?: boolean;
  floorLine?: string;
  ended?: boolean;
  shellRef?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
};

export function RunLayout({ world, seat, current, holder, flame, inFlight, overlay, runId, log, players, wallet = { kind: "disconnected" }, onConnect, onDisconnect, railNote, notice, dimmed = false, floorLine, ended, shellRef, children }: Props) {
  return (
    <WorldScope world={world} className="app-shell run-shell">
      <div className="run-stage" ref={shellRef}>
        <Flyer seed={runId} />
        <TopBar seat={seat} runId={runId} inWorld wallet={wallet} onConnect={onConnect} onDisconnect={onDisconnect} />
        {notice}
        <main className={`run-layout ${dimmed ? "is-stale" : ""}`}>
          <Rail seat={seat} current={current} holder={holder} flame={flame} inFlight={inFlight} seed={runId} log={log} players={players} note={railNote} floorLine={floorLine} ended={ended} />
          <div className="room-column">{children}</div>
        </main>
        {overlay}
      </div>
    </WorldScope>
  );
}

function Flyer({ seed }: { seed: string }) {
  return (
    <div className="flyer" data-fly aria-hidden="true">
      <Baton seed={seed} size={44} state="yours" />
    </div>
  );
}
