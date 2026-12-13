// Shared serverless security layer for Vercel (/api/*) and Node (server.mjs):
// - Correlation IDs (X-Request-Id) + safe error masking
// - Same-origin / ALLOWED_ORIGINS CSRF guard for state-changing requests
// - Tiered sliding-window rate limiting (optional Upstash Redis REST + in-memory fallback)
// - Replay guard for quote notification receipts
import crypto from "node:crypto";

export const API_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
};

export const STATIC_SECURITY_HEADERS = {
  ...API_SECURITY_HEADERS,
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "Content-Security-Policy": [
    "default-src 'self'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "object-src 'none'",
    "form-action 'self'",
    "script-src 'self'",
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://server.arcgisonline.com https://*.arcgisonline.com https://upload.wikimedia.org https://thumb.wikimedia.org https://commons.wikimedia.org https://*.wikimedia.org https://*.wikipedia.org https://unpkg.com",
    "connect-src 'self' https://*.supabase.co https://router.project-osrm.org https://open.er-api.com https://api.exchangerate-api.com https://en.wikipedia.org https://*.wikipedia.org https://nominatim.openstreetmap.org https://server.arcgisonline.com https://*.arcgisonline.com",
    "media-src 'self' blob: https:",
  ].join("; "),
};

const MAX_MEMORY_KEYS = 5_000;
const memoryWindows = new Map();
const notifiedReceipts = new Map();

export function createRequestId() {
  return crypto.randomUUID();
}

/** Extract client IP safely from platform edge headers. */
export function clientIpFromHeaders(headers = {}) {
  const get = (name) => headers[name] ?? headers[name.toLowerCase()] ?? "";
  const vercelIp = String(get("x-vercel-forwarded-for") || "").split(",")[0]?.trim();
  if (vercelIp) return vercelIp.slice(0, 64);
  const realIp = String(get("x-real-ip") || "").trim();
  if (realIp) return realIp.slice(0, 64);
  const xff = String(get("x-forwarded-for") || "").split(",")[0]?.trim();
  if (xff) return xff.slice(0, 64);
  return "127.0.0.1";
}

function normalizeHost(raw) {
  return String(raw || "").split(",")[0].trim().toLowerCase();
}

/**
 * Reject cross-origin browser mutations (POST/PUT/PATCH/DELETE).
 * Same-origin browser requests and server/test requests without cross-site signals pass.
 */
export function checkRequestOrigin(method, headers = {}) {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return { ok: true };
  const get = (name) => String(headers[name] ?? headers[name.toLowerCase()] ?? "").trim();

  const fetchSite = get("sec-fetch-site").toLowerCase();
  if (fetchSite === "cross-site") {
    return { ok: false, reason: "Cross-site state-changing request rejected." };
  }

  const origin = get("origin");
  if (!origin) return { ok: true };
  if (origin === "null") return { ok: false, reason: "Null origin rejected." };

  let originUrl;
  try {
    originUrl = new URL(origin);
  } catch {
    return { ok: false, reason: "Malformed Origin header." };
  }

  const host = normalizeHost(get("x-forwarded-host") || get("host"));
  if (host && originUrl.host.toLowerCase() === host) return { ok: true };

  const configured = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  if (configured.includes(originUrl.origin.toLowerCase())) return { ok: true };

  // Permit localhost dev origins only outside production.
  if (process.env.NODE_ENV !== "production" &&
      (originUrl.hostname === "localhost" || originUrl.hostname === "127.0.0.1")) {
    return { ok: true };
  }

  return { ok: false, reason: "Origin is not permitted." };
}

function pruneMemoryMap(map, now) {
  if (map.size < MAX_MEMORY_KEYS) return;
  for (const [key, entry] of map) {
    if (entry.expiresAt <= now) map.delete(key);
  }
  if (map.size >= MAX_MEMORY_KEYS) {
    const oldest = map.keys().next().value;
    if (oldest !== undefined) map.delete(oldest);
  }
}

