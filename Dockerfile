FROM node:20-alpine

# yt-dlp carries the Instagram extraction logic, so it is a runtime
# dependency rather than a build tool, and ffmpeg is what it uses to handle
# containers.
#
# It is installed into a venv from PyPI rather than via `apk add yt-dlp` for
# two reasons: Alpine's packaged build lags upstream, and a plain
# `pip install` into the system interpreter is refused under PEP 668.
#
# The extras are not optional. yt-dlp declares `dependencies = []`, so a bare
# `pip install yt-dlp` pulls in neither requests nor certifi; `default`
# supplies those. `curl-cffi` supplies browser impersonation, without which
# the extractor sends its Instagram GraphQL request with an empty body and
# silently falls through to a webpage scrape that no longer carries the
# media. curl_cffi publishes musllinux wheels, so this needs no compiler.
#
# Rebuild this image on a schedule. Instagram rotates its endpoints often,
# and a yt-dlp that is months old fails exactly the way a hand-rolled
# scraper does.
RUN apk add --no-cache python3 py3-pip ffmpeg \
    && python3 -m venv /opt/ytdlp \
    && /opt/ytdlp/bin/pip install --no-cache-dir --upgrade "yt-dlp[default,curl-cffi]"

ENV YTDLP_PATH=/opt/ytdlp/bin/yt-dlp

WORKDIR /usr/src/app

COPY package*.json ./

RUN npm install

COPY ./ ./

RUN npm run compile

CMD [ "npm", "run", "start" ]
