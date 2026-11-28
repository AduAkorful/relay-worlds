import type { ComponentType } from "react";
import type { EpigraphLine } from "../ui/Epigraph";

/** The relay token's state. Every world's baton renders all of these. */
export type BatonState = "idle" | "yours" | "partner" | "pending" | "rejected" | "sealed";

export type BatonProps = { seed: string; state?: BatonState; size?: number; className?: string; label?: string };

export type ClueArtProps = { colors?: string[]; lit?: number };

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
  name: string;
  tagline: string;
  premise: string;
  batonNoun: string;
  Baton: ComponentType<BatonProps>;
  Mark: ComponentType<{ size?: number }>;
  HeroArt: ComponentType;
  rooms: RoomDef[];
  /** An optional line for the world page, in the world's voice. */
  epigraph?: EpigraphLine;
  floorNoun?: string;
  Finale: ComponentType<{ open: boolean; seed: string }>;
  playFinale?: (
    tl: {
      from: (target: unknown, vars: object, position?: number) => void;
      fromTo: (target: unknown, fromVars: object, toVars: object, position?: number) => void;
    },
    q: (selector: string) => Element[],
    at: number,
  ) => void;
  /** Finale lines. `ended` is the heading when a run fails, with the second part in italic. */
  finale: { ready: [string, string]; won: [string, string]; ended?: [string, string]; wonEpigraph?: EpigraphLine; endedEpigraph?: EpigraphLine };
}
