import { fromBase64Url, toBase64Url } from "../crypto/tripCrypto.js";

/**
 * Share link format:
 *   https://<viewer-host>/t/<shareToken>/<recipientToken>#k=<base64url tripKey>&p=<base64url noncePrefix>&v=1
 *
 * - `shareToken` (path) is an opaque high-entropy id the relay needs to
 *   look up the encrypted blob stream. It is not secret-sensitive the way
 *   the key is, but it IS unguessable, single-trip, and revocable.
 * - `recipientToken` (path) identifies *this specific contact's* copy of
 *   the link, separately from the shared decryption key. It lets the
 *   traveller's app see exactly who has accepted, is still viewing, or has
 *   left (Principle 4: consent is per-contact, not just per-trip), and lets
 *   that one contact be removed without affecting anyone else, without the
 *   relay ever learning who the contact is.
 * - Everything after `#` (the fragment) is never sent to any server by
 *   a standards-compliant browser, which is exactly why the decryption
 *   key lives there and nowhere else.
 */
export interface ShareLinkParts {
  shareToken: string;
  recipientToken: string;
  tripKeyB64Url: string;
  noncePrefixB64Url: string;
}

export function buildShareLink(viewerBaseUrl: string, parts: ShareLinkParts): string {
  const base = viewerBaseUrl.replace(/\/+$/, "");
  const fragment = `k=${parts.tripKeyB64Url}&p=${parts.noncePrefixB64Url}&v=1`;
  return `${base}/t/${parts.shareToken}/${parts.recipientToken}#${fragment}`;
}

export function parseShareLink(url: string): ShareLinkParts | null {
  try {
    const u = new URL(url);
    const match = u.pathname.match(/\/t\/([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)\/?$/);
    if (!match) return null;
    const [, shareToken, recipientToken] = match;
    const fragment = u.hash.startsWith("#") ? u.hash.slice(1) : u.hash;
    const params = new URLSearchParams(fragment);
    const k = params.get("k");
    const p = params.get("p");
    if (!k || !p) return null;
    return { shareToken, recipientToken, tripKeyB64Url: k, noncePrefixB64Url: p };
  } catch {
    return null;
  }
}

export function keyBytesFromLink(parts: ShareLinkParts) {
  return {
    key: fromBase64Url(parts.tripKeyB64Url),
    noncePrefix: fromBase64Url(parts.noncePrefixB64Url),
  };
}

export function linkPartsFromKeyBytes(
  shareToken: string,
  recipientToken: string,
  key: Uint8Array,
  noncePrefix: Uint8Array
): ShareLinkParts {
  return {
    shareToken,
    recipientToken,
    tripKeyB64Url: toBase64Url(key),
    noncePrefixB64Url: toBase64Url(noncePrefix),
  };
}
