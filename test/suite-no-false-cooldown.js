// A single restricted/private post must NEVER arm the global cooldown --
// otherwise one bad link silences the bot for every other user.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { DIST, STUBS, t, report } = require("./helpers");

const COUNT = path.join(os.tmpdir(), "reelcord-restricted-runs.txt");
fs.writeFileSync(COUNT, "");
process.env.STUB_COUNT_FILE = COUNT;
process.env.YTDLP_PATH = path.join(STUBS, "restricted-yt-dlp");

const { fetchMedia, isWalled } = require(path.join(DIST, "service/getVideoData.js"));
const runs = () => fs.readFileSync(COUNT, "utf8").trim().split("\n").filter(Boolean).length;
const mk = (n) => ({ key: "reel:" + n, canonicalUrl: "https://www.instagram.com/reel/" + n + "/", certain: true });

(async () => {
  console.log("\nrestricted post must not wall the host");

  await t("a restricted post is reported as unavailable", async () => {
    await assert.rejects(() => fetchMedia(mk("A")), (e) => e.kind === "unavailable");
  });

  await t("the cooldown stays disarmed", () => {
    assert.strictEqual(isWalled(), false, "one restricted post must not wall the bot");
  });

  await t("other reels are still attempted", async () => {
    await assert.rejects(() => fetchMedia(mk("B")), (e) => e.kind === "unavailable");
    assert.strictEqual(runs(), 2, "second reel should still have spawned a process");
  });

  report();
})();
