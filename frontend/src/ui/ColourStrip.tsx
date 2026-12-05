import { swatchColor } from "../colors";
import type { ClueArtProps } from "../worlds/types";

/** The plain clue art for a world that has not drawn its own: one swatch per colour, in order. */
export function ColourStrip({ colors = [] }: ClueArtProps) {
  return (
    <div className="colour-strip" role="img" aria-label={colors.length ? `The signal shows ${colors.join(", ")}` : "The signal"}>
      {colors.map((color, index) => <i key={`${color}-${index}`} style={{ background: color === "dark" ? "#14100b" : swatchColor(color) ?? "transparent" }} />)}
    </div>
  );
}
