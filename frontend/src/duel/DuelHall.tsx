// The Duel's hall: the board, the clock, the moves and the voices. The chain decides every move;
// this page draws what a read shows, checks a move before signing it, and signs with the
// session key when the player has readied the hall.

import { useEffect, useMemo, useRef, useState } from "react";
import type { AppConfig } from "../config";
import type { GuestRoom } from "../chain/directory";
import type { Progress } from "../chain/progress";
import { parseDuelBoard, type DuelBoard } from "../chain/duel";
import { duelPaths } from "../chain/rooms";
import { realmLink, transactionLink } from "../gno";
import { useEnteredGuests } from "../chain/catalog";
import { Board, cellOf, type Bubble } from "./Board";
import { playMove, settle, type FightPlan } from "./fight";
import { PIECE_NAMES, type PieceKind } from "./pieces";
import { apply, checkMove, fromFen, legalMoves, needsPromotion, squareName, squareOf, targetsFrom, toFen, uciOf, type Pos } from "./rules";
import { makeVoice, type Line, type VoiceKind } from "./voices";
import { ARMY_NAME, endingLine } from "./words";
import { sendWithSession } from "../session/chain";
import { useSession } from "../session/useSession";
import { duelScope } from "../session/scope";
import { ReadySession } from "../ui/ReadySession";
import type { TxSheet } from "../ui/SigningSheet";
import { browserAdena, sendCall } from "../wallet/adena";
import { hasOutstanding, remember } from "../wallet/watch";
import { cue, effect, touch, useScore } from "../sound/sound";
import { duelState } from "../sound/states";

type Props = {
  config: AppConfig;
  worldId: string;
  lobby: string;
  progress: Progress;
  address: string;
  nodeDown: boolean;
  onConnect: () => void;
  onSheet: (sheet: TxSheet | null) => void;
  /** Reviewed guest rooms, offered once the verdict is recorded. */
  guests: GuestRoom[];
  /**
   * Practice on one screen: the board comes from the page, and moves go to `play`, which
   * returns the hall's refusal or "". Nothing is signed, and the chain-only parts are hidden.
   */
  practice?: { board: DuelBoard; play: (func: string, args: string[]) => string };
};

type Chronicle = { key: string; text: string; voice?: string };

const army = (seat: "a" | "b") => (seat === "a" ? "dawn" : "dusk");
const sideSeat = (turn: "w" | "b") => (turn === "w" ? "a" : "b");

/** What a new move on the board means for the fight: who strikes, who falls, and where. */
export function planFor(prev: Pos, uci: string, flipped: boolean): FightPlan | null {
  const from = squareOf(uci.slice(0, 2));
  const to = squareOf(uci.slice(2, 4));
  if (from === null || to === null) return null;
  const piece = prev.board[from]!;
  if (piece === ".") return null;
  const attacker = piece.toLowerCase() as PieceKind;
  const plan: FightPlan = { from: cellOf(from, flipped), to: cellOf(to, flipped), attacker };
  const target = prev.board[to]!;
  if (target !== ".") plan.victim = { kind: target.toLowerCase() as PieceKind, at: cellOf(to, flipped) };
  else if (attacker === "p" && from % 8 !== to % 8) {
    const beside = Math.floor(from / 8) * 8 + (to % 8);
    plan.victim = { kind: "p", at: cellOf(beside, flipped) };
  }
  if (attacker === "k" && Math.abs((to % 8) - (from % 8)) === 2) {
    const rank = Math.floor(from / 8) * 8;
    const [rookFrom, rookTo] = to % 8 === 6 ? [rank + 7, rank + 5] : [rank, rank + 3];
    plan.rook = { from: cellOf(rookFrom, flipped), to: cellOf(rookTo, flipped) };
  }
  return plan;
}

/** The clock as both players should read it, in seconds, from the board and the time since that read. */
export function clockState(board: DuelBoard, elapsed: number): { phase: "move" | "grace" | "out"; left: number; claimable: boolean } {
  const now = board.clock.now + elapsed;
  if (now <= board.clock.deadline) return { phase: "move", left: Math.max(0, board.clock.deadline - now), claimable: false };
  if (now <= board.clock.closes) return { phase: "grace", left: Math.max(0, board.clock.closes - now), claimable: false };
  return { phase: "out", left: 0, claimable: now > board.clock.closes + CLAIM_MARGIN };
}

