// Check the parsed host rather than accepting or rejecting a URL by substring.
export function listingLink(raw?: unknown) {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 2000) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password || !host ||
        /(^|\.)(example\.(com|net|org)|localhost|invalid|local|internal)$/.test(host)) return null;
    return url.href;
  } catch { return null; }
}
