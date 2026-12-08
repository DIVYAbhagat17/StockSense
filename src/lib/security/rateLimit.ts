interface WindowEntry {
  count: number;
  resetAt: number;
}

const ipHits = new Map<string, WindowEntry>();
let dailyLlmCount = 0;
let dailyResetDate = new Date().toISOString().slice(0, 10);

export const RATE_LIMIT_WINDOW_MS = 60_000;
export const RATE_LIMIT_MAX_PER_IP = 20;
export const GLOBAL_DAILY_LLM_CAP = 200;

export function checkIpRateLimit(ip: string, now = Date.now()): {
  allowed: boolean;
  remaining: number;
} {
  const entry = ipHits.get(ip);
  if (!entry || now >= entry.resetAt) {
    ipHits.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return { allowed: true, remaining: RATE_LIMIT_MAX_PER_IP - 1 };
  }
  if (entry.count >= RATE_LIMIT_MAX_PER_IP) {
    return { allowed: false, remaining: 0 };
  }
  entry.count += 1;
  return { allowed: true, remaining: RATE_LIMIT_MAX_PER_IP - entry.count };
}

export function checkAndIncrementDailyLlmCap(todayIso = new Date().toISOString().slice(0, 10)): boolean {
  if (todayIso !== dailyResetDate) {
    dailyResetDate = todayIso;
    dailyLlmCount = 0;
  }
  if (dailyLlmCount >= GLOBAL_DAILY_LLM_CAP) {
    return false;
  }
  dailyLlmCount += 1;
  return true;
}

export function _resetRateLimitsForTest(): void {
  ipHits.clear();
  dailyLlmCount = 0;
  dailyResetDate = new Date().toISOString().slice(0, 10);
}
