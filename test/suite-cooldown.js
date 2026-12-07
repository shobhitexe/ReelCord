// Login-wall cooldown. Needs its own process: the cooldown is module state.
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { DIST, STUBS, t, report } = require("./helpers");

const COUNT = path.join(os.tmpdir(), "reelcord-cooldown-runs.txt");
fs.writeFileSync(COUNT, "");
process.env.STUB_COUNT_FILE = COUNT;
process.env.YTDLP_PATH = path.join(STUBS, "login-wall-yt-dlp");

const { fetchMedia, isWalled } = require(path.join(DIST, "service/getVideoData.js"));
const runs = () => fs.readFileSync(COUNT, "utf8").trim().split("\n").filter(Boolean).length;
const mk = (n) => ({ key: "reel:" + n, canonicalUrl: "https://www.instagram.com/reel/" + n + "/", certain: true });

(async () => {
  console.log("\nlogin-wall cooldown");

  await t("does not start walled", () => {
    assert.strictEqual(isWalled(), false);
  });

  await t("first login-wall hit spawns one process and is classified", async () => {
    await assert.rejects(() => fetchMedia(mk("A")), (e) => e.kind === "login_required");
    assert.strictEqual(runs(), 1);
  });

  await t("cooldown is armed after the login wall", () => {
    assert.strictEqual(isWalled(), true);
  });

  await t("4 further distinct reels spawn 0 processes while walled", async () => {
    for (const n of ["B", "C", "D", "E"]) {
      await assert.rejects(() => fetchMedia(mk(n)), (e) => e.kind === "login_required");
    }
    assert.strictEqual(runs(), 1, "walled host spawned " + runs() + " processes");
  });

  report();
})();
