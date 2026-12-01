// The score's mix table (plan 32 §3): for each style, which layers play in each state and how open the room is.
// `wall` is a low-pass cutoff in Hz; a low wall is music heard through a door. Changes land on the next bar.

export type StateMix = { gains: Record<string, number>; wall: number };

export type StyleMix = Record<string, StateMix>;

const OPEN = 20000;

const lantern: StyleMix = {
  waiting: { gains: { drone: 0.8, wind: 0.8, clock: 0.5, pulse: 0.35 }, wall: 1100 },
  floor: { gains: { drone: 0.5, wind: 0.2, pulse: 1, steps: 0.9, clock: 0.8, bell: 0.8 }, wall: 12000 },
  deep: { gains: { drone: 0.5, pulse: 1, steps: 1, clock: 0.8, toms: 1, theme: 0.75, bell: 0.6 }, wall: 14000 },
  lastTry: { gains: { drone: 0.85, heart: 1, clock: 1, pulse: 0.6 }, wall: 2600 },
  bank: { gains: { drone: 0.6, pulse: 0.5, clock: 0.5, bell: 1 }, wall: 6000 },
  finale: { gains: { pulse: 1, steps: 1, toms: 1, theme: 1, horns: 1, bell: 0.7 }, wall: OPEN },
  ended: { gains: { drone: 0.5, wind: 0.7 }, wall: 400 },
};

const duelPlay = (lead: "dawn" | "dusk"): StateMix => ({
  gains: { drum: 0.85, march: 0.75, strings: 0.85, dawn: lead === "dawn" ? 1 : 0.3, dusk: lead === "dusk" ? 1 : 0.3 },
  wall: 14000,
});

const duel: StyleMix = {
  waiting: { gains: { hall: 1, drum: 0.45, strings: 0.35 }, wall: 900 },
  dawn: duelPlay("dawn"),
  dusk: duelPlay("dusk"),
  check: { gains: { drum: 1, march: 1, strings: 1, brass: 1, tension: 0.8 }, wall: OPEN },
  clock: { gains: { drum: 0.7, strings: 0.5, tension: 1 }, wall: 9000 },
  end: { gains: { drum: 0.8, strings: 0.5, brass: 0.8, dawn: 0.7, dusk: 0.7 }, wall: OPEN },
};

const seasons: Record<string, Record<string, number>> = {
  spring: { lute: 1, birds: 0.8, fiddle: 0.8, drum: 0.5 },
  summer: { lute: 1, birds: 0.3, fiddle: 1, drum: 0.9, claps: 0.7 },
  autumn: { lute: 1, birds: 0.15, fiddle: 1, drum: 1, claps: 1, chorus: 0.8 },
};

const orchard: StyleMix = {
  waiting: { gains: { lute: 0.8, birds: 0.7, drum: 0.3 }, wall: 1200 },
  harvest: { gains: { lute: 1, drum: 1, claps: 1, fiddle: 1, chorus: 1, birds: 0.3 }, wall: OPEN },
  ended: { gains: { lute: 0.4, wind: 0.5 }, wall: 600 },
};
for (const [name, gains] of Object.entries(seasons)) {
  orchard[name] = { gains, wall: OPEN };
  // Bad weather in the almanac: a low drone and wind under the season, and the drum down to half.
  orchard[`${name}-warn`] = { gains: { ...gains, drum: (gains.drum ?? 0) * 0.5, drone: 0.8, wind: 0.6 }, wall: 9000 };
}

const hub: StyleMix = {
  bed: { gains: { bed: 1 }, wall: OPEN },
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
