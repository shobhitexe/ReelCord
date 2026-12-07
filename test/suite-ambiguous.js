// An ambiguous "empty media response" must not be reported as a private post
// and must not wall the host: the operator needs to know cookies might help.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { DIST, STUBS, t, report } = require("./helpers");

const COUNT = path.join(os.tmpdir(), "reelcord-empty-runs.txt");
fs.writeFileSync(COUNT, "");
process.env.STUB_COUNT_FILE = COUNT;
process.env.YTDLP_PATH = path.join(STUBS, "empty-yt-dlp");

const { fetchMedia, isWalled } = require(path.join(DIST, "service/getVideoData.js"));
const mk = (n) => ({ key: "reel:" + n, canonicalUrl: "https://www.instagram.com/reel/" + n + "/", certain: true });

(async () => {
  console.log("\nambiguous empty response");

  await t("is reported as unknown, never as 'private'", async () => {
    await assert.rejects(() => fetchMedia(mk("A")), (e) => e.kind === "unknown");
  });

  await t("does not wall the host", () => {
    assert.strictEqual(isWalled(), false);
  });

  report();
})();
