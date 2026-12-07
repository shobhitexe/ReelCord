import { execFile } from "child_process";
import { randomUUID } from "crypto";
import { copyFile, chmod, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { promisify } from "util";
import { Enviroment } from "../models/env";

const run = promisify(execFile);

export type ExtractFailure =
  | "login_required"
  | "cookies_expired"
  | "unavailable"
  | "not_installed"
  | "timeout"
  | "unknown";

export class ExtractError extends Error {
  constructor(readonly kind: ExtractFailure, message: string) {
    super(message);
    this.name = "ExtractError";
  }
}

export interface ExtractedMedia {
  /** Direct CDN URL of a single pre-muxed file. */
  url: string;
  /** Size in bytes when yt-dlp reports or estimates one, else null. */
  sizeBytes: number | null;
  /** Container extension, used to name the Discord attachment. */
  ext: string;
}

/**
 * Format selection deliberately picks a *single* pre-muxed stream.
 *
 * With yt-dlp's default selection the best video and best audio are often
 * separate streams, and taking the first URL would yield a silent video.
 * `b[ext=mp4]` asks for the best single mp4 file, falling back to the best
 * single file of any container.
 */
const FORMAT = "b[ext=mp4]/b";

/**
 * Per-post problems. These describe one piece of media, so they must never
 * stop the bot serving anything else. Checked before everything below,
 * because a restricted post's message can also mention logging in.
 */
const PER_POST_MARKERS = [
  "only available for registered users who follow this account",
  "restricted video",
  "there is no video in this post",
  "this content is unreachable",
  "you need to log in to access this content",
  "video unavailable",
  "http error 404",
  "http error 410",
];

/**
 * yt-dlp itself calls this one ambiguous: an empty media response can mean a
 * private post, a throttled response, or a removed one. Claiming "private"
 * would mislead users and, worse, tell the operator that cookies would not
 * help. It stays `unknown` so the message is honestly non-committal.
 */
const AMBIGUOUS_MARKERS = ["empty media response"];

/**
 * The cookies themselves are stale. Distinct from the host being walled:
 * the fix is new cookies, not waiting. yt-dlp reports this as a warning and
 * then carries on anonymously, so it usually appears alongside the host
 * markers below and therefore has to be matched first.
 */
const COOKIE_MARKERS = ["cookies are no longer valid"];

/**
 * Host-level gating: this IP or session is blocked, not one post. Only these
 * arm the cooldown.
 */
const HOST_MARKERS = [
  "exceeded the rate-limit for accessing posts anonymously",
  "redirected to the login page",
];

function classify(stderr: string): ExtractFailure {
  const text = stderr.toLowerCase();
  if (PER_POST_MARKERS.some((m) => text.includes(m))) return "unavailable";
  if (COOKIE_MARKERS.some((m) => text.includes(m))) return "cookies_expired";
  if (AMBIGUOUS_MARKERS.some((m) => text.includes(m))) return "unknown";
  if (HOST_MARKERS.some((m) => text.includes(m))) return "login_required";
  return "unknown";
}

function buildArgs(canonicalUrl: string, cookiesPath: string | null): string[] {
  const args = [
    "--no-playlist",
    // A carousel post would otherwise print three lines per item and trip
    // the single-media assertion below.
    "--playlist-items",
    "1",
    "--no-progress",
    "--ignore-config",
    "--socket-timeout",
    "15",
    "--retries",
    "2",
    "-f",
    FORMAT,
    "--print",
    "%(url)s",
    "--print",
    "%(filesize,filesize_approx|0)s",
    "--print",
    "%(ext|mp4)s",
  ];

  if (cookiesPath) {
    args.push("--cookies", cookiesPath);
  }

  // `--` stops yt-dlp reading the URL as a flag, belt-and-braces alongside
  // the strict validation the URL already went through.
  args.push("--", canonicalUrl);

  return args;
}

/**
 * yt-dlp's `--cookies` both reads the file *and* writes the jar back to it on
 * exit, so it is never handed the configured file directly: a read-only
 * secret mount would fail the write, and two concurrent runs would race and
 * could corrupt the jar. Each run gets a private copy instead.
 */
async function withCookiesCopy<T>(
  source: string | undefined,
  use: (path: string | null) => Promise<T>
): Promise<T> {
  if (!source) return use(null);

  const copy = join(tmpdir(), `reelcord-cookies-${process.pid}-${randomUUID()}.txt`);

  try {
    await copyFile(source, copy);
    await chmod(copy, 0o600);
  } catch (err: any) {
    throw new ExtractError(
      "unknown",
      `could not stage cookies file "${source}": ${err?.message}`
    );
  }

  try {
    return await use(copy);
  } finally {
    await rm(copy, { force: true }).catch(() => undefined);
  }
}

/**
 * Resolves a canonical Instagram URL to one directly downloadable media URL.
 *
 * `canonicalUrl` must come from `findInstagramLink`, which rebuilds it from a
 * validated shortcode. It is passed as an argv entry, never through a shell.
 */
export async function extractMedia(
  canonicalUrl: string,
  config: Enviroment
): Promise<ExtractedMedia> {
  const stdout = await withCookiesCopy(config.IG_COOKIES_FILE, async (cookiesPath) => {
    try {
      const result = await run(config.YTDLP_PATH, buildArgs(canonicalUrl, cookiesPath), {
        timeout: config.FETCH_TIMEOUT_MS,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true,
      });
      return result.stdout;
    } catch (err: any) {
      if (err?.code === "ENOENT") {
        throw new ExtractError(
          "not_installed",
          `yt-dlp not found at "${config.YTDLP_PATH}". Install it or set YTDLP_PATH.`
        );
      }

      if (err?.killed || err?.signal) {
        throw new ExtractError(
          "timeout",
          `yt-dlp timed out after ${config.FETCH_TIMEOUT_MS}ms`
        );
      }

      const stderr: string = err?.stderr || err?.message || "";
      throw new ExtractError(classify(stderr), stderr.trim().slice(0, 500));
    }
  });

  const lines = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  // One pre-muxed format yields exactly the three --print lines above. More
  // than that means format selection returned separate streams, which would
  // otherwise surface as a silent video.
  if (lines.length !== 3) {
    throw new ExtractError(
      "unknown",
      `expected 3 output lines from yt-dlp, got ${lines.length}`
    );
  }

  const [url, rawSize, ext] = lines;

  if (!/^https?:\/\//i.test(url)) {
    throw new ExtractError("unknown", `yt-dlp returned a non-URL: ${url.slice(0, 80)}`);
  }

  const parsedSize = Number.parseInt(rawSize, 10);
  const sizeBytes = Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : null;

  return {
    url,
    sizeBytes,
    ext: /^[a-z0-9]{1,5}$/i.test(ext) ? ext.toLowerCase() : "mp4",
  };
}
