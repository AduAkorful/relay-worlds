// The top bar's sound controls: a speaker for on and off, and a settings button with the music and effects
// levels. And the one-time notice that sound starts with the first tap, since a browser only lets audio start from the player's own tap.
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

function SlidersIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 7h16M4 17h16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="9" cy="7" r="2.8" fill="currentColor" />
      <circle cx="15" cy="17" r="2.8" fill="currentColor" />
    </svg>
  );
}

/** The speaker turns sound on and off. It opens nothing. */
export function SoundButton() {
  const sound = useSoundSettings();
  const label = sound.on ? "Turn sound off" : "Turn sound on";
  return (
    <button type="button" className="icon-button" data-sound-control aria-label={label} title={label} onClick={() => setSoundEnabled(!sound.on)}>
      <SpeakerIcon on={sound.on} />
    </button>
  );
}

/** The music and effects levels, behind their own button. They can be set while sound is off. */
export function SoundSettingsButton() {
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

  return (
    <div className="sound-wrap" ref={wrap} data-sound-control>
      <button type="button" className="icon-button" aria-label="Volume settings" title="Volume settings" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen((value) => !value)}>
        <SlidersIcon />
      </button>
      {open && (
        <div className="sound-panel" role="dialog" aria-label="Volume settings">
          <label className="sound-row">
            <span>Music</span>
            <input type="range" min={0} max={100} step={5} value={Math.round(sound.music * 100)} aria-valuetext={`${Math.round(sound.music * 100)}%`} onChange={(event) => setMusicVolume(Number(event.target.value) / 100)} />
          </label>
          <label className="sound-row">
            <span>Effects</span>
            <input type="range" min={0} max={100} step={5} value={Math.round(sound.effects * 100)} aria-valuetext={`${Math.round(sound.effects * 100)}%`} onChange={(event) => setEffectsVolume(Number(event.target.value) / 100)} />
          </label>
          {!sound.on && <p className="sound-note" role="status">Sound is off. Use the speaker button to turn it on.</p>}
          <p className="sound-note">Music and sounds are made in code for Relay Worlds. A partner's move rings a bell even when this tab is in the background.</p>
        </div>
      )}
    </div>
  );
}

/** Shown until the visitor chooses. A tap anywhere else counts as sound on. Either answer is remembered. */
export function SoundOffer() {
  const sound = useSoundSettings();
  if (sound.chosen) return null;
  return (
    <div className="sound-offer" role="region" aria-label="Sound" data-sound-control>
      <SpeakerIcon on />
      <span>Music and sound start with your first tap.</span>
      <button type="button" className="quiet-button" onClick={() => setSoundEnabled(true)}>Sound on</button>
      <button type="button" className="text-link" onClick={declineSound}>Not now</button>
    </div>
  );
}
