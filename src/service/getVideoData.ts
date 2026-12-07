import { env } from "../config/config";
import { InstagramLink } from "../utils/linkValidation";
import { TtlCache } from "../utils/ttlCache";
import { limiter } from "./limiter";
import {
  ExtractError,
  ExtractFailure,
  ExtractedMedia,
  extractMedia,
} from "./ytdlp";

const config = env();

const cache = new TtlCache<ExtractedMedia>(config.CACHE_TTL_MS);

/**
 * Extractions already running, keyed the same way as the cache.
 *
 * Without this, the same reel posted three times in quick succession would
 * start three yt-dlp processes before the first finished and populated the
 * cache.
 */
const inFlight = new Map<string, Promise<ExtractedMedia>>();

/**
 * Instagram's gate says "please wait a few minutes"; this honours it.
 *
 * Once the host is walled, every further attempt is both futile and more
 * evidence for whatever flagged the IP, so extraction stops entirely for a
 * cooldown rather than spawning a process per message.
 */
const LOGIN_COOLDOWN_MS = 5 * 60 * 1000;
const WALLING_FAILURES: ExtractFailure[] = ["login_required", "cookies_expired"];

let walledUntil = 0;
let wallReason: ExtractFailure = "login_required";

/**
 * Drops a cached entry. Instagram's CDN URLs are signed and expire, so a
 * cached URL that fails to download must not be served again for the rest
 * of the TTL.
 */
export function invalidate(key: string): void {
  cache.delete(key);
}

export function isWalled(): boolean {
  return Date.now() < walledUntil;
}

export async function fetchMedia(link: InstagramLink): Promise<ExtractedMedia> {
  const cached = cache.get(link.key);
  if (cached) return cached;

  if (isWalled()) {
    throw new ExtractError(wallReason, "skipped: extraction is in cooldown");
  }

  const running = inFlight.get(link.key);
  if (running) return running;

  const task = limiter
    .run(() => extractMedia(link.canonicalUrl, config))
    .then((media) => {
      cache.set(link.key, media);
      return media;
    })
    .catch((err) => {
      // Only host-wide problems pause everything. A private or restricted
      // post is one post's problem and must never silence the bot.
      if (err instanceof ExtractError && WALLING_FAILURES.includes(err.kind)) {
        walledUntil = Date.now() + LOGIN_COOLDOWN_MS;
        wallReason = err.kind;
        console.warn(
          `[getVideoData] ${err.kind}; pausing extraction for ${
            LOGIN_COOLDOWN_MS / 1000
          }s`
        );
      }
      throw err;
    })
    .finally(() => {
      inFlight.delete(link.key);
    });

  inFlight.set(link.key, task);
  return task;
}