function checkMemoryWindow(key, limit, windowMs, now = Date.now()) {
  const existing = memoryWindows.get(key);
  if (!existing || existing.expiresAt <= now) {
    pruneMemoryMap(memoryWindows, now);
    memoryWindows.set(key, { count: 1, expiresAt: now + windowMs });
    return { allowed: true, limit, remaining: Math.max(0, limit - 1), retryAfterSec: Math.ceil(windowMs / 1000) };
  }
  existing.count += 1;
  const retryAfterSec = Math.max(1, Math.ceil((existing.expiresAt - now) / 1000));
  return {
    allowed: existing.count <= limit,
    limit,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSec,
  };
}

async function checkUpstashWindow(key, limit, windowMs) {
  const baseUrl = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!baseUrl || !token) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1_500);
  try {
    const response = await fetch(`${baseUrl.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      signal: controller.signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify([
        ["INCR", key],
        ["PEXPIRE", key, String(windowMs), "NX"],
        ["PTTL", key],
      ]),
    });
    if (!response.ok) return null;
    const data = await response.json();
    const count = Number(data?.[0]?.result);
    const pttl = Number(data?.[2]?.result);
    if (!Number.isFinite(count) || count < 1) return null;
    const retryAfterSec = Number.isFinite(pttl) && pttl > 0 ? Math.max(1, Math.ceil(pttl / 1000)) : Math.ceil(windowMs / 1000);
    return {
      allowed: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      retryAfterSec,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export const ROUTE_RATE_POLICIES = {
  "/api/generate-v2-itinerary": [
    { bucket: "ai-min", limit: 8, windowMs: 60_000 },
    { bucket: "ai-hr", limit: 30, windowMs: 3_600_000 },
  ],
  "/api/generate-itinerary": [
    { bucket: "ai1-min", limit: 6, windowMs: 60_000 },
    { bucket: "ai1-hr", limit: 25, windowMs: 3_600_000 },
  ],
  "/api/quote-request": [
    { bucket: "quote-15m", limit: 6, windowMs: 900_000 },
  ],
  "/api/foursquare": [
    { bucket: "fsq-min", limit: 45, windowMs: 60_000 },
  ],
};

/** Evaluate route-specific + global rate limits for an IP. */
export async function enforceRateLimit(pathname, ip, now = Date.now()) {
  const normalizedPath = pathname.replace(/\/$/, "");
  const policies = [
    { bucket: "global-min", limit: 120, windowMs: 60_000 },
    ...(ROUTE_RATE_POLICIES[normalizedPath] ?? []),
  ];
  let tightest = { allowed: true, limit: 120, remaining: 119, retryAfterSec: 60 };
  for (const policy of policies) {
    const key = `wr:rl:${policy.bucket}:${ip}`;
    const result = (await checkUpstashWindow(key, policy.limit, policy.windowMs))
      ?? checkMemoryWindow(key, policy.limit, policy.windowMs, now);
    if (!result.allowed) return result;
    if (result.remaining <= tightest.remaining) tightest = result;
  }
  return tightest;
}

export function rateLimitHeaders(rate) {
  if (!rate) return {};
  return {
    "X-RateLimit-Limit": String(rate.limit),
    "X-RateLimit-Remaining": String(rate.remaining),
    ...(!rate.allowed ? { "Retry-After": String(rate.retryAfterSec) } : {}),
  };
}

/** Remember a quote receipt that has already triggered an email in this runtime (24h TTL). */
export function hasNotifiedReceiptRecently(requestId, now = Date.now()) {
  const entry = notifiedReceipts.get(requestId);
  if (!entry) return false;
  if (entry.expiresAt <= now) {
    notifiedReceipts.delete(requestId);
    return false;
  }
  return true;
}

export function markReceiptNotified(requestId, ttlMs = 86_400_000, now = Date.now()) {
  pruneMemoryMap(notifiedReceipts, now);
  notifiedReceipts.set(requestId, { count: 1, expiresAt: now + ttlMs });
}

/** Reset in-memory rate-limit and replay state between unit tests. */
export function resetSecurityMemoryState() {
  memoryWindows.clear();
  notifiedReceipts.clear();
}
