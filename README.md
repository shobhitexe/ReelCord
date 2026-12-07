# ReelCord

ReelCord Bot enhances your Discord experience by automatically fetching and displaying Instagram videos or reels from shared links. Share an Instagram link in a designated channel, and the bot will present the video or reel content directly within the chat.

## Features
- 🎥 Auto-fetching - Retrieve Instagram videos and reels on-the-fly.
- 🔗 Direct Link Support - Share an Instagram link and the bot does the rest.
- 🤖 Fully Automated - Runs seamlessly once set up.

## Usage
- Share Link: Post an Instagram video or reel link in the designated channel.
- Automatic Detection: The bot detects the link and fetches the content.
- Content Display: The video or reel appears directly in the channel for all to see.

## How extraction works

Extraction is delegated to [yt-dlp](https://github.com/yt-dlp/yt-dlp) rather than
hand-rolled against Instagram's private web API. Instagram rotates its GraphQL
endpoints and document IDs regularly, and keeping up with that by hand is a
losing game — yt-dlp has a community doing it full time. Keeping the bot
working is then a matter of keeping yt-dlp current.

**yt-dlp must be installed on the host**, and it needs its extras. yt-dlp
declares no mandatory dependencies, and without `curl-cffi` it cannot
impersonate a browser — the Instagram extractor then sends its GraphQL
request with an empty body and falls through to a webpage scrape that no
longer carries the media. The Docker image installs it into a venv at
`/opt/ytdlp`. Locally:

```bash
pipx install "yt-dlp[default,curl-cffi]"
```

A plain `brew install yt-dlp` may work, but Homebrew does not guarantee
curl_cffi is present, so prefer the command above.

## Configuration

Only `TOKEN` is required.

| Variable | Default | Purpose |
| --- | --- | --- |
| `TOKEN` | — | Discord bot token. |
| `YTDLP_PATH` | `yt-dlp` | Path to the yt-dlp executable. |
| `IG_COOKIES_FILE` | _unset_ | Netscape-format cookies file, used when Instagram demands a login. |
| `CACHE_TTL_MS` | `1800000` | How long a resolved CDN URL is cached (30 min). |
| `MAX_CONCURRENT` | `2` | Maximum simultaneous yt-dlp processes. |
| `FETCH_TIMEOUT_MS` | `90000` | Timeout for one extraction or download. |
| `UPLOAD_LIMIT_BYTES` | `10485760` | Conservative attachment ceiling before falling back to posting a link. |

### When Instagram demands a login

Instagram has been closing off anonymous access incrementally. When it does,
requests come back as `401` with `require_login: true`, and yt-dlp reports a
rate-limit or login error. Datacenter IPs — which is to say any PaaS host —
are gated far more aggressively than residential ones, so expect to hit this
in production before you hit it locally.

Check whether the host is currently gated. Run the bot's own extractor
rather than a bare `yt-dlp -g`: the bot asks for a single pre-muxed file, and
that can fail where `-g` succeeds by returning separate audio and video
streams.

```bash
npm run compile && node -e 'require("./dist/service/ytdlp.js").extractMedia(process.argv[1], require("./dist/config/config.js").env()).then(console.log, e => console.log(e.kind, e.message))' "https://www.instagram.com/reel/<shortcode>/"
```

Run it against a reel you know is public, and read the result like this:

| Output | Meaning |
| --- | --- |
| `{ url: ... }` | Working. No cookies needed. |
| `login_required` | The host is gated. Cookies will help. |
| `cookies_expired` | `IG_COOKIES_FILE` is stale. Replace it. |
| `unavailable` | That one post is private, age-restricted, or has no video. Try another reel. |
| `unknown` | Ambiguous — Instagram returned nothing useful. On a reel you know is public, **try cookies**. |

`login_required` is the definitive signal that cookies are needed, but it is
not the only one: Instagram can also return an empty response that yt-dlp
cannot attribute, which surfaces as `unknown`. Treat `unknown` on a
known-public reel as a likely gate rather than a broken post.

To fix a gated host, export cookies from a browser session and point
`IG_COOKIES_FILE` at the file.

**Use a burner account.** Automated access can get an account checkpointed or
banned, and the cookies file is a live credential — mount it as a secret,
never commit it.

## Tests

```bash
npm test
```

The suites drive the real extraction wrapper against stub `yt-dlp` binaries
in `test/stubs/`, so they send no traffic to Instagram and pass offline. They
cover link parsing (including that a `/share/` token is never mistaken for a
shortcode, and that shell metacharacters cannot reach the subprocess), the
cache and in-flight deduplication, the login-wall cooldown, and the error
classification behind each user-facing message.

They deliberately do *not* prove extraction works against Instagram today —
only the command under "When Instagram demands a login" does that.

## Contribute
Interested in improving the bot? Contributions are welcome!
