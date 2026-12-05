// The run page's motion and sound, played only after a chain read shows the change.
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Progress } from "../../chain/progress";
import { actingSeat } from "../../chain/rooms";
import { playEnter, playFailed, playRejected, playTransition } from "../../motion/choreo";
import { cue, effect } from "../../sound/sound";
import type { ScoreStyle } from "../../sound/states";
import type { World } from "../../worlds/types";


type Move = {
  id: number;
  from: number;
  to: number;
  fromType: "invitation" | "code" | "sequence" | "custom" | "finale" | "guest" | "complete";
  toType: "invitation" | "code" | "sequence" | "custom" | "finale" | "guest" | "complete";
  fromActor: string;
  toActor: string;
  floorChange: boolean;
  failed: boolean;
};

function stageIndex(stage: string): number {
  // A one-room world (the Duel, Orchard) plays its whole game in room 1.
  if (stage === "code" || stage === "duel" || stage === "orchard") return 1;
  if (stage === "sequence") return 2;
  if (stage === "finale") return 3;
  if (stage === "guest" || stage === "complete") return 4;
  return 0;
}

function actorFor(stage: string, floor: number): string {
  if (stage === "code") return actingSeat(Math.max(floor, 1), "code");
  if (stage === "sequence") return actingSeat(Math.max(floor, 1), "sequence");
  if (stage === "finale" || stage === "duel" || stage === "orchard") return "either";
  if (stage === "guest" || stage === "complete") return "guest";
  return "b";
}

function asRoom(stage: string): Move["fromType"] {
  if (stage === "duel" || stage === "orchard") return "custom";
  if (stage === "code" || stage === "sequence" || stage === "finale" || stage === "guest" || stage === "complete") return stage;
  return "invitation";
}

export function RunMotion({ progress, world, shellRef }: { progress: Progress; world: World; shellRef: RefObject<HTMLDivElement | null> }) {
  const entered = useRef(false);
  const seen = useRef("");
  const missesSeen = useRef(-1);
  const queued = useRef<Move | null>(null);
  const [move, setMove] = useState<Move | null>(null);
  const [rejectId, setRejectId] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden || !queued.current) return;
      const next = queued.current;
      queued.current = null;
      setMove(next);
      if (next.failed) setFailed(true);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  useEffect(() => {
    const root = shellRef.current;
    if (!root || entered.current) return;
    entered.current = true;
    const tl = playEnter(root);
    return () => { tl.progress(1).kill(); };
  }, [progress, shellRef]);

  useEffect(() => {
    const mark = `${progress.stage}:${progress.floor}`;
    const previous = seen.current;
    seen.current = mark;
    if (!previous) return;
    const [stage = "", floor = "0"] = previous.split(":");
    const fromFloor = Number(floor);
    const next: Move = {
      id: Date.now(),
      from: stageIndex(stage),
      to: stageIndex(progress.stage === "ended" ? stage : progress.stage),
      fromType: asRoom(stage),
      toType: progress.stage === "ended" ? asRoom(stage) : asRoom(progress.stage),
      fromActor: actorFor(stage, fromFloor),
      toActor: actorFor(progress.stage === "ended" ? stage : progress.stage, progress.floor),
      // A one-room world enters its room on floor 1; that is not a new floor.
      floorChange: progress.floor !== fromFloor && asRoom(progress.stage) !== "custom",
      failed: progress.stage === "ended" && stage !== "ended",
    };
    if (next.from === next.to && !next.floorChange && !next.failed) return;
    if (document.hidden) {
      queued.current = queued.current
        ? { ...next, from: queued.current.from, fromType: queued.current.fromType, fromActor: queued.current.fromActor }
        : next;
      return;
    }
    queued.current = null;
    setMove(next);
    if (next.failed) setFailed(true);
  }, [progress]);

  useEffect(() => {
    const misses = progress.floors.reduce((sum, floor) => sum + floor.missCode + floor.missSequence, 0);
    if (missesSeen.current < 0) {
      missesSeen.current = misses;
      return;
    }
    if (misses > missesSeen.current) setRejectId((id) => id + 1);
    missesSeen.current = misses;
  }, [progress]);

  useEffect(() => {
    const root = shellRef.current;
    if (!move || !root || move.failed) return;
    const tl = playTransition(root, world, move.from, move.to, {
      fromType: move.fromType,
      toType: move.toType,
      fromActor: move.fromActor,
      toActor: move.toActor,
      floorChange: move.floorChange,
    });
    return () => { tl.progress(1).kill(); };
  }, [move, world, shellRef]);

  useEffect(() => {
    const root = shellRef.current;
    if (!rejectId || !root) return;
    const tl = playRejected(root);
    return () => { tl.progress(1).kill(); };
  }, [rejectId, shellRef]);

  useEffect(() => {
    const root = shellRef.current;
    if (!failed || !root) return;
    const tl = playFailed(root);
    return () => { tl.progress(1).kill(); };
  }, [failed, shellRef]);

  return null;
}

