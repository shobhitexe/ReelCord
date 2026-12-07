// Cache and in-flight deduplication. Needs its own process because
// getVideoData holds module-level cache state.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { DIST, STUBS, t, report } = require("./helpers");

const COUNT = path.join(os.tmpdir(), "reelcord-dedup-runs.txt");
fs.writeFileSync(COUNT, "");
process.env.STUB_COUNT_FILE = COUNT;
process.env.YTDLP_PATH = path.join(STUBS, "counting-yt-dlp");
process.env.MAX_CONCURRENT = "4";

const { fetchMedia } = require(path.join(DIST, "service/getVideoData.js"));
const runs = () => fs.readFileSync(COUNT, "utf8").trim().split("\n").filter(Boolean).length;
const mk = (n) => ({ key: "reel:" + n, canonicalUrl: "https://www.instagram.com/reel/" + n + "/", certain: true });

(async () => {
  console.log("\ncache + in-flight dedup");
  const link = mk("Same");

  await t("5 concurrent identical links spawn 1 yt-dlp process", async () => {
    const results = await Promise.all([link, link, link, link, link].map(fetchMedia));
    assert.strictEqual(runs(), 1, "expected 1 process, got " + runs());
    assert.ok(results.every(r => r.url === "https://cdn.example.com/reel.mp4"));
  });

  await t("a repost is served from cache, spawning nothing", async () => {
    await fetchMedia(link);
    assert.strictEqual(runs(), 1);
  });

  await t("a distinct reel still spawns its own process", async () => {
    await fetchMedia(mk("Other"));
    assert.strictEqual(runs(), 2);
  });

  report();
})();
