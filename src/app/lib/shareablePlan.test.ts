import assert from "node:assert/strict";
import { test } from "node:test";
import {
  decodeSharedPlan,
  encodeSharedPlan,
  whatsappShareUrl,
  type SharedPlanSnapshot,
} from "./shareablePlan.ts";
import { SERVICE_LABELS } from "./planningQuote.ts";
import { handler as quoteHandler } from "../../../netlify/functions/quote-request.js";

const sampleSnapshot: SharedPlanSnapshot = {
  v: 1,
  title: "Cultural Triangle, Hills & South Coast",
  days: 8,
  travellers: 2,
  currency: "USD",
  budgetAmount: 2200,
  estMin: 1450,
  estMax: 2100,
  stops: [
    { city: "Sigiriya", nights: 2 },
    { city: "Kandy", nights: 2 },
    { city: "Ella", nights: 2 },
    { city: "Galle", nights: 1 },
  ],
  schedule: [
    { day: 1, date: "2026-05-01", city: "Sigiriya", activities: ["Pidurangala Rock", "Sigiriya Lion Rock"] },
    { day: 2, date: "2026-05-02", city: "Kandy", activities: ["Temple of the Sacred Tooth Relic"] },
  ],
};

test("shareable trip snapshots round-trip cleanly through URL-safe tokens", () => {
  const token = encodeSharedPlan(sampleSnapshot);
  assert.match(token, /^[A-Za-z0-9_-]+$/);
  const decoded = decodeSharedPlan(token);
  assert.deepEqual(decoded, sampleSnapshot);

  const wa = whatsappShareUrl(sampleSnapshot, `https://wanderroute.vercel.app/?trip=${token}`);
  assert.ok(wa.startsWith("https://wa.me/?text="));
  assert.ok(decodeURIComponent(wa).includes("Sigiriya (2n) → Kandy (2n)"));
});

test("decodeSharedPlan safely rejects malformed, tampered, or oversized tokens", () => {
  assert.equal(decodeSharedPlan(null), null);
  assert.equal(decodeSharedPlan(""), null);
  assert.equal(decodeSharedPlan("not!valid!base64"), null);
  assert.equal(decodeSharedPlan("A".repeat(7000)), null);

  // Wrong schema version
  const badVer = Buffer.from(JSON.stringify({ v: 2, t: "Trip", d: 5, p: 2, c: "USD", s: [], sc: [[1, "", "Kandy", "", []]] })).toString("base64url");
  assert.equal(decodeSharedPlan(badVer), null);

  // Out-of-range days
  const badDays = Buffer.from(JSON.stringify({ v: 1, t: "Trip", d: 99, p: 2, c: "USD", s: [], sc: [[1, "", "Kandy", "", []]] })).toString("base64url");
  assert.equal(decodeSharedPlan(badDays), null);
});

test("full-journey quote service is exposed and traveller receipt email respects verified domain guard", async () => {
  assert.ok(SERVICE_LABELS.FULL_JOURNEY.includes("Complete trip arrangement"));

  const id = "22222222-3333-4444-8555-666666666666";
  const keys = [
    "SUPABASE_URL", "SUPABASE_SECRET_KEY", "RESEND_API_KEY",
    "QUOTE_ALERT_TO", "QUOTE_ALERT_FROM", "QUOTE_CONFIRM_TRAVELLER",
  ] as const;
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
  const originalFetch = globalThis.fetch;

  process.env.SUPABASE_URL = "https://example.supabase.co";
  process.env.SUPABASE_SECRET_KEY = "sb_secret_test";
  process.env.RESEND_API_KEY = "resend-test";
  process.env.QUOTE_ALERT_TO = "ops@wanderroute.lk";
  process.env.QUOTE_ALERT_FROM = "WanderRoute <quotes@wanderroute.lk>";
  process.env.QUOTE_CONFIRM_TRAVELLER = "true";

  const sent: Array<{ to: string[]; subject: string; idempotencyKey: string; text: string }> = [];
  globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
    const str = String(url);
    if (str.includes("/rest/v1/quote_requests")) {
      return new Response(JSON.stringify([{
        id,
        full_name: "Maya",
        email: "maya@example.com",
        cities: ["Kandy", "Ella"],
        total_days: 7,
        itinerary_json: { kind: "planning-v2", request: { service: "FULL_JOURNEY", vehicle: "CAR" } },
      }]), { status: 200 });
    }
    if (str === "https://api.resend.com/emails") {
      const body = JSON.parse(String(init?.body));
      const headers = init?.headers as Record<string, string>;
      sent.push({ to: body.to, subject: body.subject, idempotencyKey: headers["Idempotency-Key"], text: body.text });
      return new Response("{}", { status: 200 });
    }
    throw new Error(`Unexpected fetch ${str}`);
  }) as typeof fetch;

  try {
    const res = await quoteHandler({ httpMethod: "POST", body: JSON.stringify({ requestId: id }) });
    assert.equal(res.statusCode, 200);
    assert.equal(JSON.parse(res.body).emailed, true);
    assert.equal(sent.length, 2);
    assert.deepEqual(sent[0].to, ["ops@wanderroute.lk"]);
    assert.ok(sent[0].text.includes("Complete trip arrangement"));
    assert.deepEqual(sent[1].to, ["maya@example.com"]);
    assert.equal(sent[1].idempotencyKey, `quote-confirm/${id}`);
    assert.ok(sent[1].subject.includes("22222222"));

    // Sandbox onboarding@resend.dev must NOT try to email external travellers.
    sent.length = 0;
    process.env.QUOTE_ALERT_FROM = "WanderRoute <onboarding@resend.dev>";
    await quoteHandler({ httpMethod: "POST", body: JSON.stringify({ requestId: id }) });
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ["ops@wanderroute.lk"]);
  } finally {
    globalThis.fetch = originalFetch;
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});
