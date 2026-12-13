import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkRequestOrigin,
  enforceRateLimit,
  resetSecurityMemoryState,
} from "../../../netlify/functions/_security.js";
import { netlifyRoute } from "../../../api/_netlify.js";
import {
  handler as foursquareHandler,
  validateFoursquareQuery,
} from "../../../netlify/functions/foursquare.js";
import { handler as quoteHandler } from "../../../netlify/functions/quote-request.js";
import { agodaLink, bookingLink, parseTrustedPartnerUrl } from "./affiliates.ts";
import { validateQuoteInput } from "./quoteRequests.ts";

test("origin guard blocks cross-site and mismatched Origin mutations while allowing same-origin", () => {
  assert.equal(checkRequestOrigin("GET", { origin: "https://evil.example" }).ok, true);
  assert.equal(
    checkRequestOrigin("POST", { "sec-fetch-site": "cross-site", host: "wanderroute.vercel.app" }).ok,
    false,
  );
  assert.equal(
    checkRequestOrigin("POST", { origin: "https://evil.example", host: "wanderroute.vercel.app" }).ok,
    false,
  );
  assert.equal(
    checkRequestOrigin("POST", { origin: "https://wanderroute.vercel.app", host: "wanderroute.vercel.app" }).ok,
    true,
  );
});

test("sliding-window rate limiter isolates IPs and blocks bursts over route quota", async () => {
  resetSecurityMemoryState();
  for (let attempt = 1; attempt <= 6; attempt += 1) {
    const res = await enforceRateLimit("/api/quote-request", "203.0.113.10", 1_000_000);
    assert.equal(res.allowed, true);
  }
  const blocked = await enforceRateLimit("/api/quote-request", "203.0.113.10", 1_000_100);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec > 0);

  const otherIp = await enforceRateLimit("/api/quote-request", "203.0.113.99", 1_000_100);
  assert.equal(otherIp.allowed, true);
  resetSecurityMemoryState();
});

test("Vercel gateway attaches security headers, rejects cross-origin POST, and stops quote replay", async () => {
  resetSecurityMemoryState();
  let calls = 0;
  const route = netlifyRoute(async () => ({
    handler: async () => {
      calls += 1;
      return { statusCode: 200, body: JSON.stringify({ emailed: true }) };
    },
  }));

  const crossOrigin = await route.POST(
    new Request("https://wanderroute.vercel.app/api/quote-request", {
      method: "POST",
      headers: {
        host: "wanderroute.vercel.app",
        origin: "https://attacker.example",
        "content-type": "application/json",
      },
      body: JSON.stringify({ requestId: "ec976a74-c47b-45a0-948c-b86b38677b13" }),
    }),
  );
  assert.equal(crossOrigin.status, 403);
  assert.equal(crossOrigin.headers.get("x-content-type-options"), "nosniff");
  assert.equal(crossOrigin.headers.get("x-frame-options"), "DENY");
  assert.ok(crossOrigin.headers.get("x-request-id"));

  const reqInit = {
    method: "POST",
    headers: {
      host: "wanderroute.vercel.app",
      origin: "https://wanderroute.vercel.app",
      "content-type": "application/json",
    },
    body: JSON.stringify({ requestId: "ec976a74-c47b-45a0-948c-b86b38677b13" }),
  };
  const first = await route.POST(new Request("https://wanderroute.vercel.app/api/quote-request", reqInit));
  assert.equal(first.status, 200);
  assert.deepEqual(await first.json(), { emailed: true });
  assert.equal(calls, 1);

  const replay = await route.POST(new Request("https://wanderroute.vercel.app/api/quote-request", reqInit));
  assert.equal(replay.status, 200);
  assert.deepEqual(await replay.json(), { emailed: false, code: "ALREADY_NOTIFIED" });
  assert.equal(calls, 1);
  resetSecurityMemoryState();
});

