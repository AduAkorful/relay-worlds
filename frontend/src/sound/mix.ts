// The score's mix table (plan 32 §3): for each style, which layers play in each state and how open the room is.
// `wall` is a low-pass cutoff in Hz; a low wall is music heard through a door. Changes land on the next bar.

export type StateMix = { gains: Record<string, number>; wall: number };

export type StyleMix = Record<string, StateMix>;

const OPEN = 20000;

const lantern: StyleMix = {
  waiting: { gains: { drone: 0.8, wind: 1, bell: 0.6 }, wall: 700 },
  floor: { gains: { drone: 0.7, wind: 0.35, harp: 1, bell: 0.8 }, wall: 9000 },
  deep: { gains: { drone: 0.7, wind: 0.3, harp: 1, bell: 0.8, counter: 0.75, drum: 0.45 }, wall: 12000 },
  lastTry: { gains: { drone: 0.85, heart: 1, wind: 0.3 }, wall: 1800 },
  bank: { gains: { drone: 0.7, harp: 0.5, bell: 1, wind: 0.3 }, wall: 5000 },
  finale: { gains: { drone: 0.6, harp: 1, bell: 0.7, theme: 1, drum: 0.8, counter: 0.4 }, wall: OPEN },
  ended: { gains: { drone: 0.5, wind: 0.7 }, wall: 400 },
};

const duelPlay = (lead: "dawn" | "dusk"): StateMix => ({
  gains: { drone: 0.7, hall: 0.15, drum: 1, tabor: 0.6, harp: 0.8, dawn: lead === "dawn" ? 1 : 0.35, dusk: lead === "dusk" ? 1 : 0.35 },
  wall: 12000,
});

const duel: StyleMix = {
  waiting: { gains: { hall: 1, drum: 0.5, drone: 0.4 }, wall: 600 },
  dawn: duelPlay("dawn"),
  dusk: duelPlay("dusk"),
  check: { gains: { drone: 0.4, tension: 1, drum: 1, harp: 0.5, dawn: 0.5, dusk: 0.5 }, wall: 14000 },
  clock: { gains: { tension: 1, drum: 0.4, drone: 0.3 }, wall: 6000 },
  end: { gains: { harp: 0.8, drone: 0.5, dawn: 0.6, dusk: 0.6, drum: 0.4 }, wall: OPEN },
};

const seasons: Record<string, Record<string, number>> = {
  spring: { lute: 1, birds: 1, harp: 0.3 },
  summer: { lute: 1, drum: 0.9, claps: 0.6, whistle: 0.9, birds: 0.35, harp: 0.4 },
  autumn: { lute: 1, drum: 1, claps: 0.9, whistle: 1, harp: 1, birds: 0.15 },
};

const orchard: StyleMix = {
  waiting: { gains: { lute: 0.6, birds: 0.7 }, wall: 900 },
  harvest: { gains: { lute: 1, drum: 1, claps: 1, whistle: 1, harp: 1, birds: 0.3 }, wall: OPEN },
  ended: { gains: { lute: 0.4, wind: 0.5 }, wall: 600 },
};
for (const [name, gains] of Object.entries(seasons)) {
  orchard[name] = { gains, wall: OPEN };
  // Bad weather in the almanac: a low drone and wind under the season, and the drum down to half.
  orchard[`${name}-warn`] = { gains: { ...gains, drum: (gains.drum ?? 0) * 0.5, drone: 0.8, wind: 0.6 }, wall: 9000 };
}

const hub: StyleMix = {
  bed: { gains: { bed: 1, drone: 0.7 }, wall: OPEN },
};

export const SCORE_MIX: Record<string, StyleMix> = { hub, lantern, duel, orchard };

/** Levels of the parts against each other. The panel's music and effects volumes scale these. */
export const LEVELS = {
  music: 0.55,
  stinger: 0.75,
  effect: 0.7,
  touch: 0.35,
  /** A refusal or a failure drops the music this far for one bar, so the stinger is heard. */
  duck: 0.35,
} as const;

/** The stingers that duck the music under them. */
export const DUCKING = new Set(["refuse", "miss", "fail"]);