/**
 * A block's time can trail the clock on the wall by about a block, and the hall judges a claim by
 * the time of the block that carries it. A refused claim still costs its fee, so the claim is
 * offered one block after the grace has closed.
 */
export const CLAIM_MARGIN = 4;

/** A capture fight runs about 1.6 s. Past this, the board shows the chain's position anyway. */
const FIGHT_LIMIT_MS = 2500;

/** The hall starts every game from the usual position. */
export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** Every position of a game, from the start through each move, or null if a move does not apply. */
export function replayPositions(moves: { uci: string }[]): string[] | null {
  let pos = fromFen(START_FEN);
  if (!pos) return null;
  const out = [START_FEN];
  for (const { uci } of moves) {
    const move = legalMoves(pos).find((m) => uciOf(m) === uci);
    if (!move) return null;
    pos = apply(pos, move);
    out.push(toFen(pos));
  }
  return out;
}

const mmss = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;

export function DuelHall({ config, worldId, lobby, progress, address, nodeDown, onConnect, onSheet, guests, practice }: Props) {
  const paths = useMemo(() => duelPaths(lobby), [lobby]);
  const detail = progress.floors[0]?.detail ?? "";
  const parsed = useMemo(() => {
    try {
      return { board: detail ? parseDuelBoard(detail) : null, error: "" };
    } catch (error) {
      return { board: null, error: error instanceof Error ? error.message : "The board could not be read." };
    }
  }, [detail]);
  const board = practice ? practice.board : parsed.board;
  const readAt = useMemo(() => Date.now(), [detail]); // eslint-disable-line react-hooks/exhaustive-deps
  // In practice the screen plays whichever seat is to move.
  const seat: "a" | "b" | "" = practice ? practice.board.seat || "a" : !address ? "" : address === progress.seats.a ? "a" : address === progress.seats.b ? "b" : "";
  const flipped = !practice && seat === "b";
  const scope = useMemo(() => (practice || !paths ? null : duelScope(paths)), [practice, paths]);
  const hall = useSession(config, !practice && seat ? address : "", scope);
  const voice = useMemo(() => makeVoice(), []);
  const enteredAll = useEnteredGuests(config, guests, lobby, progress.runId, progress.stage === "guest" || progress.stage === "complete");

  // The position on screen. It trails the chain's by one move while that move plays out.
  const [shown, setShown] = useState<{ fen: string; count: number } | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [promoting, setPromoting] = useState<{ from: number; to: number } | null>(null);
  const [pending, setPending] = useState<{ from: number; to: number; count: number } | null>(null);
  const [problem, setProblem] = useState("");
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [chronicle, setChronicle] = useState<Chronicle[]>([]);
  const [now, setNow] = useState(Date.now());
  const boardEl = useRef<HTMLDivElement>(null);
  // The replay of a finished game: the number of moves shown, or null for the final position.
  const [replay, setReplay] = useState<number | null>(null);
  const stepping = useRef(false);
  const spoken = useRef(new Set<string>());
  const verdictPlayed = useRef(false);
  const heard = useRef(false);
  const lineCount = useRef(0);

  /** Adds a chronicle line once. A key already in the list is skipped, so a replayed read cannot repeat it. */
  function chronicleAdd(item: Chronicle) {
    setChronicle((items) => (items.some((old) => old.key === item.key) ? items : [item, ...items].slice(0, 12)));
  }
  // Ends the fight on screen at once: a click, or a fight that runs long in a hidden tab.
  const skipFight = useRef<(() => void) | null>(null);
  const reduced = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, []);

  function speak(at: number | null, line: Line | null, side: "a" | "b", once?: string) {
    if (!line) return;
    if (once) {
      if (spoken.current.has(once)) return;
      spoken.current.add(once);
    }
    chronicleAdd({ key: `voice-${(lineCount.current += 1)}`, text: line.text, voice: line.id });
    if (at === null) return;
    const bubble: Bubble = { key: `${Date.now()}-${line.id}-${Math.random()}`, text: line.text, cell: at, army: army(side) };
    setBubbles((items) => [...items, bubble].slice(-2));
    setTimeout(() => setBubbles((items) => items.filter((item) => item.key !== bubble.key)), 1500 + line.text.length * 45);
  }

  function king(pos: Pos, side: "a" | "b", kind: VoiceKind, once?: string) {
    const square = pos.board.indexOf(side === "a" ? "K" : "k");
    speak(square >= 0 ? cellOf(square, flipped) : null, voice("k", kind), side, once);
  }

  /** The kings' last words, once per game. */
  function announce(read: DuelBoard, pos: Pos) {
    const result = read.result;
    if (!result) return;
    // The verdict's music plays once, on the first read that carries it.
    if (!verdictPlayed.current) {
      verdictPlayed.current = true;
      if (heard.current) cue(result.winner === "a" ? "win-a" : result.winner === "b" ? "win-b" : "draw");
    }
    const loser = result.winner === "a" ? "b" : "a";
    if (result.how === "mate") { king(pos, loser, "mateLose", "end-lose"); king(pos, result.winner as "a" | "b", "mateWin", "end-win"); }
    else if (result.how === "time") king(pos, result.winner as "a" | "b", "timeWin", "end-win");
    else if (result.how === "resign") king(pos, loser, "resign", "end-lose");
    else king(pos, "a", "draw", "end-draw");
  }

  // A new read: play the move it added, then show the chain's position. The ref holds the
  // position the last read settled on, so a read that lands mid-fight starts from the right place.
  const target = useRef<{ fen: string; count: number } | null>(null);
  useEffect(() => {
    if (!board) return;
    const prevTarget = target.current;
    const next = prevTarget && prevTarget.fen === board.fen && prevTarget.count === board.moves.length ? prevTarget : { fen: board.fen, count: board.moves.length };
    if (!prevTarget) {
      target.current = next;
      setShown(next);
      // A game that was already over when the page opened is not announced with music.
      if (board.result) verdictPlayed.current = true;
      heard.current = true;
      if (board.moves.length === 0) speak(null, voice("start", "w"), "a", "start");
      return;
    }
    if (prevTarget === next) {
      // A game can end without a move: on time, by resignation or by agreement.
      const pos = fromFen(board.fen);
      if (board.result && pos) announce(board, pos);
      return;
    }
    target.current = next;
    if (pending && board.moves.length > pending.count) setPending(null);
    const prev = fromFen(prevTarget.fen);
    const added = board.moves.length === prevTarget.count + 1 ? board.moves[board.moves.length - 1] : undefined;
    const plan = prev && added ? planFor(prev, added.uci, flipped) : null;
    const n = next.count;
    let cancelled = false;
    let skipped = false;
    void (async () => {
      if (plan && prev && added && boardEl.current) {
        // An earlier fight cut short may have left the board one position behind.
        setShown(prevTarget);
        await new Promise((resolve) => setTimeout(resolve, 40));
        if (cancelled || !boardEl.current) return;
        settle(boardEl.current);
        if (!plan.victim) effect("place");
        if (added.uci.length === 5) cue("promote");
        const mover = sideSeat(prev.turn);
        const other = mover === "a" ? "b" : "a";
        if (plan.victim) speak(plan.victim.at, voice(plan.victim.kind, "cry"), other, `cry-${n}`);
        await Promise.race([
          // A fight the player skips, or one a newer read replaces, goes quiet.
          playMove(boardEl.current, plan, reduced, (name) => { if (!cancelled && !skipped) effect(name); }),
          new Promise<void>((resolve) => { skipFight.current = () => { skipped = true; resolve(); }; setTimeout(resolve, FIGHT_LIMIT_MS); }),
        ]);
        skipFight.current = null;
        if (plan.victim) {
          speak(plan.to, voice(plan.victim.kind, "fall"), other, `fall-${n}`);
          if (!spoken.current.has(`take-${n}`)) {
            spoken.current.add(`take-${n}`);
            const name = `${ARMY_NAME[mover]}'s ${PIECE_NAMES[plan.attacker]} takes the ${PIECE_NAMES[plan.victim.kind]} on ${added.uci.slice(2, 4)}.`;
            chronicleAdd({ key: `${n}-take`, text: name });
          }
          if (Math.random() < 0.4) speak(plan.to, voice(plan.attacker, "boast"), mover, `boast-${n}`);
        }
        if (added.uci.length === 5) speak(plan.to, voice("p", "promote"), mover, `promote-${n}`);
      }
      if (cancelled) return;
      if (boardEl.current) settle(boardEl.current);
      setShown(next);
      const after = fromFen(board.fen);
      if (!after) return;
      if (board.check && !board.result) { king(after, sideSeat(after.turn), "check", `check-${n}`); cue("check"); }
      else if (!practice && seat && board.seat === seat && !board.result) cue("turn");
      for (const side of ["a", "b"] as const) {
        const own = side === "a" ? /[PNBRQ]/ : /[pnbrq]/;
        if (!own.test(after.board.join(""))) king(after, side, "alone", `alone-${side}`);
      }
      announce(board, after);
    })();
    return () => { cancelled = true; skipFight.current?.(); };
    // The board read drives this effect; `target` keeps its place between reads.
  }, [board]);

  // A standing draw offer speaks once; a move that leaves it unanswered declines it.
  const offerKey = board ? `${board.drawOffer}-${board.moves.length}` : "";
  const lastOffer = useRef("");
  useEffect(() => {
    if (!board || !shown) return;
    const pos = fromFen(board.fen);
    if (!pos) return;
    if (board.drawOffer && lastOffer.current !== board.drawOffer) king(pos, board.drawOffer, "offer");
    if (!board.drawOffer && lastOffer.current && !board.result) king(pos, lastOffer.current === "a" ? "b" : "a", "decline");
    lastOffer.current = board.drawOffer;
  }, [offerKey]);

  const clock = board ? clockState(board, (now - readAt) / 1000) : null;
  useEffect(() => {
    if (!board || board.result || !clock || !board.seat) return;
    const pos = fromFen(board.fen);
    if (!pos) return;
    if (clock.phase === "move" && clock.left < 10) king(pos, board.seat, "hurry", `hurry-${board.moves.length}`);
    if (clock.phase === "grace") king(pos, board.seat, "grace", `grace-${board.moves.length}`);
  }, [clock?.phase, clock && clock.left < 10]);

  const positions = useMemo(() => (board?.result ? replayPositions(board.moves) : null), [board]);
  // The hall's music follows the board: whose turn it is, check, a clock running out, the end.
  useScore("duel", board ? duelState(board, clock) : "dawn", 1);

  if (!paths && !practice) return <p className="room-line">This world doesn't name its hall.</p>;
  if (parsed.error) return <p className="field-error" role="alert">{parsed.error}</p>;
  if (!board || !shown) return <p className="chain-status"><span className="chain-dot" />Reading the board…</p>;

  const replaying = replay !== null && positions !== null;
  const pos = fromFen(replaying ? positions[replay]! : shown.fen);
  // Moves are picked on the chain's position, even while the last fight is still on screen.
  const chainPos = fromFen(board.fen);
  if (!pos || !chainPos) return <p className="field-error" role="alert">The board has a position this app cannot read.</p>;
  const live = !replaying && seat !== "" && board.seat === seat && !board.result && !pending && clock?.phase !== "out" && !nodeDown;
  const targets = selected !== null ? targetsFrom(chainPos, selected) : [];
  const lastMove = board.moves.length ? board.moves[board.moves.length - 1]! : null;
  const replayed = replaying && replay > 0 ? board.moves[replay - 1]! : null;
  const last = replayed ? { from: squareOf(replayed.uci.slice(0, 2))!, to: squareOf(replayed.uci.slice(2, 4))! } : replaying ? null : lastMove && shown.count === board.moves.length ? { from: squareOf(lastMove.uci.slice(0, 2))!, to: squareOf(lastMove.uci.slice(2, 4))! } : null;
  const checkSquare = board.check && !board.result && shown.count === board.moves.length ? pos.board.indexOf(pos.turn === "w" ? "K" : "k") : null;
  const run = progress.runId;
  const ready = hall.session.status === "ready" && hall.session.key;
  const enteredRooms = enteredAll;

  /** Steps the replay. One move forward plays a short fight; any other step just shows the position. */
  async function step(next: number) {
    if (!positions || stepping.current) return;
    const target = Math.max(0, Math.min(next, positions.length - 1));
    const from = replay ?? positions.length - 1;
    if (target === from + 1 && boardEl.current && board) {
      const prev = fromFen(positions[from]!);
      const plan = prev ? planFor(prev, board.moves[from]!.uci, flipped) : null;
      if (plan) {
        stepping.current = true;
        await Promise.race([playMove(boardEl.current, plan, true), new Promise((resolve) => setTimeout(resolve, 600))]);
        settle(boardEl.current);
        stepping.current = false;
      }
    }
    setReplay(target === positions.length - 1 ? null : target);
  }

  function choose(square: number) {
    setProblem("");
    if (!chainPos) return;
    skipFight.current?.();
    const piece = chainPos.board[square]!;
    const mine = piece !== "." && (seat === "a" ? piece === piece.toUpperCase() : piece === piece.toLowerCase());
    if (selected === null || mine) {
      if (mine && square !== selected) touch("lift");
      setSelected(mine ? square : null);
      return;
    }
    if (!targets.includes(square)) { setSelected(null); return; }
    if (needsPromotion(chainPos, selected, square)) { setPromoting({ from: selected, to: square }); return; }
    void submit(selected, square, "");
  }

  async function submit(from: number, to: number, promo: string) {
    if (!chainPos || !board) return;
    setPromoting(null);
    const check = checkMove(chainPos, squareName(from), squareName(to), promo);
    if (!check.ok) { setProblem(check.reason); setSelected(null); return; }
    setSelected(null);
    setPending({ from, to, count: board.moves.length });
    const args = [run, squareName(from), squareName(to), promo];
    const sent = await act("Move", args);
    if (!sent) setPending(null);
  }

  /** Signs a hall call: with the session key when it is ready, otherwise through a wallet popup. */
  async function act(func: string, args: string[]): Promise<boolean> {
    setProblem("");
    if (practice) {
      const refusal = practice.play(func, args);
      if (refusal) setProblem(refusal);
      return !refusal;
    }
    if (!paths) return false;
    if (ready && hall.session.key) {
      const result = await sendWithSession(config, address, hall.session.key, paths.hall, func, args);
      void hall.refresh();
      if (!result.ok) {
        setProblem(result.message);
        return false;
      }
      return true;
    }
    const client = browserAdena();
    if (!client) { onConnect(); return false; }
    if (hasOutstanding(config, address, paths.hall, run, func)) { setProblem("This move already has a transaction awaiting confirmation."); return false; }
    const result = await sendCall(client, config.chainId, address, paths.hall, func, args);
    if (result.kind === "sent") {
      remember(config, { hash: result.hash, kind: "move", action: func, worldId, target: paths.hall, address, runId: run });
      return true;
    }
    setProblem(result.kind === "rejected" ? "The wallet declined. Nothing was sent." : result.kind === "failed" ? result.message : "Adena could not sign.");
    return false;
  }

  function confirmThen(title: string, func: string, facts: [string, string][]) {
    if (practice) { void act(func, [run]); return; }
    if (!paths) return;
    const args = { runID: run };
    onSheet({
      stage: "confirm", title, facts: [["Run", run], ...facts], busy: false,
      signLabel: ready ? "Sign with the session key" : undefined,
      fallback: transactionLink(config, paths.hall, func, args),
      onSign: () => { onSheet(null); void act(func, [run]); },
    });
  }

  /** A main-wallet call with a confirm sheet: the door and guest rooms never take the session key. */
  function signMain(pkg: string, func: string, args: string[], title: string, facts: [string, string][], form: Record<string, string>) {
    const fallback = transactionLink(config, pkg, func, form);
    const send = async () => {
      const client = browserAdena();
      if (!client) { onConnect(); return; }
      if (hasOutstanding(config, address, pkg, run, func)) { onSheet(null); setProblem("This step already has a transaction awaiting confirmation."); return; }
      onSheet({ stage: "confirm", title, facts, busy: true, fallback, onSign: () => undefined });
      try {
        const result = await sendCall(client, config.chainId, address, pkg, func, args);
        if (result.kind === "sent") {
          remember(config, { hash: result.hash, kind: "move", action: func, worldId, target: pkg, address, runId: run });
          onSheet(null);
        } else if (result.kind === "rejected") onSheet({ stage: "rejected" });
        else onSheet({ stage: "failed", message: result.kind === "failed" ? result.message : "Adena could not sign.", fallback });
      } catch (error) {
        onSheet({ stage: "failed", message: error instanceof Error ? error.message : "Adena could not sign.", fallback });
      }
    };
    onSheet({ stage: "confirm", title, facts, busy: false, fallback, onSign: () => { void send(); } });
  }

  const waiting = seat !== "" && board.seat !== "" && board.seat !== seat;
  const offerFromOther = seat !== "" && board.drawOffer !== "" && board.drawOffer !== seat;
  const mover = board.seat ? ARMY_NAME[board.seat] : "";
  const pairs: string[][] = [];
  board.moves.forEach((move, index) => { if (index % 2 === 0) pairs.push([move.san]); else pairs[pairs.length - 1]!.push(move.san); });

  return (
    <div className="duel-hall">
      {!practice && scope && seat && !board.result && (
        <ReadySession config={config} scope={scope!} without="a slow approval can lose on time" session={hall.session} nodeDown={nodeDown} onRegister={hall.register} onForget={hall.forget} onSheet={onSheet} onConnect={onConnect} />
      )}
      <div className="duel-table">
        <div className="duel-side">
          <div className={`duel-clock${board.result ? " is-over" : clock?.phase === "grace" ? " is-grace" : clock?.phase === "out" ? " is-out" : clock && clock.left < 10 ? " is-low" : ""}`} role="timer" aria-live="off">
            {board.result ? <b>{endingLine(board)}</b> : practice ? (
              <>
                <span>{mover} to move{board.check ? " · Check" : ""}</span>
                <b>Practice</b>
                <small>No clock in practice. Both seats play on this screen.</small>
              </>
            ) : (
              <>
                <span>{board.seat === seat ? "Your move" : `${mover} to move`}{board.check ? " · Check" : ""}</span>
                <b>{clock?.phase === "out" ? "Time is up" : clock ? mmss(clock.left) : ""}</b>
                <small>{clock?.phase === "grace" ? "Grace: the move time has passed" : clock?.phase === "out" ? (waiting && !clock.claimable ? "The move and the grace have passed. A claim opens in a moment." : "The move and the grace have passed") : "Block time, so it may run a few seconds off."}</small>
              </>
            )}
          </div>
          {!practice && paths && seat && board.result && progress.stage === "finale" && (
            <div className="duel-actions">
              <button className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(paths.vault, "OpenVault", [run], "Record the verdict", [["Run", run], ["Result", endingLine(board)]], { runID: run })}>Record the verdict</button>
              <p className="half-note">Either of you can record it. It puts both names on the wall.</p>
            </div>
          )}
          {!practice && seat && (progress.stage === "guest" || progress.stage === "complete") && guests.some((guest) => !enteredRooms.has(guest.path)) && (
            <div className="duel-actions">
              {guests.filter((guest) => !enteredRooms.has(guest.path)).map((guest) => (
                <button key={guest.path} className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(guest.path, "Enter", [lobby, run], "Enter the guest room", [["Run", run], ["Room", guest.title || guest.path], ["Publisher", guest.path.split("/")[2] ?? ""], ["Target", guest.path]], { lobby, runID: run })}>Enter {guest.title || "the guest room"}</button>
              ))}
            </div>
          )}
          {seat && !board.result && (
            <div className="duel-actions">
              {waiting && clock?.claimable && (
                <button className="flame-button" type="button" disabled={nodeDown} onClick={() => confirmThen("Claim the game on time", "ClaimTime", [["Why", "The move time and the grace have passed."]])}>Claim the game on time</button>
              )}
              {!practice && offerFromOther && <button className="flame-button" type="button" disabled={nodeDown} onClick={() => confirmThen("Accept the draw", "AcceptDraw", [["Result", "A draw"]])}>Accept the draw</button>}
              {!practice && !board.drawOffer && <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => confirmThen("Offer a draw", "OfferDraw", [["Stands until", "Your partner moves or accepts"]])}>Offer a draw</button>}
              {board.drawOffer === seat && <p className="half-note">You offered a draw. It stands until your partner moves or accepts.</p>}
              <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => confirmThen("Resign the game", "Resign", [["Result", `${ARMY_NAME[seat === "a" ? "b" : "a"]} wins`]])}>Resign</button>
            </div>
          )}
          {!practice && !ready && seat && !board.result && hall.session.status !== "checking" && (
            <p className="half-note">Without a session key, each move opens a wallet popup. A slow approval can lose on time.</p>
          )}
          {problem && <p className="field-error" role="alert">{problem}</p>}
          {pending && !practice && <p className="chain-status" role="status"><span className="chain-dot" />Your move is on its way to the chain.</p>}
          {selected !== null && seat && paths && (
            <p className="fallback-note">Or sign a move on <a href={transactionLink(config, paths.hall, "Move", { runID: run, from: squareName(selected) })}>gnoweb</a>.</p>
          )}
          <ol className="duel-moves" aria-label="Moves">
            {pairs.map((pair, index) => <li key={index}><span>{index + 1}.</span> {pair[0]} {pair[1] ?? ""}</li>)}
          </ol>
        </div>
        <div className="duel-board-col">
          <Board
            ref={boardEl}
            pos={pos}
            flipped={flipped}
            selected={selected}
            targets={targets}
            last={last}
            check={checkSquare}
            pending={pending}
            live={live}
            bubbles={replaying ? [] : bubbles}
            onSquare={choose}
          />
          {positions && positions.length > 1 && (
            <div className="duel-replay" role="group" aria-label="Replay the game">
              <button type="button" className="quiet-button" onClick={() => { void step(0); }} disabled={replay === 0} aria-label="To the start">⏮</button>
              <button type="button" className="quiet-button" onClick={() => { void step((replay ?? positions.length - 1) - 1); }} disabled={replay === 0} aria-label="One move back">‹</button>
              <span aria-live="polite">{replaying ? (replay === 0 ? "The start" : `Move ${replay} of ${board.moves.length}: ${board.moves[replay - 1]!.san}`) : `The final position, after ${board.moves.length} ${board.moves.length === 1 ? "move" : "moves"}`}</span>
              <button type="button" className="quiet-button" onClick={() => { void step((replay ?? positions.length - 1) + 1); }} disabled={!replaying} aria-label="One move forward">›</button>
              <button type="button" className="quiet-button" onClick={() => { void step(positions.length - 1); }} disabled={!replaying} aria-label="To the end">⏭</button>
            </div>
          )}
          {promoting && (
            <div className="duel-promote" role="dialog" aria-label="Promote to">
              <span>Promote to</span>
              {(["q", "r", "b", "n"] as const).map((kind) => (
                <button key={kind} type="button" className="quiet-button" onClick={() => { void submit(promoting.from, promoting.to, kind); }}>{PIECE_NAMES[kind]}</button>
              ))}
              <button type="button" className="quiet-button" onClick={() => setPromoting(null)}>Cancel</button>
            </div>
          )}
        </div>
        {chronicle.length > 0 && (
          <section className="duel-chronicle" aria-label="Chronicle">
            <h3>Chronicle</h3>
            <ul>
              {chronicle.map((item) => <li key={item.key} data-voice={item.voice}>{item.voice ? <q>{item.text}</q> : item.text}</li>)}
            </ul>
          </section>
        )}
      </div>
      {paths && !practice && <p><a className="fallback-link" href={realmLink(config, paths.hall, run)}>The game on gnoweb</a></p>}
    </div>
  );
}