/** What the run's sounds compare between two chain reads. */
export type RunHeard = { stage: string; floor: number; misses: number; slips: number; banked: number; actor: string; bank: string };

export function runHeard(progress: Progress): RunHeard {
  const lanternTurn = progress.stage === "code" || progress.stage === "sequence";
  return {
    stage: progress.stage,
    floor: progress.floor,
    misses: progress.floors.reduce((sum, floor) => sum + floor.missCode + floor.missSequence, 0),
    slips: progress.floors.reduce((sum, floor) => sum + floor.missSequence, 0),
    banked: progress.banked,
    actor: lanternTurn ? actingSeat(Math.max(progress.floor, 1), progress.stage as "code" | "sequence") : "",
    bank: progress.bank.seat,
  };
}

/**
 * The sounds one chain read gives, in order: stingers in the world's key ("cue") and the shared effects ("effect").
 * "turn" comes last, and only when nothing else played or the tab is hidden, so the bell is not lost in a stinger.
 */
export function runSounds(prev: RunHeard, now: RunHeard, style: ScoreStyle, seat: "a" | "b" | "", hidden: boolean): ["cue" | "effect", string][] {
  const out: ["cue" | "effect", string][] = [];
  const play = (name: string) => out.push(["cue", name]);
  const fx = (name: string) => out.push(["effect", name]);
  if (prev.stage === "invitation" && now.stage !== "invitation" && now.stage !== "ended") play("accepted");
  if (now.stage === "ended" && prev.stage !== "ended") play("fail");
  else if (now.misses > prev.misses) {
    play(style === "lantern" ? "miss" : "refuse");
    // The room's own sound as the tries' flame gutters, and the levers slip back on a wrong order.
    if (style === "lantern") { if (now.slips > prev.slips) fx("slip"); fx("gutter"); }
  }
  if (style === "lantern") {
    // The floor's door opens as its switches hold, into the next floor or the vault (the run page's FloorDoor).
    if (prev.stage === "sequence" && (now.floor > prev.floor || now.stage === "finale")) fx("floor-door");
    if (now.banked > prev.banked) play("bank");
    else if (now.stage === "finale" && prev.stage !== "finale") play("win");
    else if (now.floor > prev.floor && now.actor !== "") play("handoff");
    else if (now.floor === prev.floor && prev.stage === "code" && now.stage === "sequence") { play("lit"); fx("kindle"); }
  }
  if ((now.stage === "guest" || now.stage === "complete") && prev.stage === "finale") fx("door");
  // The bell: it has become this seat's move, or the partner proposed to bank.
  const myTurn = seat !== "" && now.actor !== "" && now.actor === seat && (prev.actor !== seat || prev.stage !== now.stage || prev.floor !== now.floor);
  const askedToBank = seat !== "" && now.bank !== "" && now.bank !== seat && prev.bank === "";
  if ((myTurn || askedToBank) && (!out.some(([kind]) => kind === "cue") || hidden)) play("turn");
  return out;
}

/**
 * The run's verdict sounds, played when a chain read shows the change: an accepted invitation, a miss, a code solved,
 * a floor's door opening, a floor handed over, a bank, the vault door, a failure, and the bell when it becomes this
 * seat's turn. The Duel and Orchard screens add their own moves' sounds.
 */
export function RunSound({ progress, style, seat }: { progress: Progress; style: ScoreStyle; seat: "a" | "b" | "" }) {
  const seen = useRef<RunHeard | null>(null);
  useEffect(() => {
    const now = runHeard(progress);
    const prev = seen.current;
    seen.current = now;
    if (!prev) return;
    // In a hidden tab only the bell plays: cue() and effect() keep everything else quiet there.
    for (const [kind, name] of runSounds(prev, now, style, seat, document.hidden)) (kind === "cue" ? cue : effect)(name);
  }, [progress, style, seat]);
  return null;
}
