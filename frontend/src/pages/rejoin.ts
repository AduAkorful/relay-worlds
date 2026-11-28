export function parseRejoin(value: string, fallbackWorld?: string): { worldId: string; runId: string } | null {
  const trimmed = value.trim();
  if (/^\d+$/.test(trimmed)) {
    if (!fallbackWorld) return null;
    const runId = trimmed.replace(/^0+/, "");
    if (!/^[1-9][0-9]*$/.test(runId)) return null;
    return { worldId: fallbackWorld, runId };
  }
  try {
    const url = trimmed.startsWith("/") ? new URL(trimmed, window.location.origin) : new URL(trimmed);
    if (url.origin !== window.location.origin) return null;
    const match = /^\/w\/([a-z0-9-]+)\/run\/([1-9][0-9]*)$/.exec(url.pathname.replace(/\/+$/, ""));
    if (!match) return null;
    return { worldId: match[1]!, runId: match[2]! };
  } catch {
    return null;
  }
}
