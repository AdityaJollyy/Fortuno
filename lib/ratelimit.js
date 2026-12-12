import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

import { ActionError } from "@/lib/action";

const REQUESTS = Number(process.env.RATE_LIMIT_REQUESTS ?? 10);
const WINDOW = process.env.RATE_LIMIT_WINDOW ?? "1 h";

// Hard ceiling on what rate limiting may add to a request. Upstash normally
// answers in 10-40ms from the same region, so anything near this is an outage.
const TIMEOUT_MS = 400;

// Not configured locally? Skip the check rather than crash the app on import.
const isConfigured = Boolean(
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN,
);

const ratelimit = isConfigured
  ? new Ratelimit({
      redis: new Redis({
        url: process.env.UPSTASH_REDIS_REST_URL,
        token: process.env.UPSTASH_REDIS_REST_TOKEN,
        // The SDK default is 5 attempts with exponential backoff, which costs
        // ~4.2s of dead wait when the host does not resolve at all. One short
        // retry covers a dropped packet; anything worse is handled by the
        // timeout below.
        retry: { retries: 1, backoff: () => 100 },
      }),
      limiter: Ratelimit.slidingWindow(REQUESTS, WINDOW),
      prefix: "fortuno",
      // Analytics costs an extra Redis write on every single check.
      analytics: false,
    })
  : null;

// Call right after requireUser(), passing the app user id — the limit should
// follow the account, not an IP that changes on every mobile network hop.
export async function requireWithinRateLimit(identifier) {
  if (!ratelimit) return;

  let allowed = true;
  let timer;

  try {
    // Whichever settles first wins. A slow or unreachable Redis therefore
    // costs the user TIMEOUT_MS, never the full retry budget.
    const result = await Promise.race([
      ratelimit.limit(identifier),
      new Promise((resolve) => {
        timer = setTimeout(
          () => resolve({ success: true, timedOut: true }),
          TIMEOUT_MS,
        );
      }),
    ]);

    if (result.timedOut) {
      console.warn("Rate limit check timed out — allowing request");
      return;
    }

    allowed = result.success;
  } catch (error) {
    // Fail open: Redis being unreachable must not stop people using the app.
    console.error("Rate limit check failed:", error);
    return;
  } finally {
    // Promise.race does not cancel the loser. Without this the pending timer
    // keeps the event loop busy and can hold the function instance open.
    clearTimeout(timer);
  }

  if (!allowed) {
    throw new ActionError("Too many requests. Please try again later.");
  }
}
