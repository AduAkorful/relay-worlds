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
import { useBattle } from "./battle";
import { material } from "./material";
import { ChessPiece, PieceDefs } from "./staunton";
import { playMove, settle, type FightMode, type FightPlan } from "./fight";
import { PIECE_NAMES, type PieceKind } from "./pieces";
import { apply, checkMove, fromFen, legalMoves, needsPromotion, squareName, squareOf, targetsFrom, toFen, uciOf, type Pos } from "./rules";
import { makeVoice, type Line, type VoiceKind } from "./voices";
import { ARMY_NAME, endingLine, howLine } from "./words";
import { tierName } from "../chain/tiers";
import { PlayerName } from "../ui/PlayerName";
import { sendWithSession } from "../session/chain";
import { useSession } from "../session/useSession";
import { duelScope } from "../session/scope";
import { Chronicle, GameFrame, GameOver, GameStatus, PlayerBar } from "../ui/GameFrame";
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
  practice?: { board: DuelBoard; play: (func: string, args: string[]) => string; restart?: () => void };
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

/** A capture fight runs about 1.1 s. Past this, the board shows the chain's position anyway. */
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
  const [battle, setBattle] = useBattle();
  const battleRef = useRef(battle);
  battleRef.current = battle;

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
  // An earlier position of the game, by its number of moves, or null for the live board.
  const [view, setView] = useState<number | null>(null);
  const [overClosed, setOverClosed] = useState(false);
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
  const modeNow = (): FightMode => (reduced ? "reduced" : battleRef.current ? "battle" : "quick");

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
    // Speech bubbles belong to the battle; quick play keeps the voices in the chronicle only.
    if (at === null || !battleRef.current) return;
    const bubble: Bubble = { key: `${Date.now()}-${line.id}-${Math.random()}`, text: line.text, cell: at, army: army(side) };
    // One voice at a time: the cry and the fall share a square, so two bubbles would cover each other.
    setBubbles([bubble]);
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
  // Stops the fight on screen. Only a newer move or leaving the page stops it: every poll
  // returns a new board object, and a fight cancelled by a read of the same position was
  // never replaced, which left the board one move behind the chain.
  const stopFight = useRef<(() => void) | null>(null);
  useEffect(() => () => stopFight.current?.(), []);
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
      // With no fight running, the board shows the chain's position.
      if (!stopFight.current) setShown((old) => (old && old.fen === next.fen && old.count === next.count ? old : next));
      return;
    }
    stopFight.current?.();
    target.current = next;
    // A new move brings the board back to the game.
    setView(null);
    if (pending && board.moves.length > pending.count) setPending(null);
    const prev = fromFen(prevTarget.fen);
    const added = board.moves.length === prevTarget.count + 1 ? board.moves[board.moves.length - 1] : undefined;
    const plan = prev && added ? planFor(prev, added.uci, flipped) : null;
    const n = next.count;
    let cancelled = false;
    let skipped = false;
    const stop = () => { cancelled = true; skipFight.current?.(); };
    stopFight.current = stop;
    void (async () => {
      if (plan && prev && added && boardEl.current) {
        // An earlier fight cut short may have left the board one position behind.
        setShown(prevTarget);
        await new Promise((resolve) => setTimeout(resolve, 40));
        if (cancelled) return;
        if (!boardEl.current) { if (stopFight.current === stop) stopFight.current = null; setShown(next); return; }
        settle(boardEl.current);
        const mode = modeNow();
        const fighting = mode === "battle" && !!plan.victim;
        if (!fighting) effect(plan.victim ? "chess-capture" : plan.rook ? "chess-castle" : "chess-move");
        if (added.uci.length === 5) cue("promote");
        const mover = sideSeat(prev.turn);
        const other = mover === "a" ? "b" : "a";
        if (plan.victim && fighting) speak(plan.victim.at, voice(plan.victim.kind, "cry"), other, `cry-${n}`);
        await Promise.race([
          // A fight the player skips, or one a newer read replaces, goes quiet.
          playMove(boardEl.current, plan, mode, (name) => { if (!cancelled && !skipped) effect(name); }),
          new Promise<void>((resolve) => { skipFight.current = () => { skipped = true; resolve(); }; setTimeout(resolve, FIGHT_LIMIT_MS); }),
        ]);
        skipFight.current = null;
        if (plan.victim) {
          if (fighting) speak(plan.to, voice(plan.victim.kind, "fall"), other, `fall-${n}`);
          if (!spoken.current.has(`take-${n}`)) {
            spoken.current.add(`take-${n}`);
            const name = `${ARMY_NAME[mover]}'s ${PIECE_NAMES[plan.attacker]} takes the ${PIECE_NAMES[plan.victim.kind]} on ${added.uci.slice(2, 4)}.`;
            chronicleAdd({ key: `${n}-take`, text: name });
          }
          if (fighting && Math.random() < 0.4) speak(plan.to, voice(plan.attacker, "boast"), mover, `boast-${n}`);
        }
        if (added.uci.length === 5) speak(plan.to, voice("p", "promote"), mover, `promote-${n}`);
      }
      if (cancelled) return;
      if (stopFight.current === stop) stopFight.current = null;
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

  const moveCount = board?.moves.length ?? 0;
  const positions = useMemo(() => (board ? replayPositions(board.moves) : null), [moveCount]); // eslint-disable-line react-hooks/exhaustive-deps
  // The hall's music follows the board: whose turn it is, check, a clock running out, the end.
  useScore("duel", board ? duelState(board, clock) : "dawn", 1);

  // The arrow keys step through the game, unless a square or a field has the keyboard.
  const stepRef = useRef<(next: number) => void>(() => undefined);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const el = event.target as HTMLElement | null;
      if (el?.closest?.(".duel-board, input, textarea, select")) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const total = positions ? positions.length - 1 : 0;
      const current = view ?? total;
      stepRef.current(event.key === "ArrowLeft" ? current - 1 : current + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [positions, view]);

  if (!paths && !practice) return <p className="room-line">This world doesn't name its hall.</p>;
  if (parsed.error) return <p className="field-error" role="alert">{parsed.error}</p>;
  if (!board || !shown) return <p className="chain-status"><span className="chain-dot" />Reading the board…</p>;

  const total = positions ? positions.length - 1 : 0;
  const viewing = view !== null && positions !== null && view < total;
  const pos = fromFen(viewing ? positions[view]! : shown.fen);
  // Moves are picked on the chain's position, even while the last fight is still on screen.
  const chainPos = fromFen(board.fen);
  if (!pos || !chainPos) return <p className="field-error" role="alert">The board has a position this app cannot read.</p>;
  const live = !viewing && seat !== "" && board.seat === seat && !board.result && !pending && clock?.phase !== "out" && !nodeDown;
  const targets = selected !== null ? targetsFrom(chainPos, selected) : [];
  const lastMove = board.moves.length ? board.moves[board.moves.length - 1]! : null;
  const viewed = viewing && view > 0 ? board.moves[view - 1]! : null;
  const last = viewed ? { from: squareOf(viewed.uci.slice(0, 2))!, to: squareOf(viewed.uci.slice(2, 4))! } : viewing ? null : lastMove && shown.count === board.moves.length ? { from: squareOf(lastMove.uci.slice(0, 2))!, to: squareOf(lastMove.uci.slice(2, 4))! } : null;
  const checkSquare = !viewing && (board.check || board.result?.how === "mate") && shown.count === board.moves.length ? pos.board.indexOf(pos.turn === "w" ? "K" : "k") : null;
  const run = progress.runId;
  const ready = hall.session.status === "ready" && hall.session.key;
  const enteredRooms = enteredAll;
  const mine = (square: number) => {
    const piece = chainPos.board[square] ?? ".";
    return piece !== "." && (seat === "a" ? piece === piece.toUpperCase() : seat === "b" ? piece === piece.toLowerCase() : false);
  };

  /** Steps through the game. One move forward plays the move quickly; any other step just shows the position. */
  async function step(next: number) {
    if (!positions || stepping.current) return;
    const goal = Math.max(0, Math.min(next, total));
    const from = view ?? total;
    if (goal === from) return;
    setSelected(null);
    if (goal === from + 1 && boardEl.current && board) {
      const prev = fromFen(positions[from]!);
      const plan = prev ? planFor(prev, board.moves[from]!.uci, flipped) : null;
      if (plan) {
        stepping.current = true;
        effect(plan.victim ? "chess-capture" : plan.rook ? "chess-castle" : "chess-move");
        await Promise.race([playMove(boardEl.current, plan, reduced ? "reduced" : "quick"), new Promise((resolve) => setTimeout(resolve, 400))]);
        settle(boardEl.current);
        stepping.current = false;
      }
    }
    setView(goal >= total ? null : goal);
  }
  stepRef.current = (next) => { void step(next); };

  function choose(square: number) {
    setProblem("");
    if (!chainPos) return;
    skipFight.current?.();
    const own = mine(square);
    if (selected === null || own) {
      if (own && square !== selected) touch("lift");
      setSelected(own ? square : null);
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

  /** A main-wallet call with a confirm sheet: the door, guest rooms and a rematch never take the session key. */
  function signMain(pkg: string, func: string, args: string[], title: string, facts: [string, string][], form: Record<string, string>, invited = "") {
    const fallback = transactionLink(config, pkg, func, form);
    const send = async () => {
      const client = browserAdena();
      if (!client) { onConnect(); return; }
      if (hasOutstanding(config, address, pkg, invited ? "" : run, func)) { onSheet(null); setProblem("This step already has a transaction awaiting confirmation."); return; }
      onSheet({ stage: "confirm", title, facts, busy: true, fallback, onSign: () => undefined });
      try {
        const result = await sendCall(client, config.chainId, address, pkg, func, args);
        if (result.kind === "sent") {
          remember(config, invited
            ? { hash: result.hash, kind: "create", action: func, worldId, target: pkg, address, invited, runId: "" }
            : { hash: result.hash, kind: "move", action: func, worldId, target: pkg, address, runId: run });
          onSheet(null);
        } else if (result.kind === "rejected") onSheet({ stage: "rejected" });
        else onSheet({ stage: "failed", message: result.kind === "failed" ? result.message : "Adena could not sign.", fallback });
      } catch (error) {
        onSheet({ stage: "failed", message: error instanceof Error ? error.message : "Adena could not sign.", fallback });
      }
    };
    onSheet({ stage: "confirm", title, facts, busy: false, fallback, onSign: () => { void send(); } });
  }

  const partner = seat === "a" ? progress.seats.b : seat === "b" ? progress.seats.a : "";
  function rematch() {
    if (!partner || !lobby) return;
    signMain(lobby, "CreateRun", [partner, progress.tier, "false", "0", ""], "Rematch",
      [["Invited", partner], ["Tier", tierName(progress.tier)], ["You play", "Dawn, white, first"], ["Stake", "0"]],
      { invited: partner, tierID: progress.tier, split: "false", stake: "0", pub: "" }, partner);
  }

  const waiting = seat !== "" && board.seat !== "" && board.seat !== seat;
  const offerFromOther = seat !== "" && board.drawOffer !== "" && board.drawOffer !== seat;
  const mover = board.seat ? ARMY_NAME[board.seat] : "";
  const pairs: { n: number; white: { san: string; index: number }; black?: { san: string; index: number } }[] = [];
  board.moves.forEach((move, index) => {
    if (index % 2 === 0) pairs.push({ n: index / 2 + 1, white: { san: move.san, index: index + 1 } });
    else pairs[pairs.length - 1]!.black = { san: move.san, index: index + 1 };
  });
  const current = view ?? total;
  const counts = material(pos.board);
  // The viewer sits at the bottom: Player B when it is their game, Dawn otherwise.
  const bottom: "a" | "b" = flipped ? "b" : "a";
  const top: "a" | "b" = bottom === "a" ? "b" : "a";
  const over = board.result && !viewing && !overClosed && shown.count === board.moves.length;
  const result = board.result;
  const youWon = result && seat && !practice ? result.winner === seat : null;
  const overTitle = !result ? "" : !result.winner ? "A draw" : practice || !seat ? `${ARMY_NAME[result.winner]} wins` : youWon ? "You win" : "You lose";
  const status = board.result ? endingLine(board)
    : practice ? `${mover} to move${board.check ? " · Check" : ""}`
    : board.seat === seat ? `Your move${board.check ? " · Check" : ""}` : `${mover} to move${board.check ? " · Check" : ""}`;
  const clockNote = board.result || practice ? "" : clock?.phase === "grace" ? "Grace: the move time has passed." : clock?.phase === "out" ? (waiting && !clock.claimable ? "The move and the grace have passed. A claim opens in a moment." : "The move and the grace have passed.") : "Block time, so the clock may run a few seconds off.";

  function bar(side: "a" | "b") {
    const toMove = !board!.result && board!.seat === side;
    const lead = side === "a" ? counts.lead : -counts.lead;
    const taken = side === "a" ? counts.taken.dawn : counts.taken.dusk;
    const address = side === "a" ? progress.seats.a : progress.seats.b;
    const timer = !toMove ? null : practice ? <span className="duel-timer is-practice">To move</span>
      : clock?.phase === "out" ? <span className="duel-timer is-out" role="timer">Time is up</span>
      : clock?.phase === "grace" ? <span className="duel-timer is-grace" role="timer">Grace {mmss(clock.left)}</span>
      : clock ? <span className={`duel-timer${clock.left < 10 ? " is-low" : ""}`} role="timer">{mmss(clock.left)}</span> : null;
    const winner = board!.result?.winner === side;
    return (
      <PlayerBar
        mark={<ChessPiece kind="k" army={army(side)} />}
        markClass={army(side)}
        name={address && !practice ? <PlayerName address={address} /> : ARMY_NAME[side]}
        role={<>{side === "a" ? "Player A · Dawn, white" : "Player B · Dusk, black"}{seat === side && !practice ? " · you" : ""}</>}
        turn={toMove}
        winner={winner}
        you={seat === side && !practice}
        held={<span className="duel-taken" aria-label={taken.length ? `Has taken ${taken.length} ${taken.length === 1 ? "piece" : "pieces"}` : undefined}>
          {taken.map((kind, index) => <ChessPiece key={index} kind={kind} army={army(side === "a" ? "b" : "a")} />)}
          {lead > 0 && <em>+{lead}</em>}
        </span>}
        end={timer}
      />
    );
  }

  const stage = (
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
              canDrag={(square) => live && mine(square)}
              bubbles={viewing ? [] : bubbles}
              onSquare={choose}
            />
            {promoting && (() => {
              const cell = cellOf(promoting.to, flipped);
              const fromTop = Math.floor(cell / 8) < 4;
              return (
                <div className={`duel-promote${fromTop ? "" : " is-up"}`} role="dialog" aria-label="Promote to" style={{ ["--c" as string]: cell % 8 }}>
                  {(["q", "n", "r", "b"] as const).map((kind) => (
                    <button key={kind} type="button" aria-label={`Promote to a ${PIECE_NAMES[kind]}`} onClick={() => { void submit(promoting.from, promoting.to, kind); }}>
                      <ChessPiece kind={kind} army={army(seat || "a")} />
                    </button>
                  ))}
                  <button type="button" className="duel-promote-cancel" aria-label="Cancel" onClick={() => setPromoting(null)}>×</button>
                </div>
              );
            })()}
            {over && result && (
              <GameOver id="duel-over-title" kicker="Game over" title={overTitle} line={howLine(board)}
                note={!practice && seat && progress.stage === "finale" ? "Either of you can record it. It puts both names on the trophy wall." : undefined}>
                {!practice && paths && seat && progress.stage === "finale" && (
                  <button className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(paths.vault, "OpenVault", [run], "Record the verdict", [["Run", run], ["Result", endingLine(board)]], { runID: run })}>Record the verdict</button>
                )}
                {practice?.restart && <button className="flame-button" type="button" onClick={practice.restart}>Play again</button>}
                {!practice && seat && partner && lobby && (
                  <button className={progress.stage === "finale" ? "quiet-button" : "flame-button"} type="button" disabled={nodeDown} onClick={rematch}>Rematch</button>
                )}
                <button className="quiet-button" type="button" onClick={() => setOverClosed(true)}>View the board</button>
              </GameOver>
            )}
          </div>
  );

  return (
    <GameFrame
      className="duel-hall"
      before={<>
        <PieceDefs />
        {!practice && scope && seat && !board.result && (
          <ReadySession config={config} scope={scope!} without="a slow approval can lose on time" session={hall.session} nodeDown={nodeDown} onRegister={hall.register} onForget={hall.forget} onSheet={onSheet} onConnect={onConnect} />
        )}
      </>}
      top={bar(top)}
      bottom={bar(bottom)}
      stage={stage}
      panelLabel="The game"
      panel={<>
          <GameStatus title={status} note={clockNote || undefined} tone={board.result ? "over" : board.check ? "alert" : ""} />

          <div className="duel-movelist">
            <ol aria-label="Moves">
              {pairs.length === 0 && <li className="duel-movelist-empty">No moves yet. Dawn opens.</li>}
              {pairs.map((pair) => (
                <li key={pair.n}>
                  <span className="duel-movelist-n">{pair.n}.</span>
                  <button type="button" className={current === pair.white.index ? "is-current" : ""} onClick={() => { void step(pair.white.index); }}>{pair.white.san}</button>
                  {pair.black ? <button type="button" className={current === pair.black.index ? "is-current" : ""} onClick={() => { void step(pair.black!.index); }}>{pair.black.san}</button> : <span />}
                </li>
              ))}
            </ol>
            <div className="duel-nav" role="group" aria-label="Step through the game">
              <button type="button" onClick={() => { void step(0); }} disabled={current === 0} aria-label="To the start">«</button>
              <button type="button" onClick={() => { void step(current - 1); }} disabled={current === 0} aria-label="One move back">‹</button>
              <button type="button" onClick={() => { void step(current + 1); }} disabled={current >= total} aria-label="One move forward">›</button>
              <button type="button" onClick={() => { void step(total); }} disabled={current >= total} aria-label="To the latest move">»</button>
            </div>
            {viewing && <button type="button" className="quiet-button duel-back" onClick={() => setView(null)}>Back to the game</button>}
            {board.result && overClosed && !viewing && <button type="button" className="quiet-button duel-back" onClick={() => setOverClosed(false)}>Show the result</button>}
          </div>

          {seat && !board.result && (
            <div className="game-actions">
              {waiting && clock?.claimable && (
                <button className="flame-button" type="button" disabled={nodeDown} onClick={() => confirmThen("Claim the game on time", "ClaimTime", [["Why", "The move time and the grace have passed."]])}>Claim the game on time</button>
              )}
              {!practice && offerFromOther && <button className="flame-button" type="button" disabled={nodeDown} onClick={() => confirmThen("Accept the draw", "AcceptDraw", [["Result", "A draw"]])}>Accept the draw</button>}
              {!practice && !board.drawOffer && <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => confirmThen("Offer a draw", "OfferDraw", [["Stands until", "Your partner moves or accepts"]])}><span aria-hidden="true">½</span> Offer a draw</button>}
              <button className="quiet-button" type="button" disabled={nodeDown} onClick={() => confirmThen("Resign the game", "Resign", [["Result", `${ARMY_NAME[seat === "a" ? "b" : "a"]} wins`]])}><span aria-hidden="true">⚑</span> Resign</button>
              {board.drawOffer === seat && <p className="half-note">You offered a draw. It stands until your partner moves or accepts.</p>}
            </div>
          )}
          {!practice && paths && seat && board.result && progress.stage === "finale" && (overClosed || viewing) && (
            <div className="game-actions">
              <button className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(paths.vault, "OpenVault", [run], "Record the verdict", [["Run", run], ["Result", endingLine(board)]], { runID: run })}>Record the verdict</button>
            </div>
          )}
          {!practice && seat && (progress.stage === "guest" || progress.stage === "complete") && guests.some((guest) => !enteredRooms.has(guest.path)) && (
            <div className="game-actions">
              {guests.filter((guest) => !enteredRooms.has(guest.path)).map((guest) => (
                <button key={guest.path} className="flame-button" type="button" disabled={nodeDown} onClick={() => signMain(guest.path, "Enter", [lobby, run], "Enter the guest room", [["Run", run], ["Room", guest.title || guest.path], ["Publisher", guest.path.split("/")[2] ?? ""], ["Target", guest.path]], { lobby, runID: run })}>Enter {guest.title || "the guest room"}</button>
              ))}
            </div>
          )}
          {problem && <p className="field-error" role="alert">{problem}</p>}
          {pending && !practice && <p className="chain-status" role="status"><span className="chain-dot" />Your move is on its way to the chain.</p>}
          {!practice && !ready && seat && !board.result && hall.session.status !== "checking" && (
            <p className="half-note">Without a session key, each move opens a wallet popup. A slow approval can lose on time.</p>
          )}

          <label className="duel-switch">
            <input type="checkbox" role="switch" checked={battle} onChange={(event) => setBattle(event.target.checked)} />
            <span className="duel-switch-track" aria-hidden="true"><span /></span>
            <span><b>Battle animations</b><small>{battle ? "Every capture is a fight, with its sounds." : "Quick moves, like a chess site."}</small></span>
          </label>

          <Chronicle items={chronicle} />
          {selected !== null && seat && paths && (
            <p className="fallback-note">Or sign a move on <a href={transactionLink(config, paths.hall, "Move", { runID: run, from: squareName(selected) })}>gnoweb</a>.</p>
          )}
          {paths && !practice && <p><a className="fallback-link" href={realmLink(config, paths.hall, run)}>The game on gnoweb</a></p>}
      </>}
    />
  );
}
