import { useEffect, useRef } from "react";
import { clueArtFor } from "../worlds/context";
import type { World } from "../worlds/types";
import { Epigraph, platformEpigraphs } from "./Epigraph";

/** One world's rooms in order and how its game is played. The how-to-play page and the world page's modal both show it. */
export function WorldSteps({ world }: { world: World }) {
  const Art = clueArtFor(world);
  const Teach = world.teach;
  return (
    <>
      <ol className="step-list">
        {world.rooms.map((room, index) => (
          <li key={room.key}><span>{index + 1}</span> <b>{room.title}</b> <small>{room.who}</small></li>
        ))}
      </ol>
      {Teach ? <Teach /> : <div className="split-figure">
        <Art colors={["amber", "teal", "rose", "slate"]} />
        <p className="half-note">Your partner has the legend. Read them the colours.</p>
        <p className="half-note">Your partner has the colours. Tell them each letter.</p>
      </div>}
      <p>You sign, the page waits, and the next room appears only when a read shows the change. A refusal leaves the run where it was.</p>
    </>
  );
}

/** The floor rules of a world without its own teaching: a descent of code and switch rooms. */
export function FloorRules() {
  return (
    <>
      <Epigraph line={platformEpigraphs.floors} />
      <p>A run is a descent of floors. Each floor is a code room and then a switch room, and the seats swap on the next floor. After the last floor, either of you opens the finale and the guest room reads the win.</p>
      <p>The tier is chosen when the run is created. The gentlest tier can show the whole clue. The others keep each half on one screen.</p>
      <p>A wrong word or order is recorded. Tries and hints are limited on the stricter tiers, and a hint adds to the score. Between floors you can bank what you have cleared, or keep going. A run ends when the tries run out, the floor's block budget runs out, or both keys are lost.</p>
    </>
  );
}

/** A world's how-to-play over the page the reader is on. Escape, the close button and a click outside close it. */
export function HowToPlayModal({ world, onClose }: { world: World; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus();
    };
  }, []);

  return (
    <dialog
      className="howto-modal"
      aria-labelledby="howto-title"
      ref={ref}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    >
      <div className="howto-head">
        <h2 id="howto-title" className="sheet-title">How {world.name} is played</h2>
        <button className="quiet-button" type="button" onClick={onClose}>Close</button>
      </div>
      <div className="howto-body" tabIndex={0}>
        <p>Player A invites Player B. After that, each room names who may sign. The other seat watches.</p>
        <WorldSteps world={world} />
        {!world.teach && (
          <>
            <h3>Floors</h3>
            <FloorRules />
          </>
        )}
      </div>
    </dialog>
  );
}
