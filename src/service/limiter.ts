import { env } from "../config/config";
import { Semaphore } from "../utils/semaphore";

/**
 * One shared gate for all outbound work: extraction *and* download.
 *
 * Both matter. Extractions hit Instagram, which rate-limits by IP. Downloads
 * buffer the whole file in memory, so N unbounded downloads on a small host
 * is an out-of-memory waiting to happen.
 */
export const limiter = new Semaphore(env().MAX_CONCURRENT);
