export interface Enviroment {
  /** Discord bot token. */
  TOKEN: string;
  /** yt-dlp executable, resolved on PATH unless an absolute path is given. */
  YTDLP_PATH: string;
  /**
   * Optional Netscape-format cookies file for Instagram.
   *
   * Instagram now answers anonymous web requests with 401 `require_login`
   * on a rollout basis, and datacenter IPs (any PaaS host) are gated far
   * harder than residential ones. When that happens, point this at a cookies
   * file exported from a *burner* account -- never a primary account, which
   * can be checkpointed or banned for automated access.
   */
  IG_COOKIES_FILE?: string;
  /**
   * How long an extracted CDN URL stays cached. Instagram signs these URLs
   * with an expiry, so this is deliberately short: the point is to absorb the
   * burst when one reel is posted several times in a row, not to store them.
   */
  CACHE_TTL_MS: number;
  /** Largest number of yt-dlp processes allowed to run at once. */
  MAX_CONCURRENT: number;
  /** Hard timeout for a single yt-dlp invocation. */
  FETCH_TIMEOUT_MS: number;
  /**
   * Conservative per-file upload ceiling used to decide between attaching the
   * video and posting its URL. Discord raised the free-tier limit to 20 MB in
   * August 2026, but the figure differs by boost tier and has moved more than
   * once, so the default stays low and an oversize upload is also caught at
   * send time (error 40005) and retried as a link.
   */
  UPLOAD_LIMIT_BYTES: number;
}
