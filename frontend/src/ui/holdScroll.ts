// A tab or option that shows less than the one before makes the page shorter, and the browser then pulls the
// reader up. Pressing a control holds the page tall enough for where the reader is. The spare height is given
// back as they scroll up, so nothing moves under them.

/** What can change what a page shows without leaving it. Links are left out: they go somewhere else. */
const CONTROLS = "button, select, summary, input[type=checkbox], input[type=radio], [role=button], [role=tab], [role=radio]";

/** The shortest a page's shell may be so that a reader scrolled to `scrollY` can stay there. */
export function heldHeight(scrollY: number, viewport: number, shellTop: number): number {
  return Math.ceil(scrollY + viewport - shellTop);
}

/** The hold after a scroll: it only shrinks, and ends (0) once a screenful is enough. */
export function releasedHeight(held: number, scrollY: number, viewport: number, shellTop: number): number {
  const needed = Math.min(held, heldHeight(scrollY, viewport, shellTop));
  return needed <= viewport ? 0 : needed;
}

/** Watches the whole app, so a new tab or option needs nothing of its own. Returns the cleanup. */
export function watchHeldScroll(): () => void {
  let shell: HTMLElement | null = null;
  let held = 0;
  const top = (element: HTMLElement) => element.getBoundingClientRect().top + window.scrollY;
  const apply = () => { if (shell) shell.style.minHeight = held ? `${held}px` : ""; };

  const hold = (event: Event) => {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest(CONTROLS)) return;
    const next = target.closest<HTMLElement>(".app-shell");
    if (!next) return;
    if (shell !== next) { held = 0; apply(); shell = next; }
    const needed = heldHeight(window.scrollY, window.innerHeight, top(next));
    held = needed > window.innerHeight ? needed : 0;
    apply();
  };
  const release = () => {
    if (!shell || !held) return;
    held = releasedHeight(held, window.scrollY, window.innerHeight, top(shell));
    apply();
  };

  // Capture runs before the control's own handler, while the old content still gives the page its height.
  document.addEventListener("click", hold, true);
  document.addEventListener("change", hold, true);
  window.addEventListener("scroll", release, { passive: true });
  return () => {
    document.removeEventListener("click", hold, true);
    document.removeEventListener("change", hold, true);
    window.removeEventListener("scroll", release);
    held = 0;
    apply();
  };
}
