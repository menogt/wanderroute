import assert from "node:assert/strict";
import { test } from "node:test";
import { handler } from "../../../netlify/functions/generate-v2-itinerary.js";

const KEYS = ["GEMINI_API_KEY", "GEMINI_MODEL", "GROQ_API_KEY", "GROQ_FALLBACK_MODEL", "OPENROUTER_API_KEY", "NVIDIA_API_KEY", "NVIDIA_MODEL"] as const;

/** A request of `days` days, each with `perDay` candidate places carrying long, database-like IDs. */
function tripRequest(days: number, perDay = 6) {
  return { schemaVersion: 2, routeConceptId: "route-a", interests: ["culture"], pace: "BALANCED",
    days: Array.from({ length: days }, (_, index) => ({ day: index + 1, city: "Kandy",
      places: Array.from({ length: perDay }, (_, p) => ({ id: `d${index + 1}-${p}-0f8fad5b-d9cb-469f-a165-70867728950e`,
        name: `A fairly long place name number ${p} on day ${index + 1}`, category: "attraction" })) })) };
}
const validReply = (request: ReturnType<typeof tripRequest>) => JSON.stringify({ schemaVersion: 2, routeConceptId: "route-a",
  days: request.days.map(day => ({ day: day.day, placeIds: [day.places[0].id] })) });

async function withEnv(env: Partial<Record<typeof KEYS[number], string>>, fetchImpl: typeof fetch, run: () => Promise<void>) {
  const saved = Object.fromEntries(KEYS.map(key => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  for (const key of KEYS) delete process.env[key];
  Object.assign(process.env, env);
  globalThis.fetch = fetchImpl;
  try { await run(); } finally {
    globalThis.fetch = originalFetch;
    for (const key of KEYS) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; }
  }
}

test("Gemini flash-lite is asked first, through its OpenAI-compatible endpoint, when its key is set", async () => {
  const request = tripRequest(3);
  const calls: { url: string; auth: string; body: any }[] = [];
  await withEnv({ GEMINI_API_KEY: "gemini-test", GROQ_API_KEY: "groq-test" }, (async (url: string, init: RequestInit) => {
    calls.push({ url, auth: String((init.headers as Record<string, string>).Authorization), body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify({ choices: [{ message: { content: validReply(request) } }] }), { status: 200 });
  }) as typeof fetch, async () => {
    const response = await handler({ httpMethod: "POST", body: JSON.stringify(request) });
    assert.equal(response.statusCode, 200);
    assert.equal(calls.length, 1);
    assert.equal(new URL(calls[0].url).hostname, "generativelanguage.googleapis.com");
    assert.equal(calls[0].auth, "Bearer gemini-test");
    assert.equal(calls[0].body.model, "gemini-3.5-flash-lite");
    assert.equal(calls[0].body.reasoning_effort, "low");
    assert.deepEqual(calls[0].body.response_format, { type: "json_object" });
    assert.equal(response.headers["X-WanderRoute-Model"], "gemini-3.5-flash-lite");
  });
});

test("Groq takes over when Gemini is rate limited, and GEMINI_MODEL can turn Gemini off", async () => {
  const request = tripRequest(3);
  const hosts: string[] = [];
  await withEnv({ GEMINI_API_KEY: "gemini-test", GROQ_API_KEY: "groq-test" }, (async (url: string) => {
    hosts.push(new URL(url).hostname);
    return url.includes("googleapis")
      ? new Response(JSON.stringify([{ error: { code: 429, status: "RESOURCE_EXHAUSTED" } }]), { status: 429 })
      : new Response(JSON.stringify({ choices: [{ message: { content: validReply(request) } }] }), { status: 200 });
  }) as typeof fetch, async () => {
    const response = await handler({ httpMethod: "POST", body: JSON.stringify(request) });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(hosts, ["generativelanguage.googleapis.com", "api.groq.com"]);
    assert.equal(response.headers["X-WanderRoute-Model"], "openai/gpt-oss-120b");

    process.env.GEMINI_MODEL = "none";
    hosts.length = 0;
    await handler({ httpMethod: "POST", body: JSON.stringify(request) });
    assert.deepEqual(hosts, ["api.groq.com"]);
  });
});

test("long trips skip Groq instead of sending a request its free limit refuses", async () => {
  const longTrip = tripRequest(14, 12);
  const hosts: string[] = [];
  await withEnv({ GEMINI_API_KEY: "gemini-test", GROQ_API_KEY: "groq-test" }, (async (url: string) => {
    hosts.push(new URL(url).hostname);
    return new Response(JSON.stringify({ error: { code: "rate_limit_exceeded" } }), { status: 429 });
  }) as typeof fetch, async () => {
    const response = await handler({ httpMethod: "POST", body: JSON.stringify(longTrip) });
    assert.equal(response.statusCode, 502);
    // Gemini was tried; none of the three Groq models was called.
    assert.deepEqual(hosts, ["generativelanguage.googleapis.com"]);
  });
});

test("the reply allowance grows with the trip, and Groq gets only the room its limit leaves", async () => {
  const bodies: any[] = [];
  const answer = (request: ReturnType<typeof tripRequest>) => (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)));
    return new Response(JSON.stringify({ choices: [{ message: { content: validReply(request) } }] }), { status: 200 });
  }) as typeof fetch;
  const short = tripRequest(3), long = tripRequest(14, 6);
  await withEnv({ GEMINI_API_KEY: "gemini-test" }, answer(short), async () => {
    await handler({ httpMethod: "POST", body: JSON.stringify(short) });
  });
  await withEnv({ GEMINI_API_KEY: "gemini-test" }, answer(long), async () => {
    await handler({ httpMethod: "POST", body: JSON.stringify(long) });
  });
  await withEnv({ GROQ_API_KEY: "groq-test", GROQ_FALLBACK_MODEL: "none" }, answer(long), async () => {
    await handler({ httpMethod: "POST", body: JSON.stringify(long) });
  });
  const [geminiShort, geminiLong, groqLong] = bodies.map(body => body.max_tokens);
  assert.equal(geminiShort, 1_200 + 220 * 3);
  assert.equal(geminiLong, 1_200 + 220 * 14);
  assert.ok(groqLong < geminiLong && groqLong > 400 + 120 * 14, `groq allowance ${groqLong}`);
});

