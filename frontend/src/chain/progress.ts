import { actingSeat } from "./rooms";
import { parseGuestRooms, type GuestRoom } from "./directory";

export type FloorRecord = {
  missCode: number;
  missSequence: number;
  hintCode: number;
  hintSequence: number;
  codeHeight: number;
  sequenceHeight: number;
  key: string;
  /** The floor room's own read as JSON text, or "" when the room has none. The Duel's board arrives here. */
  detail: string;
};

export type ProgressKeys = {
  pubA: string;
  pubB: string;
  anchor: string;
  rekeySeat: string;
  rekeyPub: string;
  rekeySealed: string;
};

export type ProgressStage = "invitation" | "code" | "sequence" | "orchard" | "duel" | "finale" | "guest" | "ended" | "complete";

export type Progress = {
  format: 3;
  world: string;
  runId: string;
  tier: string;
  split: boolean;
  inviteDismissed?: boolean;
  stage: ProgressStage;
  floor: number;
  seats: { a: string; b: string };
  triesLeft: number | null;
  hintLevel: number;
  budget: { start: number; length: number };
  bank: { seat: string; floor: number };
  banked: number;
  failed: string;
  rank: number;
  keys: ProgressKeys;
  guests: GuestRoom[];
  floors: FloorRecord[];
};

const stages: ProgressStage[] = ["invitation", "code", "sequence", "orchard", "duel", "finale", "guest", "ended", "complete"];

/** `custom` is a world's own game room, such as the Duel's hall. */
export type PresentedRoom = "invitation" | "code" | "sequence" | "custom" | "finale" | "guest" | "complete";

export type PresentedRun = {
  current: PresentedRoom;
  holder: "a" | "b" | "both" | null;
  floorLine: string;
  sealed: boolean;
};

/** The first line of a hub `Replay` string. The rest may be misses. */
export function replayLead(text: string): "missing" | "outside" | "unready" | "clear" | "sealed" | "open" {
  const line = text.split("\n", 1)[0] ?? "";
  if (line === "Run does not exist.") return "missing";
  if (line === "That floor is outside this tier.") return "outside";
  if (line === "This run is not ready.") return "unready";
  if (line === "The floors are clear.") return "clear";
  if (line === "Sealed until this floor is solved.") return "sealed";
  return "open";
}

export function presentRun(progress: Progress, replay: string): PresentedRun {
  const floor = progress.floors[progress.floor - 1];
  const lead = replay ? replayLead(replay) : "";
  const sealed = lead === "sealed" || (!replay && progress.split && progress.stage === "code" && !!floor && floor.codeHeight === 0);
  const floorLine = progress.floor > 0 && progress.floors.length > 0 ? `Floor ${progress.floor} of ${progress.floors.length}` : "";
  if (progress.stage === "ended") {
    const onSequence = !!floor && floor.codeHeight > 0 && floor.sequenceHeight === 0;
    return { current: onSequence ? "sequence" : progress.floor > 0 ? "code" : "invitation", holder: null, floorLine, sealed: false };
  }
  if (progress.stage === "complete") return { current: "complete", holder: null, floorLine, sealed: false };
  if (progress.stage === "guest") return { current: "guest", holder: null, floorLine, sealed: false };
  if (progress.stage === "finale") return { current: "finale", holder: "both", floorLine, sealed: false };
  // A game room names the seat to move in its own detail. The hub's floor number does not decide it.
  if (progress.stage === "duel" || progress.stage === "orchard") return { current: "custom", holder: detailSeat(floor?.detail ?? ""), floorLine: "", sealed: false };
  if (progress.stage === "sequence") return { current: "sequence", holder: actingSeat(progress.floor, "sequence"), floorLine, sealed: false };
  if (progress.stage === "code") return { current: "code", holder: actingSeat(progress.floor, "code"), floorLine, sealed };
  return { current: "invitation", holder: "b", floorLine, sealed: false };
}

/** The tab title while a run is on screen. An empty string leaves the world name in place. */
/** `counted` is false for a world with one floor, such as the Duel, so the tab names no floor. */
export function runTab(progress: Progress, seat: "a" | "b" | "", counted = true): string {
  const label = progress.runId.padStart(3, "0");
  const mine = seat === "a" ? progress.seats.a : seat === "b" ? progress.seats.b : "";
  const holder = presentRun(progress, "").holder;
  const yourTurn = Boolean(mine && (holder === seat || holder === "both"));
  if (progress.stage === "ended") return `Run ${label} ended`;
  if (progress.stage === "complete" || progress.stage === "guest") return `Run ${label} complete · Relay Worlds`;
  if (progress.bank.seat && mine && progress.bank.seat !== seat) return `Bank? · Run ${label}`;
  if (progress.stage === "duel") return yourTurn ? `● Your move · Run ${label}` : "";
  if (progress.stage === "orchard") return yourTurn ? `● Your turn to plant · Run ${label}` : "";
  const noun = "Floor";
  if (yourTurn && counted && progress.floor > 0) return `● Your turn · ${noun} ${progress.floor} · Run ${label}`;
  if (yourTurn) return `● Your turn · Run ${label}`;
  return "";
}

