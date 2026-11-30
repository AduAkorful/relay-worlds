import { RunFlame } from "../flame/RunFlame";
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

export function Lantern({ lit, colors = [] }: { lit?: number; colors?: string[] }) {
  const glow = lit ?? colors.length;
  return (
    <div className="lantern" style={{ ["--panes" as string]: colors.length }} aria-label={colors.length ? `The lantern shows ${colors.join(", ")}` : "The lantern"} role="img">
      <div className="lantern-ring" aria-hidden="true" />
      <div className="lantern-cap" aria-hidden="true" />
      <div className="lantern-body">
        {colors.map((color, index) => (
          <div key={`${color}-${index}`} className={`pane ${index < glow ? "is-lit" : ""}`} style={{ ["--glass" as string]: swatch(color) }}>
            <span className="pane-index">{index + 1}</span>
            <span className="pane-color">{color}</span>
          </div>
        ))}
      </div>
      <div className="lantern-base" aria-hidden="true" />
      <div className="cast-light" aria-hidden="true">
        {colors.map((color, index) => (
          <i key={`${color}-${index}`} style={{ ["--glass" as string]: index < glow ? swatch(color) : "transparent" }} />
        ))}
      </div>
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
  tagline: "Decode a lantern's signal, align four switches, open the vault.",
  premise: "One light. Two hands.",
  batonNoun: "light",
  Baton: FlameBaton,
  Mark: LanternMark,
  HeroArt: LanternHero,
  epigraph: { text: "A light shared is not a light halved. Ask any two who have carried one through the dark.", cite: "The Keeper's Ledger" },
  floorNoun: "floor",
  rooms: [
    { key: "invitation", title: "The invitation", heading: ["A place is set ", "for you."], place: "The invitation", actor: "b", type: "invitation", who: "Player B accepts", epigraph: { text: "Two cups, two chairs, and one candle on the table between them.", cite: "The Keeper's Ledger, the first entry" } },
    { key: "signal", title: "The Lantern Signal", heading: ["The ", "Lantern", " Signal"], place: "The Signal Room", actor: "a", type: "code", who: "Player A decodes", Clue: Lantern, epigraph: { text: "The lantern speaks only in colours. Only one of you was taught its alphabet.", cite: "The Keeper's Ledger" } },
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
