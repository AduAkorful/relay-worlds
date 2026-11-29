// The pieces' voices, from the approved playtest. Original folklore lines. Every line speaks only
// about what both players can already see on the board: never a move, a threat or an evaluation.

import type { PieceKind } from "./pieces";

type Pools = Partial<Record<string, string[]>>;

const VOICE: Record<PieceKind, Pools> & { start: { w: string[]; b: string[] } } = {
  p: {
    cry: ["Not one step more!", "I was here before the kings!", "Hold the furrow!", "Come and meet the spear!"],
    fall: ["Tell the furrow I tried...", "Plant me in good soil...", "The road was short...", "One less in the row..."],
    boast: ["Small feet, long spear.", "The least of us, and still enough.", "Every grain counts at harvest."],
    promote: ["The furrow bears a crown!", "Went in a pawn. Comes out a legend.", "The far field remembers me."],
  },
  n: {
    cry: ["Mind the hooves!", "Who walks the crooked road?", "I'll not be ridden down!"],
    fall: ["The crooked road ends here...", "No more leaps...", "An empty saddle..."],
    boast: ["Up and over, down and done!", "Nobody sees the crooked road coming.", "Hoof and thunder!"],
  },
  b: {
    cry: ["The blade remembers!", "Stand aside, or kneel!", "One cut, one prayer!"],
    fall: ["My candle's out...", "The long road ends in shadow...", "Say the words for me..."],
    boast: ["Clean as a vow.", "The slant road never lies.", "Pray quicker next time."],
  },
  r: {
    cry: ["Stone does not bow!", "Batter the gate and break your arm!", "I am the wall!"],
    fall: ["The tower falls...", "Stone to gravel...", "Who holds the corner now?"],
    boast: ["The wall walks.", "Stone wins in the end.", "Knock, knock."],
  },
  q: {
    cry: ["Dance with me, then!", "You'll not touch the hem!", "Bow first!"],
    fall: ["The music stops...", "Remember the dance...", "Even queens go under the hill..."],
    boast: ["Keep up.", "Every step was mine.", "A turn of the hem, and gone."],
  },
  k: {
    cry: ["The crown strikes back!", "Kneel!", "Old, not done!"],
    boast: ["The old oak still stands.", "Mind your betters.", "Heavy the crown, heavier the mace."],
    check: ["Guards! To me!", "A shadow at the gate...", "Not yet. Not tonight.", "Bar the shutters!"],
    hurry: ["The candle's burning low...", "Choose, or the night chooses for you.", "The sand is nearly gone."],
    grace: ["Past the bell, and still breathing...", "The last grain falls..."],
    alone: ["Alone in the hall, and still standing.", "Every chair empty but mine..."],
    mateLose: ["The hill takes me...", "Sing it softly...", "So ends the tale..."],
    mateWin: ["Write it in the long book.", "Let the bells ring!", "The tale is ours."],
    timeWin: ["Their candle went out first.", "The night waits for no one."],
    resign: ["I yield the field.", "Lay the crown down gently."],
    draw: ["Neither crown, then. Another night.", "The hall keeps its peace.", "We'll meet again at the crossroads."],
    offer: ["Shall we share the hearth tonight?", "Enough blood on the flagstones?"],
    decline: ["The fire's not out yet.", "Not while I can stand."],
  },
  start: { w: ["Light the torches. Let the tale begin."], b: ["The night is long, and so is our memory."] },
};

export type VoiceKind = "cry" | "fall" | "boast" | "promote" | "check" | "hurry" | "grace" | "alone" | "mateLose" | "mateWin" | "timeWin" | "resign" | "draw" | "offer" | "decline";
export type Line = { id: string; text: string };

/** Picks one line, never the same one twice in a row. `random` is injectable for tests. */
export function makeVoice(random: () => number = Math.random) {
  const last = new Map<string, number>();
  return function line(kind: PieceKind | "start", pool: VoiceKind | "w" | "b"): Line | null {
    const lines = (VOICE[kind] as Pools)[pool];
    if (!lines?.length) return null;
    const key = `${kind}.${pool}`;
    let i = Math.floor(random() * lines.length);
    if (lines.length > 1 && i === last.get(key)) i = (i + 1) % lines.length;
    last.set(key, i);
    return { id: `${key}.${i}`, text: lines[i]! };
  };
}

/** Every line, for the test that keeps them free of moves and evaluations. */
export function allLines(): string[] {
  return Object.values(VOICE).flatMap((pools) => Object.values(pools as Pools).flatMap((lines) => lines ?? []));
}

// A piece's rough worth, only to decide when a fight is an upset worth a stumble.
export const VAL: Record<PieceKind, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 4 };

/** A piece taking one worth much more is hit once and nearly falls before it wins. */
export function underdog(attacker: PieceKind, victim: PieceKind): boolean {
  return VAL[victim] - VAL[attacker] >= 3;
}
