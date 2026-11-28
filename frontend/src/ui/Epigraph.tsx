/** A line set at the head of a page or room, the way a storybook opens a chapter. */
export type EpigraphLine = { text: string; cite: string };

export function Epigraph({ line, className = "" }: { line?: EpigraphLine; className?: string }) {
  if (!line) return null;
  return (
    <figure className={`epigraph ${className}`.trim()}>
      <blockquote><p>{line.text}</p></blockquote>
      <figcaption>— <cite>{line.cite}</cite></figcaption>
    </figure>
  );
}

/**
 * The platform's own epigraphs. They belong to no world, so they never name a world's
 * token or rooms. Every line is original to Relay Worlds; the sources are invented.
 */
export const platformEpigraphs = {
  worlds: { text: "Every door in these worlds was hung for two. No one has yet found the one built for a single traveller.", cite: "The Book of Relays, i" },
  howToPlay: { text: "Read your half aloud. Somewhere, the other half is listening.", cite: "The Book of Relays, ii" },
  floors: { text: "Each floor down, the hands change places, so that neither forgets the weight of the other's task.", cite: "The Book of Relays, iv" },
  builders: { text: "A new room needs no new door. It need only learn to read the old ledger.", cite: "A note in the builder's margin" },
  myRuns: { text: "What two hands did together, the chain will not let either forget.", cite: "The Book of Relays, iii" },
  missingRun: { text: "This page of the ledger is blank. No tale has been written here, yet.", cite: "The clerk of runs" },
  unknownWorld: { text: "Some worlds are only rumours told at the edge of the map.", cite: "A cartographer's apology" },
  notFound: { text: "Not every door is on the map, and not every map has doors.", cite: "A cartographer's apology" },
} satisfies Record<string, EpigraphLine>;
