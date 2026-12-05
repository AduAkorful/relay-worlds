import { PieceFigure } from "../duel/pieces";
import type { BatonProps, World } from "./types";
import "./duel.css";

/** The relay token in the Duel: a round shield with two crossed blades. It takes the shell's states. */
function ShieldBaton({ state = "idle", size = 80, className = "", label }: BatonProps) {
  return (
    <svg className={`duel-baton is-${state} ${className}`.trim()} width={size} height={size} viewBox="0 0 80 80" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <circle className="duel-baton-glow" cx="40" cy="40" r="38" />
      <circle className="duel-baton-rim" cx="40" cy="40" r="30" />
      <circle className="duel-baton-face" cx="40" cy="40" r="25" />
      <path className="duel-baton-blade" d="M24 56 L54 22 M56 56 L26 22" />
      <path className="duel-baton-guard" d="M27 49 L34 56 M53 49 L46 56" />
    </svg>
  );
}

function CrossedMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect x="5" y="5" width="11" height="11" fill="var(--frame-dim)" />
      <rect x="16" y="16" width="11" height="11" fill="var(--frame-dim)" />
      <rect x="5" y="5" width="22" height="22" fill="none" stroke="var(--frame)" strokeWidth="1.4" />
      <path d="M8 25 L24 8 M24 25 L8 8" stroke="var(--turn)" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/** Two kings face each other across a strip of the hall's floor. */
function DuelHero() {
  return (
    <div className="hero-duel" aria-hidden="true">
      <div className="hero-duel-torch" />
      <div className="hero-duel-floor">{Array.from({ length: 8 }, (_, i) => <i key={i} />)}</div>
      <div className="hero-duel-kings">
        <PieceFigure kind="k" army="dawn" size={96} />
        <PieceFigure kind="k" army="dusk" size={96} className="is-facing" />
      </div>
    </div>
  );
}

/** The hub card: a Dawn king faces a Dusk queen across a strip of the board. */
function DuelCard() {
  return (
    <div className="duel-card" aria-hidden="true">
      <div className="duel-card-kings">
        <PieceFigure kind="k" army="dawn" size={64} />
        <PieceFigure kind="q" army="dusk" size={64} className="is-facing" />
      </div>
      <div className="duel-card-floor">{Array.from({ length: 16 }, (_, i) => <i key={i} className={(Math.floor(i / 8) + i) % 2 ? "is-dark" : ""} />)}</div>
    </div>
  );
}

/** The finale: the game's plaque goes up on the trophy wall, under a fallen king. */
function TrophyWall({ open }: { open: boolean; seed: string }) {
  return (
    <div className={`duel-wall ${open ? "is-open" : "is-closed"}`} aria-hidden="true">
      <div className="duel-wall-stones">{Array.from({ length: 12 }, (_, i) => <i key={i} />)}</div>
      <div className="duel-wall-light" />
      <div className="duel-wall-plaque">
        <svg className="duel-wall-laurel" viewBox="0 0 120 60">
          {[0, 1, 2, 3, 4].map((leaf) => (
            <g key={leaf}>
              <ellipse cx={30 - leaf * 4} cy={44 - leaf * 7} rx="7" ry="3" transform={`rotate(${-40 + leaf * 12} ${30 - leaf * 4} ${44 - leaf * 7})`} />
              <ellipse cx={90 + leaf * 4} cy={44 - leaf * 7} rx="7" ry="3" transform={`rotate(${40 - leaf * 12} ${90 + leaf * 4} ${44 - leaf * 7})`} />
            </g>
          ))}
        </svg>
        <span className="duel-wall-line" />
        <span className="duel-wall-line is-short" />
      </div>
      <div className="duel-wall-king"><PieceFigure kind="k" army="dusk" size={58} /></div>
    </div>
  );
}

function DuelTeach() {
  return (
    <div className="duel-teach">
      <ul>
        <li>Player A invites and leads the Dawn army (white). Player B accepts and leads the Dusk army (black). Dawn moves first.</li>
        <li>It is chess, the game you know, with the usual rules: castling, en passant, promotion, check, checkmate and stalemate. A draw comes from stalemate, too little material to mate, the same position three times, fifty moves without a capture or a pawn move, or an offer the other player accepts.</li>
        <li>Each move has a clock, shown when you start a game. After it runs out, a short grace covers signing and the block. A move after the grace is refused, and the waiting player may claim the game on time.</li>
        <li>There are no hints and no suggested moves. The pieces speak, but only about what both players can see.</li>
      </ul>
      <p><b>Ready the hall.</b> Before the first move, each player approves one session key in Adena. It lets this page sign your moves in this world's hall, so a move needs no popup. It lasts six hours and can only spend a capped amount on fees. It cannot move your tokens or call anything else. Anyone who copies this browser's storage could play your Duel games until it expires.</p>
      <p>The page checks a move before signing it, because a refused move still costs its fee.</p>
    </div>
  );
}

export const duel: World = {
  id: "duel",
  kind: "duel",
  name: "The Duel",
  tagline: "Chess for two wallets, with a clock on every move.",
  premise: "Dawn against Dusk. A game of chess.",
  batonNoun: "challenge",
  Baton: ShieldBaton,
  Mark: CrossedMark,
  HeroArt: DuelHero,
  CardArt: DuelCard,
  teach: DuelTeach,
  epigraph: { text: "Two came to the hall with one quarrel between them, and agreed to settle it on the floor.", cite: "The Hall Chronicle" },
  floorNoun: "game",
  rooms: [
    { key: "invitation", title: "The challenge", heading: ["A challenge is ", "laid down."], place: "The challenge", actor: "b", type: "invitation", who: "Player B accepts", epigraph: { text: "A glove on the table is a question. Picking it up is the answer.", cite: "The Hall Chronicle, the first page" } },
    { key: "hall", title: "The hall", heading: ["The ", "hall"], place: "The Hall", actor: "either", type: "custom", who: "Both play, Dawn first", epigraph: { text: "The floor keeps no favourites. It only keeps the score.", cite: "The Hall Chronicle" } },
    { key: "vault", title: "The verdict", heading: ["The ", "verdict"], place: "The Door", actor: "either", type: "finale", who: "Either player records it", epigraph: { text: "The game is over when the hall says so, and not one breath before.", cite: "Words cut above the door" } },
    { key: "bonus", title: "The trophy wall", heading: ["The trophy ", "wall"], place: "The trophy wall", actor: "guest", type: "guest", who: "A guest room" },
  ],
  Finale: ({ open, seed }) => <TrophyWall open={open} seed={seed} />,
  playFinale: (tl, q, at) => {
    tl.from(q(".duel-wall-light"), { opacity: 0, duration: 0.7, ease: "lk.arrive" }, at);
    tl.from(q(".duel-wall-plaque"), { y: -36, opacity: 0, duration: 0.6, ease: "lk.land" }, at + 0.2);
    tl.from(q(".duel-wall-laurel ellipse"), { scale: 0, transformOrigin: "50% 50%", stagger: 0.04, duration: 0.3, ease: "lk.settle" }, at + 0.55);
    tl.fromTo(q(".duel-wall-king"), { rotation: 0 }, { rotation: -78, transformOrigin: "50% 100%", duration: 0.7, ease: "lk.settle" }, at + 0.3);
  },
  finale: {
    ready: ["The game is ", "decided."],
    won: ["Your names are ", "on the wall."],
    watched: ["Their names are ", "on the wall."],
    wonEpigraph: { text: "Win or lose, both names go up. The wall remembers the game, not only the winner.", cite: "The Hall Chronicle, the last page" },
  },
};