/** How long to wait before the next run read. Errors back off. A hidden tab waits without a read. */
export function pollWaitMs(attempt: number, hidden: boolean, blockMs: number): number {
  if (hidden) return 2_000;
  if (attempt > 0) return [2_000, 4_000, 8_000, 15_000][Math.min(attempt - 1, 3)] ?? 15_000;
  return Math.min(15_000, Math.max(2_000, blockMs));
}

export function readCount(value: unknown, label: string, document: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || !Number.isSafeInteger(value)) {
    throw new Error(`The ${document} has a ${label} this app cannot read.`);
  }
  return value;
}

/** Format 3 progress, as `Encode` writes it. Any other format is refused. */
export function parseProgress(json: string): Progress {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The progress document is not valid JSON.");
  }
  if (!isRecord(value) || value.format !== 3) {
    const seen = isRecord(value) && (typeof value.format === "number" || typeof value.format === "string") ? String(value.format) : "none";
    throw new Error(`This app cannot read progress format ${seen}. It reads format 3.`);
  }
  const world = text(value.world);
  if (!/^[a-z0-9-]+$/.test(world)) throw new Error("The progress document names a world this app cannot open.");
  const runId = readCount(value.runID, "run", "progress document");
  if (runId < 1) throw new Error("The progress document has a run this app cannot open.");
  const tier = text(value.tier);
  if (!/^[a-z0-9-]+$/.test(tier)) throw new Error("The progress document names a tier this app cannot open.");
  if (typeof value.split !== "boolean") throw new Error("The progress document has a split flag this app cannot read.");
  if (!stages.includes(value.stage as ProgressStage)) throw new Error("The progress document has a stage this app cannot read.");
  const seats = isRecord(value.seats) ? value.seats : null;
  const keys = isRecord(value.keys) ? value.keys : null;
  const budget = isRecord(value.budget) ? value.budget : null;
  const bank = isRecord(value.bank) ? value.bank : null;
  if (!seats || !keys || !budget || !bank) throw new Error("The progress document is missing a required field.");
  if (!Array.isArray(value.floors)) throw new Error("The progress document has a floor list this app cannot read.");
  if (!Array.isArray(value.guests)) throw new Error("The progress document has a guest list this app cannot read.");
  let guests: GuestRoom[];
  try {
    guests = parseGuestRooms(JSON.stringify(value.guests), world);
  } catch {
    throw new Error("The progress document has a guest room this app cannot open.");
  }
  const triesLeft = value.triesLeft === null ? null : readCount(value.triesLeft, "tries-left count", "progress document");
  return {
    format: 3,
    world,
    runId: String(runId),
    tier,
    split: value.split,
    inviteDismissed: value.inviteDismissed === true,
    stage: value.stage as ProgressStage,
    floor: readCount(value.floor, "floor", "progress document"),
    seats: { a: text(seats.a), b: text(seats.b) },
    triesLeft,
    hintLevel: readCount(value.hintLevel, "hint level", "progress document"),
    budget: { start: readCount(budget.start, "budget start", "progress document"), length: readCount(budget.length, "budget length", "progress document") },
    bank: { seat: text(bank.seat), floor: readCount(bank.floor, "bank floor", "progress document") },
    banked: readCount(value.banked, "banked count", "progress document"),
    failed: text(value.failed),
    rank: readCount(value.rank, "rank", "progress document"),
    keys: {
      pubA: text(keys.pubA),
      pubB: text(keys.pubB),
      anchor: text(keys.anchor),
      rekeySeat: text(keys.rekeySeat),
      rekeyPub: text(keys.rekeyPub),
      rekeySealed: text(keys.rekeySealed),
    },
    guests,
    floors: value.floors.map((floor) => parseFloor(floor)),
  };
}

/** The chain head from the Lobby `Keys` read. Progress itself does not include it. */
export function parseChainHead(json: string): string {
  let value: unknown;
  try {
    value = JSON.parse(json) as unknown;
  } catch {
    throw new Error("The key document is not valid JSON.");
  }
  if (!isRecord(value) || typeof value.head !== "string") throw new Error("The key document has no chain head.");
  return value.head;
}

function parseFloor(value: unknown): FloorRecord {
  if (!isRecord(value)) throw new Error("The progress document has a floor this app cannot read.");
  return {
    missCode: readCount(value.missCode, "miss count", "progress document"),
    missSequence: readCount(value.missSequence, "miss count", "progress document"),
    hintCode: readCount(value.hintCode, "hint count", "progress document"),
    hintSequence: readCount(value.hintSequence, "hint count", "progress document"),
    codeHeight: readCount(value.codeHeight, "height", "progress document"),
    sequenceHeight: readCount(value.sequenceHeight, "height", "progress document"),
    key: text(value.key),
    detail: detailText(value.detail),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

/** A floor's `detail` is a JSON object written by the floor room. `{}` means the room has none. */
function detailText(value: unknown): string {
  if (value === undefined) return "";
  if (!isRecord(value) || Array.isArray(value)) throw new Error("The progress document has a floor detail this app cannot read.");
  return Object.keys(value).length === 0 ? "" : JSON.stringify(value);
}

/** The seat a game room says moves next, or null when it names none. */
function detailSeat(detail: string): "a" | "b" | null {
  if (!detail) return null;
  const value = JSON.parse(detail) as unknown;
  if (!isRecord(value)) return null;
  return value.seat === "a" || value.seat === "b" ? value.seat : null;
}
