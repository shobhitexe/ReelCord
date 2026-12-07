import * as dotenv from "dotenv";
import { Enviroment } from "../models/env";

dotenv.config();

function positiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;

  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    console.warn(`[config] ${name}="${raw}" is not a positive integer, using ${fallback}`);
    return fallback;
  }

  return parsed;
}

function env(): Enviroment {
  return {
    TOKEN: process.env.TOKEN || "",
    YTDLP_PATH: process.env.YTDLP_PATH || "yt-dlp",
    IG_COOKIES_FILE: process.env.IG_COOKIES_FILE || undefined,
    CACHE_TTL_MS: positiveInt("CACHE_TTL_MS", 30 * 60 * 1000),
    MAX_CONCURRENT: positiveInt("MAX_CONCURRENT", 2),
    FETCH_TIMEOUT_MS: positiveInt("FETCH_TIMEOUT_MS", 90 * 1000),
    UPLOAD_LIMIT_BYTES: positiveInt("UPLOAD_LIMIT_BYTES", 10 * 1024 * 1024),
  };
}

export { env };
