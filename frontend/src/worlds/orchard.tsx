import { TreeFigure, TreeShape, LEAF } from "../orchard/trees";
import { TREE_RULE } from "../orchard/explain";
import type { BatonProps, World } from "./types";
import "./orchard.css";

/** The relay token in Orchard: a seed packet with a sprout on its face. It takes the shell's states. */
function PacketBaton({ state = "idle", size = 80, className = "", label }: BatonProps) {
  return (
    <svg className={`orchard-baton is-${state} ${className}`.trim()} width={size} height={size} viewBox="0 0 80 80" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle className="orchard-baton-glow" cx="40" cy="40" r="38" />
      <path className="orchard-baton-paper" d="M22 16 H58 L56 64 H24 Z" />
      <path className="orchard-baton-flap" d="M22 16 L40 26 L58 16" />
      <path className="orchard-baton-stem" d="M40 56 V40" />
      <path className="orchard-baton-leaf" d="M40 44 C33 43 30 37 31 33 C37 33 40 38 40 44 Z M40 41 C46 40 50 35 49 30 C43 31 40 35 40 41 Z" />
      <path className="orchard-baton-soil" d="M31 57 Q40 53 49 57" />
    </svg>
  );
}

function SproutMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M3 25 Q16 17 29 25" fill="none" stroke="var(--frame)" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M16 21 V12" stroke="var(--frame)" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M16 15 C11 15 9 11 9.5 8 C14 8 16 11 16 15 Z" fill="var(--sealed)" />
      <path d="M16 13 C20 12.5 23 9 22.5 6 C18.5 6.5 16 9.5 16 13 Z" fill="var(--sealed)" />
      <circle cx="23" cy="20" r="2.4" fill="var(--turn)" />
    </svg>
  );
}

/** A hillside at the hour the world is in: four trees in depth, a stream, the far hills. */
function Hillside({ variant }: { variant: "hero" | "card" }) {
  const card = variant === "card";
  return (
    <svg className={`orchard-scene is-${variant}`} viewBox={card ? "0 0 240 120" : "0 0 420 300"} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      {card ? (
        <>
          <path className="orchard-far" d="M0 56 Q60 34 120 50 T240 44 V120 H0 Z" />
          <path className="orchard-near" d="M0 72 Q80 56 150 66 T240 62 V120 H0 Z" />
          <path className="orchard-stream" d="M-10 104 C50 92 90 112 140 98 S210 90 250 100" />
          <TreeShape kind="apple" x={70} y={86} s={0.62} grown={4} leaf={LEAF[1]} />
          <TreeShape kind="cherry" x={170} y={82} s={0.58} grown={3} />
        </>
      ) : (
        <>
          <circle className="orchard-sun" cx="320" cy="78" r="34" />
          <path className="orchard-far" d="M0 128 Q90 92 190 116 T420 104 V300 H0 Z" />
          <path className="orchard-near" d="M0 168 Q120 136 240 156 T420 150 V300 H0 Z" />
          <path className="orchard-stream" d="M-20 248 C70 222 140 262 220 236 S350 214 440 232" />
          <path className="orchard-stream-hi" d="M-20 248 C70 222 140 262 220 236 S350 214 440 232" />
          <TreeShape kind="pine" x={92} y={168} s={0.62} grown={1} />
          <TreeShape kind="hive" x={300} y={176} s={0.62} />
          <TreeShape kind="cherry" x={210} y={200} s={0.86} grown={3} />
          <TreeShape kind="apple" x={110} y={270} s={1.08} grown={6} leaf={LEAF[1]} />
          <TreeShape kind="apple" x={338} y={262} s={1} grown={3} leaf={LEAF[1]} />
        </>
      )}
    </svg>
  );
}

const HillsideHero = () => <div className="hero-orchard"><Hillside variant="hero" /></div>;
const HillsideCard = () => <div className="orchard-card"><Hillside variant="card" /></div>;

/** The finale: the harvest goes to the cider press, and the press comes down. */
function CiderPress({ open }: { open: boolean; seed: string }) {
  return (
    <div className={`orchard-press ${open ? "is-open" : "is-closed"}`} aria-hidden="true">
      <div className="orchard-press-light" />
      <svg viewBox="0 0 200 200">
        <rect className="orchard-press-frame" x="44" y="30" width="10" height="138" />
        <rect className="orchard-press-frame" x="146" y="30" width="10" height="138" />
        <rect className="orchard-press-frame" x="38" y="24" width="124" height="12" rx="2" />
        <rect className="orchard-press-screw" x="96" y="36" width="8" height="46" />
        <g className="orchard-press-plate"><rect x="62" y="82" width="76" height="10" rx="2" /><rect className="orchard-press-wheel" x="74" y="28" width="52" height="5" rx="2.5" /></g>
        <path className="orchard-press-tub" d="M60 110 H140 L134 160 H66 Z" />
        <g className="orchard-press-apples">
          {[[76, 118], [90, 116], [104, 118], [118, 116], [124, 121], [84, 108], [98, 106], [112, 108]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="7" />)}
        </g>
        <path className="orchard-press-spout" d="M134 150 H150 V156" />
        <path className="orchard-press-cider" d="M150 158 Q151 168 150 176" />
        <rect className="orchard-press-mug" x="140" y="172" width="20" height="18" rx="3" />
        <rect className="orchard-press-ground" x="20" y="168" width="160" height="6" rx="3" />
      </svg>
    </div>
  );
}