test("Foursquare proxy locks coordinates to Sri Lanka, whitelists params, and masks upstream errors", async () => {
  assert.equal(validateFoursquareQuery("ll=51.5074,-0.1278&limit=5").ok, false);
  assert.equal(validateFoursquareQuery("ll=13.0827,80.2707&limit=5").ok, false);
  assert.equal(validateFoursquareQuery("ll=7.2906,80.6337&secret=1").ok, false);
  assert.equal(validateFoursquareQuery("ll=7.2906,80.6337&radius=999999").ok, false);
  assert.equal(validateFoursquareQuery("ll=7.2906,80.6337&categories=19014;drop").ok, false);

  const valid = validateFoursquareQuery("ll=7.2906,80.6337&radius=8000&categories=19014&limit=15&sort=POPULARITY");
  assert.equal(valid.ok, true);

  const methodBlocked = await foursquareHandler({ httpMethod: "POST", rawQuery: "ll=7.2906,80.6337" });
  assert.equal(methodBlocked.statusCode, 405);

  const originalKey = process.env.FOURSQUARE_API_KEY;
  const originalFetch = globalThis.fetch;
  process.env.FOURSQUARE_API_KEY = "fsq-test-key";
  globalThis.fetch = (async () => {
    throw new Error("internal socket detail secret-token-xyz");
  }) as typeof fetch;
  try {
    const failed = await foursquareHandler({ httpMethod: "GET", rawQuery: "ll=7.2906,80.6337" });
    assert.equal(failed.statusCode, 502);
    assert.equal(failed.body.includes("secret-token-xyz"), false);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.FOURSQUARE_API_KEY;
    else process.env.FOURSQUARE_API_KEY = originalKey;
  }
});

test("quote notification honours durable notified_at column and stamps notified_at after Resend", async () => {
  const id = "11111111-2222-4333-8444-555555555555";
  const keys = ["SUPABASE_URL", "SUPABASE_SECRET_KEY", "RESEND_API_KEY", "QUOTE_ALERT_TO"] as const;
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const originalFetch = globalThis.fetch;
  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
  process.env.RESEND_API_KEY = "resend-test";
  process.env.QUOTE_ALERT_TO = "ops@example.test";

  const steps: string[] = [];
  let notifiedAt: string | null = null;
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const str = String(url);
    if (str.includes("/rest/v1/quote_requests") && (!init?.method || init.method === "GET")) {
      steps.push("select");
      return new Response(JSON.stringify([{
        id,
        full_name: "Menaka",
        email: "menaka@example.test",
        cities: ["Kandy", "Ella"],
        total_days: 5,
        travel_style: "comfort",
        estimated_total: 900,
        currency: "USD",
        notified_at: notifiedAt,
      }]), { status: 200 });
    }
    if (str === "https://api.resend.com/emails") {
      steps.push("resend");
      const headers = init?.headers as Record<string, string>;
      assert.equal(headers["Idempotency-Key"], `quote-request/${id}`);
      return new Response("{}", { status: 200 });
    }
    if (str.includes("/rest/v1/quote_requests") && init?.method === "PATCH") {
      steps.push("patch");
      notifiedAt = JSON.parse(String(init.body)).notified_at;
      return new Response(null, { status: 204 });
    }
    throw new Error(`Unexpected URL ${str}`);
  }) as typeof fetch;

  try {
    const first = await quoteHandler({ httpMethod: "POST", body: JSON.stringify({ requestId: id }) });
    assert.equal(first.statusCode, 200);
    assert.equal(JSON.parse(first.body).emailed, true);
    assert.deepEqual(steps, ["select", "resend", "patch"]);
    assert.ok(notifiedAt);

    steps.length = 0;
    const second = await quoteHandler({ httpMethod: "POST", body: JSON.stringify({ requestId: id }) });
    assert.equal(second.statusCode, 200);
    assert.deepEqual(JSON.parse(second.body), { emailed: false, code: "ALREADY_NOTIFIED" });
    assert.deepEqual(steps, ["select"]);
  } finally {
    globalThis.fetch = originalFetch;
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

test("affiliate helpers reject untrusted domains and non-HTTPS schemes", () => {
  assert.equal(parseTrustedPartnerUrl("javascript:alert(1)", "booking.com"), null);
  assert.equal(parseTrustedPartnerUrl("http://www.booking.com/hotel/lk/test.html", "booking.com"), null);
  assert.equal(parseTrustedPartnerUrl("https://booking.com.attacker.test/phish", "booking.com"), null);
  assert.ok(parseTrustedPartnerUrl("https://www.booking.com/hotel/lk/heritance-kandalama.html", "booking.com"));

  const safeBooking = bookingLink("Heritance", "Dambulla", undefined, undefined, "https://evil.example/steal");
  assert.equal(new URL(safeBooking).hostname, "www.booking.com");

  const safeAgoda = agodaLink("Heritance", "Dambulla", "javascript:alert(1)");
  assert.equal(new URL(safeAgoda).hostname, "www.agoda.com");
});

test("quote input validator catches malformed email and out-of-range traveller count", () => {
  assert.equal(validateQuoteInput({ fullName: "Ada", email: "ada@example.com", travellers: 2 }), null);
  assert.ok(validateQuoteInput({ fullName: "", email: "ada@example.com" }));
  assert.ok(validateQuoteInput({ fullName: "Ada", email: "not-an-email" }));
  assert.ok(validateQuoteInput({ fullName: "Ada", email: "ada@example.com", travellers: 99 }));
});
