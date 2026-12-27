const WINDOW_MS = 10_000;
const MAX_MESSAGES = 5;
const timestampsByUser = new Map<string, number[]>();

export interface ChatRateLimitResult {
  allowed: boolean;
  retryAfterMs: number;
}

export function checkChatRateLimit(userId: string): ChatRateLimitResult {
  const now = Date.now();
  const cutoff = now - WINDOW_MS;
  const timestamps = (timestampsByUser.get(userId) ?? []).filter(
    (timestamp) => timestamp >= cutoff
  );

  if (timestamps.length >= MAX_MESSAGES) {
    timestampsByUser.set(userId, timestamps);
    return {
      allowed: false,
      retryAfterMs: Math.max(1, WINDOW_MS - (now - timestamps[0]))
    };
  }

  timestamps.push(now);
  timestampsByUser.set(userId, timestamps);
  return { allowed: true, retryAfterMs: 0 };
}

export function resetRateLimits(): void {
  timestampsByUser.clear();
}
