import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { ComponentType } from "react";
import { ColourStrip } from "../ui/ColourStrip";
import type { BatonProps, ClueArtProps, World } from "./types";
import { lantern } from "./lantern";

const WorldContext = createContext<World>(lantern);

/** Scopes a subtree to a world: its tokens (via data-world) and its components (via context). */
export function WorldScope({ world, children, className = "" }: { world: World; children: ReactNode; className?: string }) {
  return (
    <WorldContext.Provider value={world}>
      <div data-world={world.id} className={`world-scope ${className}`}>{children}</div>
    </WorldContext.Provider>
  );
}

export function useWorld(): World {
  return useContext(WorldContext);
}

/** The current world's relay token. The shell never knows whether it is a flame, a comet, or anything else. */
export function Baton(props: BatonProps) {
  const { Baton: WorldBaton } = useWorld();
  return <span className="baton"><WorldBaton {...props} /></span>;
}

/** A world's clue art: the Clue on its code room, or plain swatches when it has none. */
export function clueArtFor(world: World): ComponentType<ClueArtProps> {
  return world.rooms.find((room) => room.type === "code" && room.Clue)?.Clue ?? ColourStrip;
}

/** The current world's clue art. The shell never draws one world's art in another. */
export function ClueArt(props: ClueArtProps) {
  const Art = clueArtFor(useWorld());
  return <Art {...props} />;
}
