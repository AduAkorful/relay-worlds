import { useId } from "react";
import { RunFlame } from "../flame/RunFlame";
import "./lantern.css";
import { PALETTE } from "../lantern/generate";
import type { BatonProps, World } from "./types";

function FlameBaton({ seed, state = "idle", size = 80, className, label }: BatonProps) {
  return <RunFlame seed={seed} state={state} size={size} className={className} label={label} />;
}

function LanternMark({ size = 26 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path d="M12 4h8M16 1v3" stroke="var(--frame)" strokeWidth="1.6" strokeLinecap="round" fill="none" />
      <path d="M9 9h14l-1.6 3H10.6z" fill="var(--frame)" />
      <rect x="10.5" y="12" width="11" height="13" rx="2" fill="none" stroke="var(--frame)" strokeWidth="1.6" />
      <path d="M16 23c-2.2 0-3.2-1.6-3.2-3.1 0-2.2 2.1-3.1 3.2-5.9 1.1 2.8 3.2 3.7 3.2 5.9 0 1.5-1 3.1-3.2 3.1z" fill="var(--turn)" />
      <path d="M9.5 25h13" stroke="var(--frame)" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

/** A lamp the lantern shows unlit. It could be any letter. */
export const DARK = "dark";

/**
 * The lantern: glass panes in a black-iron frame under a pierced roof, hung from a bail.
 * Each pane glows with one colour of the clue, in order, with its colour named under it. A dark pane stays sooty.
 */
export function Lantern({ lit, colors = [], flare = false }: { lit?: number; colors?: string[]; flare?: boolean }) {
  const uid = useId().replace(/:/g, "");
  const glow = lit ?? colors.length;
  const n = Math.max(colors.length, 1);
  const PANE = 56, POST = 8, M = 18;
  const inner = n * PANE + (n + 1) * POST;
  const W = inner + M * 2;
  const cx = W / 2;
  const left = M, right = M + inner;
  const glassTop = 74, glassBottom = 168;
  const labelled = colors.length > 0;
  const H = labelled ? 222 : 204;
  return (
    <div className={`lantern${flare ? " is-flare" : ""}`} style={{ ["--panes" as string]: colors.length }} aria-label={colors.length ? `The lantern shows ${colors.join(", ")}` : "The lantern"} role="img">
      <svg className="lantern-svg" viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-iron`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--lantern-iron-hi)" />
            <stop offset="1" stopColor="var(--lantern-iron)" />
          </linearGradient>
          {colors.map((color, index) => color === DARK ? (
            <radialGradient key={index} id={`${uid}-g${index}`} cx="50%" cy="40%" r="75%">
              <stop offset="0" stopColor="#3a3026" />
              <stop offset="1" stopColor="#0d0a07" />
            </radialGradient>
          ) : (
            <radialGradient key={index} id={`${uid}-g${index}`} cx="50%" cy="58%" r="70%">
              <stop offset="0" stopColor={index < glow ? "#fff6dc" : swatch(color)} stopOpacity={index < glow ? 0.7 : 0.25} />
              <stop offset="0.22" stopColor={swatch(color)} stopOpacity={index < glow ? 1 : 0.35} />
              <stop offset="1" stopColor={swatch(color)} stopOpacity={index < glow ? 0.78 : 0.12} />
            </radialGradient>
          ))}
        </defs>
        <ellipse className="lantern-halo" cx={cx} cy={(glassTop + glassBottom) / 2} rx={inner * 0.62} ry={70} />
        {/* The bail and the ring it hangs from. */}
        <path d={`M${cx - inner * 0.22} 46 C ${cx - inner * 0.22} 14, ${cx + inner * 0.22} 14, ${cx + inner * 0.22} 46`} fill="none" stroke={`url(#${uid}-iron)`} strokeWidth="4" strokeLinecap="round" />
        <circle cx={cx} cy={13} r={8} fill="none" stroke={`url(#${uid}-iron)`} strokeWidth="3.5" />
        {/* The roof, pierced with vents, and its finial. */}
        <rect x={cx - 9} y={28} width={18} height={14} rx={3} fill={`url(#${uid}-iron)`} />
        <path d={`M${cx - inner * 0.3} 40 H ${cx + inner * 0.3} L ${right + 12} 66 H ${left - 12} Z`} fill={`url(#${uid}-iron)`} />
        {Array.from({ length: Math.max(3, n + 1) }, (_, index) => {
          const vents = Math.max(3, n + 1);
          const x = cx - inner * 0.24 + (index * inner * 0.48) / (vents - 1);
          return <circle key={index} className="lantern-vent" cx={x} cy={55} r={2.4} />;
        })}
        <rect x={left - 6} y={64} width={inner + 12} height={10} rx={2} fill={`url(#${uid}-iron)`} />
        {/* The glass. */}
        {colors.map((color, index) => {
          const x = left + POST + index * (PANE + POST);
          const arch = `M${x} ${glassBottom} V ${glassTop + 22} A ${PANE / 2} 22 0 0 1 ${x + PANE} ${glassTop + 22} V ${glassBottom} Z`;
          return (
            <g key={`${color}-${index}`} className={`lantern-pane${color === DARK ? " is-dark" : index < glow ? " is-lit" : ""}`} style={{ ["--i" as string]: index }}>
              <path d={arch} className="lantern-glass" fill={`url(#${uid}-g${index})`} />
              <path d={`M${x + 9} ${glassBottom - 10} V ${glassTop + 26}`} className="lantern-sheen" />
              <text x={x + PANE / 2} y={glassTop + 20} className="lantern-index" textAnchor="middle">{index + 1}</text>
            </g>
          );
        })}
        {Array.from({ length: n + 1 }, (_, index) => (
          <rect key={index} x={left + index * (PANE + POST)} y={glassTop - 2} width={POST} height={glassBottom - glassTop + 4} fill={`url(#${uid}-iron)`} />
        ))}
        {colors.length === 0 && <rect x={left + POST} y={glassTop} width={inner - POST * 2} height={glassBottom - glassTop} className="lantern-glass is-empty" />}
        {/* The foot. */}
        <rect x={left - 6} y={glassBottom} width={inner + 12} height={10} rx={2} fill={`url(#${uid}-iron)`} />
        <path d={`M${left + 4} ${glassBottom + 10} H ${right - 4} L ${right + 10} ${glassBottom + 26} H ${left - 10} Z`} fill={`url(#${uid}-iron)`} />
        {labelled && colors.map((color, index) => (
          <text key={index} x={left + POST + index * (PANE + POST) + PANE / 2} y={H - 8} className={`lantern-label${color === DARK ? " is-dark" : ""}`} textAnchor="middle">{color}</text>
        ))}
      </svg>
    </div>
  );
}

export function VaultDoor({ open = true, seed }: { open?: boolean; seed: string }) {
  return (
    <div className={`vault ${open ? "is-open" : "is-closed"}`} aria-hidden="true">
      <div className="vault-rays" />
      <svg className="vault-rings" viewBox="0 0 300 300">
        {[140, 112, 84].map((radius, index) => (
          <g key={radius} className={`vault-ring ring-${index}`} transform={open ? `rotate(${[18, -32, 48][index]} 150 150)` : undefined}>
            <circle cx="150" cy="150" r={radius} fill="none" stroke="var(--frame)" strokeWidth={index === 0 ? 3 : 2} opacity={0.9 - index * 0.15} />
            {Array.from({ length: 24 - index * 6 }, (_, tick) => {
              const angle = (tick / (24 - index * 6)) * Math.PI * 2;
              const inner = radius - 7;
              return <line key={tick} x1={150 + Math.cos(angle) * inner} y1={150 + Math.sin(angle) * inner} x2={150 + Math.cos(angle) * radius} y2={150 + Math.sin(angle) * radius} stroke="var(--frame)" strokeWidth="1.4" opacity="0.7" />;
            })}
          </g>
        ))}
      </svg>
      <div className="vault-door" />
      <div className="vault-core"><RunFlame seed={seed} size={open ? 74 : 54} state={open ? "sealed" : "yours"} /></div>
    </div>
  );
}

function swatch(name: string): string {
  return PALETTE.find((item) => item.name === name)?.hex ?? "transparent";
}

function LanternHero() {
  return (
    <div className="hero-lantern" aria-hidden="true">
      <div className="hero-halo" />
      <div className="hero-frame">
        <div className="hero-cap" />
        <div className="hero-glass"><RunFlame seed="house" size={120} state="yours" /></div>
        <div className="hero-foot" />
      </div>
    </div>
  );
}

export const lantern: World = {
  id: "lantern",
  name: "The Lantern Relay",
  tagline: "One of you sees the lamps, the other holds the keeper's ledger. Work out the signal, then the levers.",
  premise: "One light. Two hands.",
  batonNoun: "light",
  Baton: FlameBaton,
  Mark: LanternMark,
  HeroArt: LanternHero,
  epigraph: { text: "A light shared is not a light halved. Ask any two who have carried one through the dark.", cite: "The Keeper's Ledger" },
  floorNoun: "floor",
  rooms: [
    { key: "invitation", title: "The invitation", heading: ["A place is set ", "for you."], place: "The invitation", actor: "b", type: "invitation", who: "Player B accepts", epigraph: { text: "Two cups, two chairs, and one candle on the table between them.", cite: "The Keeper's Ledger, the first entry" } },
    { key: "signal", title: "The Lantern Signal", heading: ["The ", "Lantern", " Signal"], place: "The Signal Room", actor: "a", type: "code", who: "Player A decodes", Clue: Lantern, epigraph: { text: "The lantern speaks only in colours. Only one of you keeps the ledger that reads them.", cite: "The Keeper's Ledger" } },
    { key: "switches", title: "The switches", heading: ["The ", "{n}", " switches"], place: "The Switch Room", actor: "b", type: "sequence", who: "Player B aligns", epigraph: { text: "Turn them in the order the light remembers, not the order your hand prefers.", cite: "The Keeper's Ledger" } },
    { key: "vault", title: "The vault", heading: ["The ", "vault"], place: "The Vault", actor: "either", type: "finale", who: "Either player opens", epigraph: { text: "What was carried together opens together.", cite: "Words cut above the vault" } },
    { key: "bonus", title: "The keeper's epilogue", heading: ["The keeper's ", "epilogue"], place: "The keeper's epilogue", actor: "guest", type: "guest", who: "A guest room" },
  ],
  Finale: ({ open, seed }) => <VaultDoor open={open} seed={seed} />,
  playFinale: (tl, q, at) => {
    tl.from(q(".ring-0"), { rotation: -40, svgOrigin: "150 150", duration: 0.5, ease: "lk.settle" }, at);
    tl.from(q(".ring-1"), { rotation: 50, svgOrigin: "150 150", duration: 0.5, ease: "lk.settle" }, at + 0.25);
    tl.from(q(".ring-2"), { rotation: -60, svgOrigin: "150 150", duration: 0.5, ease: "lk.settle" }, at + 0.5);
    tl.from(q(".vault-door"), { opacity: 0, scale: 0.5, duration: 0.5, ease: "lk.arrive" }, at + 0.85);
    tl.from(q(".vault-rays"), { opacity: 0, duration: 0.8, ease: "lk.arrive" }, at + 0.95);
    tl.fromTo(q(".vault-core .run-flame"), { y: 70, scale: 0.5, opacity: 0.6 }, { y: 0, scale: 1, opacity: 1, duration: 0.9, ease: "lk.land" }, at + 1.05);
  },
  finale: { ready: ["The relay is ", "aligned."], won: ["The vault is ", "open."], ended: ["The light ", "went out."],
    wonEpigraph: { text: "And the light, passed from hand to hand, reached the far door still burning.", cite: "The Keeper's Ledger, the last entry" },
    endedEpigraph: { text: "Every lamp goes out at last. The ledger still keeps the names of the two who tried.", cite: "The Keeper's Ledger" },
  },
};