test("NVIDIA Nemotron is the last resort: used only after Gemini and Groq fail, with thinking off", async () => {
  const request = tripRequest(3);
  const calls: { host: string; body: any }[] = [];
  const env = { GEMINI_API_KEY: "gemini-test", GROQ_API_KEY: "groq-test", NVIDIA_API_KEY: "nvidia-test" };
  await withEnv(env, (async (url: string, init: RequestInit) => {
    calls.push({ host: new URL(url).hostname, body: JSON.parse(String(init.body)) });
    return url.includes("nvidia")
      ? new Response(JSON.stringify({ choices: [{ message: { content: validReply(request) } }] }), { status: 200 })
      : new Response(JSON.stringify({ error: { code: "rate_limit_exceeded" } }), { status: 429 });
  }) as typeof fetch, async () => {
    const response = await handler({ httpMethod: "POST", body: JSON.stringify(request) });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(calls.map(call => call.host), ["generativelanguage.googleapis.com", "api.groq.com", "api.groq.com", "api.groq.com", "integrate.api.nvidia.com"]);
    const nvidia = calls[calls.length - 1].body;
    assert.equal(nvidia.model, "nvidia/nemotron-3.5-super-vl-120b-a12b");
    assert.deepEqual(nvidia.chat_template_kwargs, { enable_thinking: false });
    assert.equal(nvidia.reasoning_effort, undefined);
    assert.equal(response.headers["X-WanderRoute-Model"], "nvidia/nemotron-3.5-super-vl-120b-a12b");

    process.env.NVIDIA_MODEL = "none";
    calls.length = 0;
    const off = await handler({ httpMethod: "POST", body: JSON.stringify(request) });
    assert.equal(off.statusCode, 502);
    assert.ok(!calls.some(call => call.host.includes("nvidia")));
  });
});

test("NVIDIA is never called when a fast model answers", async () => {
  const request = tripRequest(3);
  const hosts: string[] = [];
  await withEnv({ GEMINI_API_KEY: "gemini-test", NVIDIA_API_KEY: "nvidia-test", NVIDIA_MODEL: "nvidia/nemotron-3-ultra-550b-a55b" }, (async (url: string) => {
    hosts.push(new URL(url).hostname);
    return new Response(JSON.stringify({ choices: [{ message: { content: validReply(request) } }] }), { status: 200 });
  }) as typeof fetch, async () => {
    const response = await handler({ httpMethod: "POST", body: JSON.stringify(request) });
    assert.equal(response.statusCode, 200);
    assert.deepEqual(hosts, ["generativelanguage.googleapis.com"]);
  });
});
