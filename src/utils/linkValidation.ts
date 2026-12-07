/**
 * Parsing for Instagram links found in user-authored Discord messages.
 *
 * Everything here treats the message as hostile input. Nothing taken from a
 * message is ever concatenated into a command line: the shortcode is matched
 * against a strict character class and a fresh URL is rebuilt from it, so the
 * only text that reaches yt-dlp is a URL this module constructed.
 */

/** Instagram shortcodes are base64url; anything else is not a shortcode. */
const SHORTCODE = "[A-Za-z0-9_-]{1,64}";

/**
 * Share links (`/share/<code>`, `/share/reel/<code>`) carry an opaque
 * redirect token rather than the real shortcode, so they are matched first.
 * Were the general pattern to run first it would read "share" as a username
 * segment and mistake the redirect token for a shortcode.
 */
const SHARE_LINK = new RegExp(
  `https?://(?:www\\.)?instagram\\.com/share/(?:(reel|reels|p|tv)/)?(${SHORTCODE})`,
  "i"
);

/** Canonical post links, with or without a leading `/<username>` segment. */
const POST_LINK = new RegExp(
  `https?://(?:www\\.)?instagram\\.com/(?:[A-Za-z0-9_.]{1,40}/)?(reel|reels|p|tv)/(${SHORTCODE})`,
  "i"
);

export interface InstagramLink {
  /** Stable cache key. Share tokens are namespaced; they are not shortcodes. */
  key: string;
  /** A URL rebuilt from validated parts, safe to hand to a subprocess. */
  canonicalUrl: string;
  /**
   * Whether the link is certainly a video post.
   *
   * `/reel/` always is. `/p/`, `/tv/` and bare `/share/` links may be photos
   * or carousels, which yt-dlp cannot turn into a video. Failures on those
   * are logged but not announced, so the bot stays silent on photo links
   * instead of answering every one of them with an error.
   */
  certain: boolean;
}

function normaliseKind(kind: string | undefined): string {
  const lowered = (kind || "reel").toLowerCase();
  return lowered === "reels" ? "reel" : lowered;
}

/**
 * Finds the first Instagram post link in a message, or null if there is none.
 */
export function findInstagramLink(content: string): InstagramLink | null {
  const share = SHARE_LINK.exec(content);
  if (share) {
    const kind = share[1] ? `${normaliseKind(share[1])}/` : "";
    const token = share[2];
    return {
      key: `share:${token}`,
      canonicalUrl: `https://www.instagram.com/share/${kind}${token}/`,
      certain: kind.startsWith("reel"),
    };
  }

  const post = POST_LINK.exec(content);
  if (post) {
    const kind = normaliseKind(post[1]);
    const shortcode = post[2];
    return {
      key: `${kind}:${shortcode}`,
      canonicalUrl: `https://www.instagram.com/${kind}/${shortcode}/`,
      certain: kind === "reel",
    };
  }

  return null;
}

export function isInstagramPostLink(link: string): boolean {
  return findInstagramLink(link) !== null;
}