function OrchardTeach() {
  return (
    <div className="orchard-teach">
      <p>Two growers share one hillside of mounds joined by footpaths, with a stream running across it. Everything is in plain sight: the hillside, both seed pouches, and the whole almanac of weather for the year.</p>
      <ul>
        <li>Eight seasons. Each season both players plant one tree from their own pouch of three packets, and draw a new packet. Player A plants first in odd seasons and Player B in even seasons.</li>
        <li>A mound's neighbours are the mounds its footpaths lead to. Mounds beside the stream are by the stream.</li>
        <li>When both have planted, the season's weather strikes where the almanac says.</li>
        <li>The harvest after the eighth season is your score, shared by both of you. A run ends early only if the tier's block budget runs out.</li>
      </ul>
      <dl className="orchard-teach-rules">
        <div><dt><TreeFigure kind="apple" size={34} grown={3} /> Apple</dt><dd>{TREE_RULE.apple}</dd></div>
        <div><dt><TreeFigure kind="cherry" size={34} grown={2} /> Cherry</dt><dd>{TREE_RULE.cherry}</dd></div>
        <div><dt><TreeFigure kind="pine" size={34} grown={4} /> Pine</dt><dd>{TREE_RULE.pine}</dd></div>
        <div><dt><TreeFigure kind="hive" size={34} /> Hive</dt><dd>{TREE_RULE.hive}</dd></div>
      </dl>
      <dl className="orchard-teach-rules is-weather">
        <div><dt>Frost</dt><dd>Every cherry in its patch loses half its cherries for good, unless a pine stands next to it.</dd></div>
        <div><dt>Flood</dt><dd>Hives by running water in its stretch are washed away, and the mound is free again.</dd></div>
        <div><dt>Drought</dt><dd>Its stretch of the stream dries for good. Those mounds are no longer by the stream.</dd></div>
        <div><dt>Fair</dt><dd>Nothing happens.</dd></div>
      </dl>
      <p>Before you sign, the page shows what your tree would grow and what the season's weather would then do. The chain counts the harvest.</p>
      <p><b>Ready the hillside.</b> Each player can approve one session key in Adena. It lets this page sign your plantings and the harvest book for six hours with no popup. It has a capped amount for fees and storage, and it cannot move your tokens or call anything else. Anyone who copies this browser's storage could plant on your turns until it expires. Without a key, each planting is one approval in Adena.</p>
    </div>
  );
}

export const orchard: World = {
  id: "orchard",
  kind: "orchard",
  name: "Orchard",
  tagline: "Plant one hillside together over eight seasons, with the weather written down in advance.",
  premise: "Two growers, one hillside, a year of weather you can read ahead.",
  batonNoun: "seed packet",
  Baton: PacketBaton,
  Mark: SproutMark,
  HeroArt: HillsideHero,
  CardArt: HillsideCard,
  teach: OrchardTeach,
  epigraph: { text: "The almanac does not ask what you hoped to grow. It only tells you what is coming.", cite: "The Grower's Almanac" },
  floorNoun: "hillside",
  rooms: [
    { key: "invitation", title: "The invitation", heading: ["A hillside is ", "offered."], place: "The gate", actor: "b", type: "invitation", who: "Player B accepts", epigraph: { text: "Nobody plants an orchard alone. Somebody has to hold the other end of the line.", cite: "The Grower's Almanac, the first leaf" } },
    { key: "hillside", title: "The hillside", heading: ["The ", "hillside"], place: "The hillside", actor: "either", type: "custom", who: "Both plant, a season at a time", epigraph: { text: "A tree is a promise to a neighbour you have not met yet.", cite: "The Grower's Almanac" } },
    { key: "vault", title: "The harvest", heading: ["The ", "harvest"], place: "The harvest book", actor: "either", type: "finale", who: "Either player records it", epigraph: { text: "Count the baskets, not the blossoms.", cite: "Words burned into the barn door" } },
    { key: "bonus", title: "The cider press", heading: ["The cider ", "press"], place: "The cider press", actor: "guest", type: "guest", who: "A guest room" },
  ],
  Finale: ({ open, seed }) => <CiderPress open={open} seed={seed} />,
  playFinale: (tl, q, at) => {
    tl.from(q(".orchard-press-light"), { opacity: 0, duration: 0.7, ease: "lk.arrive" }, at);
    tl.from(q(".orchard-press-apples circle"), { y: -60, opacity: 0, stagger: 0.06, duration: 0.45, ease: "lk.land" }, at + 0.1);
    tl.fromTo(q(".orchard-press-plate"), { y: 0 }, { y: 14, duration: 0.6, ease: "lk.settle" }, at + 0.7);
    tl.from(q(".orchard-press-cider"), { opacity: 0, scaleY: 0, transformOrigin: "50% 0%", duration: 0.5, ease: "lk.arrive" }, at + 1.1);
  },
  finale: {
    ready: ["The harvest is ", "in."],
    won: ["Your harvest is ", "in the book."],
    watched: ["Their harvest is ", "in the book."],
    ended: ["The season ", "ran out."],
    wonEpigraph: { text: "What the two of you grew is written down now, and the press does the rest.", cite: "The Grower's Almanac, the last leaf" },
    endedEpigraph: { text: "Some years the frost wins and some years the clock does. The hill will be there next spring.", cite: "The Grower's Almanac" },
  },
};
