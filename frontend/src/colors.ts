// The Signal Room publishes color names, not CSS values. These are display
// swatches for names that CSS does not define; they carry no puzzle content.
const signalPalette: Record<string, string> = {
  amber: "#ffbf00",
  copper: "#b87333",
  bronze: "#cd7f32",
  brass: "#b5a642",
  rust: "#b7410e",
  ember: "#d55d48",
  jade: "#00a86b",
  ruby: "#e0115f",
  emerald: "#50c878",
  sapphire: "#0f52ba",
  amethyst: "#9966cc",
  cobalt: "#0047ab",
  scarlet: "#ff2400",
  saffron: "#f4c430",
  ivory: "#fffff0",
};

/** Returns a CSS color for a published color name, or undefined when none is known. */
export function swatchColor(name: string, supports: (value: string) => boolean = cssSupportsColor): string | undefined {
  const key = name.toLowerCase();
  if (signalPalette[key]) return signalPalette[key];
  return /^[a-z]+$/.test(key) && supports(key) ? key : undefined;
}

function cssSupportsColor(value: string): boolean {
  return typeof CSS !== "undefined" && CSS.supports("color", value);
}
