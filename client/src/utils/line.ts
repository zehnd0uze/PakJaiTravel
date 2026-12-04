/**
 * Turns whatever a host typed in the LINE field into a link that opens a chat.
 *
 * Accepted:
 *  - an official account ID with its @, e.g. "@baanraibiang"  → line.me/R/ti/p/@id
 *  - a personal LINE ID, e.g. "somchai.cd"                   → line.me/R/ti/p/~id
 *  - a link LINE gives out: https://lin.ee/… or https://line.me/…
 *
 * On a phone the link opens the LINE app; on a computer LINE shows its own page
 * with a QR code to scan. Returns null for anything else, so we never build a
 * link out of arbitrary text.
 */
export interface LineContact {
  url: string;
  /** what to show people: the ID as typed, or "LINE" for a bare link */
  label: string;
}

const LINE_ID = /^[a-z0-9._-]{1,40}$/i;
const LINE_HOSTS = new Set(['line.me', 'lin.ee', 'page.line.me']);

export const parseLineContact = (raw?: string | null): LineContact | null => {
  const value = (raw || '').trim();
  if (!value) return null;

  if (/^https?:\/\//i.test(value)) {
    try {
      const u = new URL(value);
      if (u.protocol !== 'https:' || !LINE_HOSTS.has(u.hostname.toLowerCase())) return null;
      return { url: u.href, label: 'LINE' };
    } catch {
      return null;
    }
  }

  if (value.startsWith('@')) {
    const id = value.slice(1);
    if (!LINE_ID.test(id)) return null;
    return { url: `https://line.me/R/ti/p/${encodeURIComponent('@' + id)}`, label: '@' + id };
  }

  if (!LINE_ID.test(value)) return null;
  return { url: `https://line.me/R/ti/p/~${encodeURIComponent(value)}`, label: value };
};
