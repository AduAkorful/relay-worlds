import { duel } from "./duel";
import { lantern } from "./lantern";
import { orchard } from "./orchard";
import type { World } from "./types";

/** Presentation modules. A directory world with no module is shown as coming soon. */
export const modules: Record<string, World> = { lantern, duel, orchard };

export function presentationFor(id: string): World | undefined {
  return modules[id];
}
