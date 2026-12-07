const assert = require("assert");
const path = require("path");
const { DIST, STUBS, t, report } = require("./helpers");

const { findInstagramLink, isInstagramPostLink } = require(path.join(DIST, "utils/linkValidation.js"));
const { TtlCache } = require(path.join(DIST, "utils/ttlCache.js"));
const { Semaphore } = require(path.join(DIST, "utils/semaphore.js"));
const { extractMedia, ExtractError } = require(path.join(DIST, "service/ytdlp.js"));

const STUB = path.join(STUBS, "yt-dlp");

const cfg = (extra) => Object.assign({
  TOKEN: "", YTDLP_PATH: STUB, CACHE_TTL_MS: 1000, MAX_CONCURRENT: 1,
  FETCH_TIMEOUT_MS: 10000, UPLOAD_LIMIT_BYTES: 10485760,
}, extra);

(async () => {
  console.log("\nlinkValidation");
  await t("plain reel", () => {
    const r = findInstagramLink("https://www.instagram.com/reel/DgFZNK1SgFd");
    assert.strictEqual(r.canonicalUrl, "https://www.instagram.com/reel/DgFZNK1SgFd/");
    assert.strictEqual(r.key, "reel:DgFZNK1SgFd");
    assert.strictEqual(r.certain, true);
  });
  await t("reel with query + surrounding chatter", () => {
    const r = findInstagramLink("look at this https://www.instagram.com/reel/AbC-1_2/?igsh=xyz lol");
    assert.strictEqual(r.canonicalUrl, "https://www.instagram.com/reel/AbC-1_2/");
  });
  await t("reels normalises to reel", () => {
    assert.strictEqual(findInstagramLink("https://instagram.com/reels/Zz9/").canonicalUrl,
      "https://www.instagram.com/reel/Zz9/");
  });
  await t("/p/ keeps its kind but is not certain (may be a photo)", () => {
    const r = findInstagramLink("https://www.instagram.com/p/Qw3/");
    assert.strictEqual(r.canonicalUrl, "https://www.instagram.com/p/Qw3/");
    assert.strictEqual(r.certain, false, "/p/ must not announce failures");
  });
  await t("/tv/ is not certain", () => {
    assert.strictEqual(findInstagramLink("https://www.instagram.com/tv/Qw3/").certain, false);
  });
  await t("username-prefixed reel", () => {
    assert.strictEqual(findInstagramLink("https://www.instagram.com/some.user/reel/Kk1/").canonicalUrl,
      "https://www.instagram.com/reel/Kk1/");
  });
  await t("share link is NOT read as a shortcode", () => {
    const r = findInstagramLink("https://www.instagram.com/share/reel/BAgT7x9p1/");
    assert.strictEqual(r.canonicalUrl, "https://www.instagram.com/share/reel/BAgT7x9p1/");
    assert.strictEqual(r.key, "share:BAgT7x9p1");
  });
  await t("share/reel is certain, bare share is not", () => {
    assert.strictEqual(findInstagramLink("https://www.instagram.com/share/reel/Ab1/").certain, true);
    assert.strictEqual(findInstagramLink("https://www.instagram.com/share/Ab1/").certain, false);
  });
  await t("non-instagram link ignored", () => {
    assert.strictEqual(findInstagramLink("https://example.com/reel/abc"), null);
  });
  await t("profile link ignored", () => {
    assert.strictEqual(findInstagramLink("https://www.instagram.com/someuser/"), null);
  });
  await t("shell metacharacters cannot survive into the URL", () => {
    assert.strictEqual(findInstagramLink("https://www.instagram.com/reel/abc$(rm -rf /)/").canonicalUrl,
      "https://www.instagram.com/reel/abc/");
  });
  await t("repeated calls are stable (the old /g regex alternated)", () => {
    const s = "https://www.instagram.com/reel/DgFZNK1SgFd";
    assert.deepStrictEqual([0,1,2,3].map(() => isInstagramPostLink(s)), [true, true, true, true]);
  });

  console.log("\nTtlCache");
  await t("stores and returns", () => {
    const c = new TtlCache(1000); c.set("a", 1);
    assert.strictEqual(c.get("a"), 1);
  });
  await t("expires", async () => {
    const c = new TtlCache(20); c.set("a", 1);
    await new Promise(r => setTimeout(r, 40));
    assert.strictEqual(c.get("a"), undefined);
  });
  await t("evicts least recently used", () => {
    const c = new TtlCache(10000, 2);
    c.set("a", 1); c.set("b", 2); c.get("a"); c.set("c", 3);
    assert.strictEqual(c.get("b"), undefined, "b should have been evicted");
    assert.strictEqual(c.get("a"), 1);
  });

  console.log("\nSemaphore");
  await t("never exceeds the limit", async () => {
    const s = new Semaphore(2);
    let active = 0, peak = 0;
    await Promise.all(Array.from({ length: 10 }, () => s.run(async () => {
      active++; peak = Math.max(peak, active);
      await new Promise(r => setTimeout(r, 10));
      active--;
    })));
    assert.strictEqual(peak, 2, "peak concurrency was " + peak);
  });

  console.log("\nytdlp wrapper (stub binary)");
  await t("parses a successful extraction", async () => {
    delete process.env.STUB_MODE;
    const m = await extractMedia("https://www.instagram.com/reel/Abc/", cfg());
    assert.strictEqual(m.url, "https://cdn.example.com/reel.mp4");
    assert.strictEqual(m.sizeBytes, 2097152);
    assert.strictEqual(m.ext, "mp4");
  });
  await t("rejects split audio/video rather than sending a silent video", async () => {
    process.env.STUB_MODE = "split";
    await assert.rejects(() => extractMedia("https://www.instagram.com/reel/Abc/", cfg()),
      (e) => e instanceof ExtractError && e.kind === "unknown" && /got 4/.test(e.message));
  });
  await t("classifies the login wall", async () => {
    process.env.STUB_MODE = "login";
    await assert.rejects(() => extractMedia("https://www.instagram.com/reel/Abc/", cfg()),
      (e) => e.kind === "login_required");
  });
  await t("classifies a dead post", async () => {
    process.env.STUB_MODE = "gone";
    await assert.rejects(() => extractMedia("https://www.instagram.com/reel/Abc/", cfg()),
      (e) => e.kind === "unavailable");
  });
  await t("a private post is per-post, not a host wall", async () => {
    process.env.STUB_MODE = "private";
    await assert.rejects(() => extractMedia("https://www.instagram.com/reel/Abc/", cfg()),
      (e) => e.kind === "unavailable");
  });
  await t("an age-restricted post is per-post, not a host wall", async () => {
    process.env.STUB_MODE = "restricted";
    await assert.rejects(() => extractMedia("https://www.instagram.com/reel/Abc/", cfg()),
      (e) => e.kind === "unavailable");
  });
  await t("a photo post is per-post, not a host wall", async () => {
    process.env.STUB_MODE = "novideo";
    await assert.rejects(() => extractMedia("https://www.instagram.com/reel/Abc/", cfg()),
      (e) => e.kind === "unavailable");
  });
  await t("an empty media response stays ambiguous, not 'private'", async () => {
    process.env.STUB_MODE = "empty";
    await assert.rejects(() => extractMedia("https://www.instagram.com/reel/Abc/", cfg()),
      (e) => e.kind === "unknown");
  });
  await t("stale cookies outrank the login redirect they cause", async () => {
    process.env.STUB_MODE = "cookies";
    await assert.rejects(() => extractMedia("https://www.instagram.com/reel/Abc/", cfg()),
      (e) => e.kind === "cookies_expired");
  });
  await t("unrecognised stderr falls back to unknown", async () => {
    process.env.STUB_MODE = "weird";
    await assert.rejects(() => extractMedia("https://www.instagram.com/reel/Abc/", cfg()),
      (e) => e.kind === "unknown");
  });
  await t("missing binary is reported as not_installed", async () => {
    delete process.env.STUB_MODE;
    await assert.rejects(() => extractMedia("https://www.instagram.com/reel/Abc/",
      cfg({ YTDLP_PATH: "/nonexistent/yt-dlp" })), (e) => e.kind === "not_installed");
  });

  report();
})();
