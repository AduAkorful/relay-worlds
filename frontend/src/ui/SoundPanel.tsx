// The top bar's sound control: on and off, and the music and effects levels. And the one-time offer to play with
// sound, which a browser needs anyway: audio can only start from the player's own tap.
import { useEffect, useRef, useState } from "react";
import { declineSound, setEffectsVolume, setMusicVolume, setSoundEnabled, useSoundSettings } from "../sound/sound";

function SpeakerIcon({ on }: { on: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {on
        ? <path d="M16 9a5 5 0 0 1 0 6M18.5 7a8 8 0 0 1 0 10" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        : <path d="M17 9l4 6M21 9l-4 6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />}
    </svg>
  );
}

export function SoundButton() {
  const sound = useSoundSettings();
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (event: MouseEvent) => { if (!wrap.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const label = sound.on ? "Sound is on. Sound settings" : "Sound is off. Sound settings";
  return (
    <div className="sound-wrap" ref={wrap}>
      <button type="button" className="icon-button" aria-label={label} title={label} aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((value) => !value)}>
        <SpeakerIcon on={sound.on} />
      </button>
      {open && (
        <div className="sound-panel" role="dialog" aria-label="Sound">
          <label className="sound-row sound-row--switch">
            <span>Sound</span>
            <input type="checkbox" role="switch" checked={sound.on} onChange={(event) => setSoundEnabled(event.target.checked)} />
          </label>
          <label className="sound-row">
            <span>Music</span>
            <input type="range" min={0} max={100} step={5} value={Math.round(sound.music * 100)} disabled={!sound.on} aria-valuetext={`${Math.round(sound.music * 100)}%`} onChange={(event) => setMusicVolume(Number(event.target.value) / 100)} />
          </label>
          <label className="sound-row">
            <span>Effects</span>
            <input type="range" min={0} max={100} step={5} value={Math.round(sound.effects * 100)} disabled={!sound.on} aria-valuetext={`${Math.round(sound.effects * 100)}%`} onChange={(event) => setEffectsVolume(Number(event.target.value) / 100)} />
          </label>
          <p className="sound-note">Music and sounds are made in code for Relay Worlds. A partner's move rings a bell even when this tab is in the background.</p>
        </div>
      )}
    </div>
  );
}

/** Asked once, on the first page with music. Either answer is remembered. */
export function SoundOffer() {
  const sound = useSoundSettings();
  if (sound.chosen) return null;
  return (
    <div className="sound-offer" role="region" aria-label="Sound">
      <SpeakerIcon on />
      <span>Play with music and sound?</span>
      <button type="button" className="quiet-button" onClick={() => setSoundEnabled(true)}>Sound on</button>
      <button type="button" className="text-link" onClick={declineSound}>Not now</button>
    </div>
  );
}
