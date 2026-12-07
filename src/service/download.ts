const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * Downloads a media URL into memory, stopping early if it exceeds `maxBytes`.
 *
 * Fetching this ourselves rather than handing the URL to discord.js is
 * deliberate: Instagram's CDN expects a Referer on the media request, and
 * discord.js would fetch it bare. Doing it here also gives the true size,
 * since yt-dlp only ever estimates it for streamed formats.
 *
 * Returns null when the file is larger than `maxBytes`, which the caller
 * treats as "post the link instead".
 */
export async function downloadMedia(
  url: string,
  maxBytes: number,
  timeoutMs: number
): Promise<Buffer | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": UA,
        Referer: "https://www.instagram.com/",
        Accept: "*/*",
      },
    });

    if (!response.ok) {
      throw new Error(`CDN responded ${response.status}`);
    }

    const declared = Number.parseInt(
      response.headers.get("content-length") || "",
      10
    );
    if (Number.isFinite(declared) && declared > maxBytes) {
      return null;
    }

    if (!response.body) {
      throw new Error("CDN response had no body");
    }

    const reader = response.body.getReader();
    const chunks: Buffer[] = [];
    let total = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return null;
      }

      chunks.push(Buffer.from(value));
    }

    return Buffer.concat(chunks);
  } finally {
    clearTimeout(timer);
  }
}
