// Display helpers shared across the app. Kept out of api.ts, which is
// strictly the network layer.

/** Mirrors backend `youtube_id()` — pulls the 11-char id out of any common
 *  YouTube URL form. Returns null rather than throwing; the UI just degrades
 *  to a plain link when it can't parse one. */
export function youtubeId(url: string | null): string | null {
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/,
  );
  if (match) return match[1];
  return /^[A-Za-z0-9_-]{11}$/.test(url.trim()) ? url.trim() : null;
}

/** A chunk's locator, in the units its source actually uses. For videos the
 *  stored number is a start-second, not a page — same column, different
 *  meaning, disambiguated by source_type. */
export function locatorLabel(sourceType: string, n: number): string {
  if (sourceType !== "youtube") return `Page ${n}`;
  const hours = Math.floor(n / 3600);
  const minutes = Math.floor((n % 3600) / 60);
  const seconds = n % 60;
  const mm = hours > 0 ? String(minutes).padStart(2, "0") : String(minutes);
  return `${hours > 0 ? `${hours}:` : ""}${mm}:${String(seconds).padStart(2, "0")}`;
}

/** Deep-link to a moment in the video on youtube.com. */
export function youtubeWatchUrl(videoId: string, startSecond?: number): string {
  const base = `https://www.youtube.com/watch?v=${videoId}`;
  return startSecond ? `${base}&t=${startSecond}s` : base;
}

/** Embed URL for the in-app player, optionally starting at a timestamp. */
export function youtubeEmbedUrl(videoId: string, startSecond?: number): string {
  const base = `https://www.youtube.com/embed/${videoId}`;
  return startSecond ? `${base}?start=${startSecond}` : base;
}
