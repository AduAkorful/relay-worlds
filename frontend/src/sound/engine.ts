// The score's player (plan 32 §5): one style's looping stems started together on one clock, their levels and a
// low-pass "wall" following the run's state. State changes land on the next bar line, stingers on the next eighth
// note, and a refusal ducks the music for one bar. Only the current style's files are held; a new style replaces them.
import { SCORE_STYLES, type StyleSpec } from "./manifest";
import { DUCKING, LEVELS, SCORE_MIX } from "./mix";

/** The first multiple of `unit` after `t0` that is at least `lead` seconds after `now`. */
export function nextBoundary(now: number, t0: number, unit: number, lead = 0.02): number {
  const k = Math.ceil((now + lead - t0) / unit - 1e-9);
  return t0 + Math.max(0, k) * unit;
}

/** The gain of a stem in a state; a stem the state does not name is silent. */
export function stemGain(style: string, state: string, stem: string): number {
  return SCORE_MIX[style]?.[state]?.gains[stem] ?? 0;
}

const barOf = (s: StyleSpec) => s.loop / s.bars;
const eighthOf = (s: StyleSpec) => 30 / s.bpm;

type Loaded = { style: string; stems: Map<string, AudioBuffer>; stingers: Map<string, AudioBuffer>; intro: AudioBuffer | null };

export type Fetcher = (url: string) => Promise<ArrayBuffer | null>;

export function createScore(opts: { base: string; ext: () => string; fetch: Fetcher; introOnce: () => boolean }) {
  let ctx: AudioContext | null = null;
  let musicOut: AudioNode | null = null;
  let stingOut: AudioNode | null = null;
  let loaded: Loaded | null = null;
  let loading: { style: string; done: Promise<Loaded> } | null = null;
  // What is playing now.
  let style = "";
  let state = "";
  let t0 = 0;
  let sources: AudioBufferSourceNode[] = [];
  const gains = new Map<string, GainNode>();
  let wall: BiquadFilterNode | null = null;
  let duck: GainNode | null = null;
  let bus: GainNode | null = null;
  let generation = 0;

  async function decode(url: string): Promise<AudioBuffer | null> {
    if (!ctx) return null;
    const data = await opts.fetch(url);
    if (!data) return null;
    try { return await ctx.decodeAudioData(data); } catch { return null; }
  }

  function load(id: string, withIntro: boolean): Promise<Loaded> {
    if (loaded?.style === id && (!withIntro || loaded.intro)) return Promise.resolve(loaded);
    if (loading?.style === id) return loading.done;
    const spec = SCORE_STYLES[id];
    const e = opts.ext();
    const file = (name: string) => decode(`${opts.base}/${id}/${name}.${e}`);
    const next: Loaded = { style: id, stems: new Map(), stingers: new Map(), intro: null };
    const done = Promise.all([
      ...(spec?.stems ?? []).map(async (s) => { const b = await file(s); if (b) next.stems.set(s, b); }),
      ...(spec?.stingers ?? []).map(async (s) => { const b = await file(s); if (b) next.stingers.set(s, b); }),
      withIntro && spec?.intro ? file("intro").then((b) => { next.intro = b; }) : Promise.resolve(),
    ]).then(() => {
      loading = null;
      loaded = next; // the previous style's buffers are let go
      return next;
    });
    loading = { style: id, done };
    return done;
  }

  function teardown(fade = 0.6) {
    if (!ctx || !bus) return;
    const old = bus, olds = sources;
    old.gain.setTargetAtTime(0, ctx.currentTime, fade / 4);
    setTimeout(() => { for (const s of olds) { try { s.stop(); } catch { /* already stopped */ } } old.disconnect(); }, fade * 1000 + 300);
    sources = [];
    gains.clear();
    bus = wall = duck = null;
  }

  function apply(next: string, when: number, glide = 0.15) {
    if (!wall) return;
    for (const [stem, g] of gains) {
      g.gain.cancelScheduledValues(when);
      g.gain.setTargetAtTime(stemGain(style, next, stem), when, glide);
    }
    const w = SCORE_MIX[style]?.[next]?.wall ?? 20000;
    wall.frequency.cancelScheduledValues(when);
    wall.frequency.setTargetAtTime(w, when, glide * 2);
  }

  async function begin(c: AudioContext, id: string, from: string, gen: number) {
    const intro = !!SCORE_STYLES[id]?.intro && opts.introOnce();
    const set = await load(id, intro);
    if (gen !== generation || !musicOut || set.stems.size === 0) return;
    const spec = SCORE_STYLES[id]!;
    bus = c.createGain();
    bus.gain.value = 0;
    duck = c.createGain();
    wall = c.createBiquadFilter();
    wall.type = "lowpass";
    wall.Q.value = 0.7;
    wall.frequency.value = SCORE_MIX[id]?.[from]?.wall ?? 20000;
    duck.connect(wall).connect(bus).connect(musicOut);
    const now = c.currentTime + 0.08;
    let fadeIn = 1.2;
    if (intro && set.intro) {
      const src = c.createBufferSource();
      src.buffer = set.intro;
      src.connect(bus);
      src.start(now);
      sources.push(src);
      t0 = now + spec.intro!.bedAt;
      fadeIn = 0.05;
      set.intro = null; // played once a visit; let it go
    } else {
      t0 = now;
    }
    for (const [stem, buf] of set.stems) {
      const g = c.createGain();
      g.gain.value = stemGain(id, from, stem);
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = spec.pad;
      src.loopEnd = spec.pad + spec.loop;
      src.connect(g).connect(duck);
      src.start(t0, spec.pad);
      gains.set(stem, g);
      sources.push(src);
    }
    bus.gain.setTargetAtTime(LEVELS.music, now, fadeIn / 3);
  }

  return {
    get style() { return style; },
    get state() { return state; },
    /** Wires the player to its outputs. Nothing loads before this. */
    attach(c: AudioContext, music: AudioNode, stingers: AudioNode) {
      ctx = c;
      musicOut = music;
      stingOut = stingers;
    },
    /** Plays `id` in `next`: a new style fades the old one out and starts fresh; the same style moves on the next bar. */
    play(id: string, next: string) {
      if (!ctx) return;
      if (id === style && bus) {
        if (next !== state) { state = next; apply(next, nextBoundary(ctx.currentTime, t0, barOf(SCORE_STYLES[id]!), 0.05)); }
        return;
      }
      generation++;
      teardown();
      style = id;
      state = next;
      void begin(ctx, id, next, generation);
    },
    /** Loads a style's stingers without playing its loops: effects on, music off. */
    prepare(id: string) {
      if (ctx && loaded?.style !== id) void load(id, false);
    },
    stop() {
      generation++;
      teardown();
      style = "";
      state = "";
    },
    /**
     * A stinger from the current style. While the loops play it lands on the next eighth note, and a refusal ducks
     * the music for a bar. Returns false when that stinger is not loaded.
     */
    cue(name: string): boolean {
      const buf = loaded?.stingers.get(name);
      if (!ctx || !stingOut || !buf) return false;
      const spec = SCORE_STYLES[loaded!.style];
      const playing = !!bus && loaded!.style === style && spec;
      const when = playing ? nextBoundary(ctx.currentTime, t0, eighthOf(spec!), 0.03) : ctx.currentTime + 0.01;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(stingOut);
      src.start(when);
      if (playing && duck && DUCKING.has(name)) {
        duck.gain.cancelScheduledValues(when);
        duck.gain.setTargetAtTime(LEVELS.duck, when, 0.03);
        duck.gain.setTargetAtTime(1, when + barOf(spec!), 0.25);
      }
      return true;
    },
  };
}
