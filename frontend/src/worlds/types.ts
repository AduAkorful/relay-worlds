import type { ComponentType } from "react";
import type { EpigraphLine } from "../ui/Epigraph";

/** The relay token's state. Every world's baton renders all of these. */
export type BatonState = "idle" | "yours" | "partner" | "pending" | "rejected" | "sealed";

export type BatonProps = { seed: string; state?: BatonState; size?: number; className?: string; label?: string };

export type ClueArtProps = { colors?: string[]; lit?: number; /** A brief flare when the code is solved. Art without one ignores it. */ flare?: boolean };

export type RoomType = "invitation" | "code" | "sequence" | "finale" | "guest" | "custom";

export interface RoomDef {
  key: string;
  title: string;
  heading: [string, string, string?];
  place: string;
  actor: "a" | "b" | "either" | "guest";
  type: RoomType;
  who: string;
  /** The code room's clue art. It draws the colour sequence the Signal Room publishes. */
  Clue?: ComponentType<ClueArtProps>;
  /** An optional line set under the room heading, in the world's voice. */
  epigraph?: EpigraphLine;
}

export interface World {
  id: string;
  /** The world's game. Lantern-style worlds leave it out; the run page draws the Duel's hall or Orchard's hillside. */
  kind?: "duel" | "orchard";
  name: string;
  tagline: string;
  premise: string;
  batonNoun: string;
  Baton: ComponentType<BatonProps>;
  Mark: ComponentType<{ size?: number }>;
  HeroArt: ComponentType;
  /** The picture on the hub card. Without it the card shows the baton on a glow. */
  CardArt?: ComponentType;
  rooms: RoomDef[];
  /** An optional line for the world page, in the world's voice. */
  epigraph?: EpigraphLine;
  floorNoun?: string;
  /** How to play for a world that is not Lantern's split clue. Shown in place of the split figure and the floors. */
  teach?: ComponentType;
  Finale: ComponentType<{ open: boolean; seed: string }>;
  playFinale?: (
    tl: {
      from: (target: unknown, vars: object, position?: number) => void;
      fromTo: (target: unknown, fromVars: object, toVars: object, position?: number) => void;
    },
    q: (selector: string) => Element[],
    at: number,
  ) => void;
  /**
   * Finale lines. `ended` is the heading when a run fails, with the second part in italic. `watched` replaces `won`
   * for a viewer who holds no seat, when `won` speaks to the players.
   */
  finale: { ready: [string, string]; won: [string, string]; watched?: [string, string]; ended?: [string, string]; wonEpigraph?: EpigraphLine; endedEpigraph?: EpigraphLine };
}
