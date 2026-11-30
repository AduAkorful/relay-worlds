// The run page's motion and sound, played only after a chain read shows the change.
import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";
import type { Progress } from "../../chain/progress";
import { actingSeat } from "../../chain/rooms";
import { playEnter, playFailed, playRejected, playTransition } from "../../motion/choreo";
import { playCue, playStepCue } from "../../sound/sound";
import type { World } from "../../worlds/types";

const stageRank: Record<string, number> = { invitation: 0, code: 1, sequence: 2, finale: 3, guest: 4, complete: 5, ended: 5 };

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

export function RunSound({ progress }: { progress: Progress }) {
  const seen = useRef("");
  useEffect(() => {
    const misses = progress.floors.reduce((sum, floor) => sum + floor.missCode + floor.missSequence, 0);
    const mark = `${progress.stage}:${progress.floor}:${misses}:${progress.banked}`;
    const previous = seen.current;
    seen.current = mark;
    if (!previous) return;
    const [stage = "", floor = "0", missText = "0", bankedText = "0"] = previous.split(":");
    const prevFloor = Number(floor);
    const prevMiss = Number(missText);
    const prevBanked = Number(bankedText);
    if (progress.banked > prevBanked) playCue("bank");
    if (progress.stage === "ended" && stage !== "ended") playCue("refuse");
    else if (misses > prevMiss) playCue("refuse");
    const forward = progress.floor > prevFloor || (progress.floor === prevFloor && (stageRank[progress.stage] ?? 0) > (stageRank[stage] ?? 0));
    if (forward && progress.stage !== "ended") playStepCue(progress.stage);
  }, [progress]);
  return null;
}
