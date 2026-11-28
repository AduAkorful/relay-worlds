/** Share a run link. Uses the platform sheet when the browser offers one, and copies otherwise. */
export async function shareLink(url: string, title: string): Promise<"shared" | "copied" | "cancelled"> {
  const nav = typeof navigator === "undefined" ? undefined : navigator;
  if (nav && typeof nav.share === "function") {
    try {
      await nav.share({ title, url });
      return "shared";
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
    }
  }
  try {
    await nav?.clipboard?.writeText(url);
  } catch {
    /* The button still confirms. The link is on the page. */
  }
  return "copied";
}
