import { GuildPremiumTier, Message } from "discord.js";
import { env } from "../config/config";
import { downloadMedia } from "../service/download";
import { fetchMedia, invalidate } from "../service/getVideoData";
import { limiter } from "../service/limiter";
import { ExtractError, ExtractFailure, ExtractedMedia } from "../service/ytdlp";
import { InstagramLink, findInstagramLink } from "../utils/linkValidation";

const config = env();

const DRIP = "<:drip:962326303703433216>";

/**
 * Previously every failure produced the same bare emoji, so a login wall, a
 * deleted reel and a missing binary were indistinguishable to both users and
 * whoever was on call.
 */
const FAILURE_TEXT: Record<ExtractFailure, string> = {
  login_required: "Instagram wants a login for that one.",
  cookies_expired: "The bot's Instagram cookies have expired.",
  unavailable: "That post looks private, deleted, or age-restricted.",
  not_installed: "The video downloader isn't installed on the bot host.",
  timeout: "Instagram took too long to answer.",
  unknown: "Couldn't pull that one.",
};

/**
 * Discord's per-file ceiling depends on the server's boost tier. The base
 * tier is configurable because Discord has changed it more than once (it rose
 * to 20 MB in August 2026); the default stays conservative and an oversize
 * upload is caught again at send time.
 */
function uploadLimitFor(msg: Message): number {
  switch (msg.guild?.premiumTier) {
    case GuildPremiumTier.Tier3:
      return 100 * 1024 * 1024;
    case GuildPremiumTier.Tier2:
      return 50 * 1024 * 1024;
    default:
      return config.UPLOAD_LIMIT_BYTES;
  }
}

async function replyQuietly(msg: Message, content: string): Promise<void> {
  try {
    await msg.reply({ content });
  } catch (err) {
    console.error("[messageEvent] Failed to reply:", err);
  }
}

async function replyWithLink(msg: Message, media: ExtractedMedia): Promise<void> {
  await replyQuietly(msg, `${DRIP} Too big to attach here — ${media.url}`);
}

async function deliver(
  msg: Message,
  link: InstagramLink,
  media: ExtractedMedia
): Promise<void> {
  const limit = uploadLimitFor(msg);

  if (media.sizeBytes !== null && media.sizeBytes > limit) {
    await replyWithLink(msg, media);
    return;
  }

  // Under the same gate as extraction: the whole file is buffered in memory,
  // so unbounded parallel downloads would be the easiest way to OOM the host.
  let buffer: Buffer | null;
  try {
    buffer = await limiter.run(() =>
      downloadMedia(media.url, limit, config.FETCH_TIMEOUT_MS)
    );
  } catch (err) {
    // The signed CDN URL has probably expired; serving it again for the rest
    // of the TTL would just repeat the failure.
    invalidate(link.key);
    throw err;
  }
  if (!buffer) {
    await replyWithLink(msg, media);
    return;
  }

  try {
    await msg.reply({
      content: `Shared by ${msg.author}`,
      files: [{ attachment: buffer, name: `reel.${media.ext}` }],
    });
  } catch (err: any) {
    // 40005 is Discord's "request entity too large". Reaching it means the
    // configured ceiling is higher than the real one; the link still works.
    if (err?.code === 40005 || err?.status === 413) {
      await replyWithLink(msg, media);
      return;
    }
    throw err;
  }
}

export async function messageHandler(msg: Message): Promise<void> {
  if (msg.author.bot) return;
  if (msg.attachments.size > 0) return;

  const link = findInstagramLink(msg.content);
  if (!link) return;

  try {
    const media = await fetchMedia(link);
    await deliver(msg, link, media);
  } catch (error) {
    const kind: ExtractFailure =
      error instanceof ExtractError ? error.kind : "unknown";

    console.error(
      `[messageEvent] ${link.canonicalUrl} failed (${kind}):`,
      error instanceof Error ? error.message : error
    );

    // A /p/, /tv/ or bare /share/ link may well be a photo, which was never
    // something this bot could post. Staying quiet there avoids answering
    // every shared photo with an error the old bot never produced.
    if (!link.certain) return;

    await replyQuietly(msg, `${DRIP} ${FAILURE_TEXT[kind]}`);
  }
}
