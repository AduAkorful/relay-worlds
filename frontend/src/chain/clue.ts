export type Clue = {
  word: string;
  sequence: string[];
  legend: { letter: string; color: string }[];
  order: number[];
};

/** The Signal Room's `GetClue` text, for an open run. */
export function parseClue(text: string): Clue {
  const [line, orderLine] = text.split("\n");
  const [word, colors, pairs] = (line ?? "").split("|");
  if (!word || !/^[A-Z]+$/.test(word)) throw new Error("The clue is not a word this app can show.");
  const sequence = (colors ?? "").split(",").filter(Boolean);
  const legend = (pairs ?? "").split(",").filter(Boolean).map((pair) => {
    const [letter, color] = pair.split(":");
    return { letter: letter ?? "", color: color ?? "" };
  });
  const order = (orderLine ?? "").trim().split(/\s+/).filter(Boolean).map((part) => Number(part));
  if (order.some((value) => !Number.isInteger(value) || value < 1)) throw new Error("The clue has an order this app cannot show.");
  return { word, sequence, legend, order };
}

/** A hub replay that starts with a clue, plus the sentences that follow it. */
export function readReplay(text: string): { clue: Clue; prose: string } | null {
  try {
    const clue = parseClue(text);
    if (clue.sequence.length === 0) return null;
    const lines = text.split("\n");
    const prose = lines.slice(clue.order.length > 0 ? 2 : 1).join("\n").trim();
    return { clue, prose };
  } catch {
    return null;
  }
}
