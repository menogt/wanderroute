const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const NVIDIA_URL = "https://integrate.api.nvidia.com/v1/chat/completions";
const MODEL = "openai/gpt-oss-120b";
// Free Groq backups, tried in order. Each model has its own free limit (8K tokens a minute, checked
// 21 Nov 2026), so each adds about one full plan a minute. Llama 3.x and Qwen3-32B were shut down in 2026.
const FALLBACK_MODELS = ["openai/gpt-oss-20b", "qwen/qwen3.8-27b"];
// Gemini goes first when GEMINI_API_KEY is set: its free tier (checked 5 Dec 2026) allows 15 requests a minute,
// 500 a day and 250K tokens a minute for flash-lite, so long trips and bursts fit. gemini-3.5-flash allows only
// 20 requests a day, so it is not a default. GEMINI_MODEL: "none" to disable, or a comma-separated list.
const GEMINI_MODELS = ["gemini-3.5-flash-lite"];
// Groq's free tier counts the prompt plus the reply allowance against 8,000 tokens a minute per model;
// a request bigger than that is refused outright, so long trips skip Groq instead of waiting to fail.
const GROQ_REQUEST_TOKEN_LIMIT = 7_800;
// The browser gives up after 28 s (Vercel Hobby maxDuration is 30 s); budget timeouts so both
// primary Gemini and fallback Groq models get clean turns even after a cold start.
const DEADLINE_MS = 23_000;
const FIRST_PROVIDER_TIMEOUT_MS = 10_500;
const FALLBACK_PROVIDER_TIMEOUT_MS = 7_500;
// NVIDIA Nemotron (build.nvidia.com free tier, tested 23 Dec 2026) is the last resort after Gemini and Groq:
// valid, full plans every time and 40 requests a minute, but 15-70 s per plan, so it gets its own longer
// window and only runs when the fast models have failed. The browser waits 60 s and Vercel allows 60 s.
// NVIDIA_MODEL picks the model; NVIDIA_MODEL=none turns it off.
const NVIDIA_DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl-120b-a12b";
const SLOW_BACKUP_DEADLINE_MS = 55_000;
const SLOW_BACKUP_MIN_MS = 15_000;
const MAX_BODY_BYTES = 100_000;
const MAX_PLACES = 15;

function json(statusCode, payload) {
  return { statusCode, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
}

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const shortText = (value, max = 160) => typeof value === "string" && value.length > 0 && value.length <= max;
const PER_DAY = { SLOW_TRAVEL: 1, RELAXED: 2, BALANCED: 2, PACKED: 3 };
// Places the traveller chose are already on the day; the model fills only the slots left.
const pinnedIds = day => Array.isArray(day.fixed) ? day.fixed : [];
const openSlots = (request, index) => Math.max(0, PER_DAY[request.pace ?? "BALANCED"] - pinnedIds(request.days[index]).length);

function validateRequest(body) {
  if (!object(body) || body.schemaVersion !== 2 || !shortText(body.routeConceptId, 160) ||
      !Array.isArray(body.days) || body.days.length < 2 || body.days.length > 21 ||
      !Array.isArray(body.interests) || body.interests.length > 8 ||
      body.interests.some(value => !shortText(value, 40)) ||
      !["SLOW_TRAVEL", "RELAXED", "BALANCED", "PACKED", undefined].includes(body.pace)) return false;
  return body.days.every((day, index) => object(day) && day.day === index + 1 && shortText(day.city, 80) &&
    Array.isArray(day.places) && day.places.length <= MAX_PLACES &&
    day.places.every(place => object(place) && shortText(place.id, 160) && shortText(place.name, 160) &&
      ["attraction", "beach", "temple"].includes(place.category)) &&
    new Set(day.places.map(place => place.id)).size === day.places.length &&
    (day.fixed === undefined || Array.isArray(day.fixed) && day.fixed.length <= 6 &&
      new Set(day.fixed).size === day.fixed.length && day.fixed.every(id => day.places.some(place => place.id === id))));
}

function validateModel(value, request) {
  if (!object(value) || value.schemaVersion !== 2 || value.routeConceptId !== request.routeConceptId ||
      !Array.isArray(value.days) || value.days.length !== request.days.length) return false;
  const used = new Set(request.days.flatMap(pinnedIds));
  return value.days.every((day, index) => {
    const allowed = new Set(request.days[index].places.map(place => place.id));
    const pinned = pinnedIds(request.days[index]);
    const valid = object(day) && day.day === index + 1 && Array.isArray(day.placeIds) && day.placeIds.length <= openSlots(request, index) &&
      day.placeIds.every(id => typeof id === "string" && allowed.has(id) && !used.has(id)) &&
      new Set(day.placeIds).size === day.placeIds.length &&
      (day.note === undefined || typeof day.note === "string" && day.note.length <= 240) &&
      (day.descriptions === undefined || Array.isArray(day.descriptions) && day.descriptions.length <= 6 &&
        day.descriptions.every(description => object(description) &&
          (day.placeIds.includes(description.placeId) || pinned.includes(description.placeId)) &&
          typeof description.text === "string" && description.text.length <= 240));
    if (valid) day.placeIds.forEach(id => used.add(id));
    return valid;
  });
}

const clip = (text, max = 240) => text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/**
 * Keeps the usable part of a model reply instead of discarding it for one slip: drops unknown,
 * repeated or surplus place IDs, clips long text and fills missing days with open time.
 * Returns null when too little is left to be worth showing, so the next provider can try.
 */
function repairModel(value, request) {
  if (!object(value) || !Array.isArray(value.days)) return null;
  const sameLength = value.days.length === request.days.length;
  const used = new Set(request.days.flatMap(pinnedIds));
  let repairs = 0, missing = 0, kept = 0;
  const days = request.days.map((requested, index) => {
    const found = value.days.find(day => object(day) && day.day === index + 1) ?? (sameLength && object(value.days[index]) ? value.days[index] : undefined);
    if (!found) { missing++; repairs++; return { day: index + 1, placeIds: [] }; }
    const allowed = new Set(requested.places.map(place => place.id));
    const pinned = pinnedIds(requested);
    const raw = Array.isArray(found.placeIds) ? found.placeIds : [];
    const placeIds = [];
    for (const id of raw) {
      if (typeof id === "string" && allowed.has(id) && !used.has(id) && placeIds.length < openSlots(request, index)) { placeIds.push(id); used.add(id); }
    }
    repairs += raw.length - placeIds.length; kept += placeIds.length;
    const day = { day: index + 1, placeIds };
    if (typeof found.note === "string" && found.note.trim()) { day.note = clip(found.note.trim()); if (day.note !== found.note.trim()) repairs++; }
    if (Array.isArray(found.descriptions)) {
      const described = new Set();
      day.descriptions = found.descriptions.filter(item => object(item) && typeof item.text === "string" && item.text.trim() &&
        (placeIds.includes(item.placeId) || pinned.includes(item.placeId)) && !described.has(item.placeId) && described.add(item.placeId))
        .slice(0, 6).map(item => ({ placeId: item.placeId, text: clip(item.text.trim()) }));
      repairs += found.descriptions.length - day.descriptions.length;
    }
    return day;
  });
  // A reply with no picks is only useful when every day was already filled with the traveller's places.
  const offered = request.days.some((day, index) => openSlots(request, index) > 0 && day.places.length > pinnedIds(day).length);
  if (missing * 2 > request.days.length || (offered && kept === 0)) return null;
  return { plan: { schemaVersion: 2, routeConceptId: request.routeConceptId, days }, repairs };
}

/** Room for the reply: about 220 tokens a day (picks, a note, descriptions) plus the JSON frame. */
function replyTokens(request) {
  return Math.min(8_000, 1_200 + 220 * request.days.length);
}

/** A rough prompt size in tokens; place IDs are long, so count about one token per 3 characters. */
const promptTokens = text => Math.ceil(text.length / 3) + 40;

function prompt(request) {
  // chooseUpTo must match the per-day limit enforced by validateModel and the client.
  const days = request.days.map((day, index) => ({ day: day.day, city: day.city, places: day.places,
    ...(pinnedIds(day).length ? { alreadyIncluded: pinnedIds(day) } : {}), chooseUpTo: openSlots(request, index) }));
  return `Select activities for a Sri Lanka trip. You must use only place IDs listed for each day. The fixed route and days must not change. Do not invent opening hours, transport times, prices, bookings or availability. Do not schedule times. Keep notes and descriptions concise. Interests: ${request.interests.join(", ")}. Pace: ${request.pace ?? "BALANCED"}.\n` +
    JSON.stringify({ routeConceptId: request.routeConceptId, days }) +
    `\nReturn JSON only: {"schemaVersion":2,"routeConceptId":"same ID","days":[{"day":1,"placeIds":["allowed ID"],"note":"short note","descriptions":[{"placeId":"allowed ID","text":"why it fits"}]}]}. Include every day exactly once. Never repeat a place on another day; leave open time when unique options run out. For each day select exactly chooseUpTo IDs when that many unused places are listed for it, so every sightseeing day is full; select fewer only when the list runs out, and never more than chooseUpTo. alreadyIncluded IDs are places the traveller chose for that day: never put them in placeIds, but do write a description for each of them.`;
}

/** Model-specific options: gpt-oss takes low/medium/high; Qwen takes "none" and needs hidden reasoning for JSON mode. */
function groqOptions(model) {
  return model.startsWith("qwen/") ? { model, reasoning_effort: "none", reasoning_format: "hidden" }
    : { model, reasoning_effort: "low" };
}

/** GEMINI_MODEL: unset for the default, "none" to disable, or a comma-separated list of models. */
function geminiModels() {
  const configured = process.env.GEMINI_MODEL?.trim();
  if (configured === "none") return [];
  const models = configured ? configured.split(",").map(model => model.trim()).filter(Boolean) : GEMINI_MODELS;
  return [...new Set(models)];
}

/** GROQ_FALLBACK_MODEL: unset for the defaults, "none" to disable, or a comma-separated list of models. */
function groqBackups() {
  const configured = process.env.GROQ_FALLBACK_MODEL?.trim();
  if (configured === "none") return [];
  const models = configured ? configured.split(",").map(model => model.trim()).filter(Boolean) : FALLBACK_MODELS;
  return [...new Set(models)].filter(model => model !== MODEL);
}

/**
 * Gemini first (free tier, handles 14 to 21 day trips and bursts), then Groq (free tier; its limits are per
 * model, so the backup Groq models absorb bursts), then NVIDIA Nemotron as a slow last resort, all at no cost.
 * OpenRouter is an optional paid fallback, used only when OPENROUTER_API_KEY is set.
 */
function providers() {
  const list = [];
  const gemini = process.env.GEMINI_API_KEY?.trim();
  if (gemini) for (const model of geminiModels()) list.push({ name: `gemini:${model}`, url: GEMINI_URL, key: gemini,
    extra: { model, reasoning_effort: "low" }, errorCode: "GEMINI_API_ERROR", timeoutCode: "GEMINI_TIMEOUT" });
  const groq = process.env.GROQ_API_KEY?.trim();
  if (groq) for (const model of [MODEL, ...groqBackups()]) list.push({ name: model === MODEL ? "groq" : `groq:${model}`,
    url: GROQ_URL, key: groq, extra: groqOptions(model), errorCode: "GROQ_API_ERROR", timeoutCode: "GROQ_TIMEOUT",
    requestTokenLimit: GROQ_REQUEST_TOKEN_LIMIT });
  const nvidia = process.env.NVIDIA_API_KEY?.trim();
  const nvidiaModel = process.env.NVIDIA_MODEL?.trim() || NVIDIA_DEFAULT_MODEL;
  // Thinking off: Nemotron is slow enough without it, and its reasoning text breaks JSON mode.
  if (nvidia && nvidiaModel !== "none") list.push({ name: `nvidia:${nvidiaModel}`, url: NVIDIA_URL, key: nvidia,
    extra: { model: nvidiaModel, chat_template_kwargs: { enable_thinking: false } },
    errorCode: "NVIDIA_API_ERROR", timeoutCode: "NVIDIA_TIMEOUT", slowBackup: true });
  const openrouter = process.env.OPENROUTER_API_KEY?.trim();
  if (openrouter) list.push({ name: "openrouter", url: OPENROUTER_URL, key: openrouter,
    extra: { model: process.env.OPENROUTER_MODEL?.trim() || MODEL, reasoning: { effort: "low" },
      provider: { sort: "throughput", require_parameters: true } },
    headers: { "X-Title": "WanderRoute" }, errorCode: "AI_PROVIDER_ERROR", timeoutCode: "AI_PROVIDER_TIMEOUT" });
  return list;
}

const unavailable = { error: "Itinerary suggestions are unavailable." };

async function attempt(provider, request, timeoutMs) {
  const text = prompt(request);
  let maxTokens = replyTokens(request);
  if (provider.requestTokenLimit) {
    // Use whatever room the free limit leaves, but skip when even a short reply would not fit.
    const room = provider.requestTokenLimit - promptTokens(text);
    if (room < 400 + 120 * request.days.length) return { status: 502, payload: { code: "REQUEST_TOO_LARGE", ...unavailable }, skipped: true };
    maxTokens = Math.min(maxTokens, room);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(provider.url, { method: "POST", signal: controller.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${provider.key}`, ...(provider.headers ?? {}) },
      body: JSON.stringify({ ...provider.extra, temperature: 0.2, max_tokens: maxTokens,
        response_format: { type: "json_object" }, messages: [
          { role: "system", content: "Return one valid JSON object using only supplied place IDs." },
          { role: "user", content: text },
        ] }) });
  } catch (error) {
    return error?.name === "AbortError"
      ? { status: 504, payload: { code: provider.timeoutCode, ...unavailable } }
      : { status: 502, payload: { code: provider.errorCode, ...unavailable } };
  } finally { clearTimeout(timeout); }
  if (!response.ok) return { status: 502, payload: { code: provider.errorCode, ...unavailable }, upstream: response.status };
  let payload;
  try { payload = await response.json(); }
  catch { return { status: 502, payload: { code: "MODEL_OUTPUT_INVALID", error: "The itinerary response was malformed." } }; }
  let model;
  try { model = JSON.parse(payload?.choices?.[0]?.message?.content ?? ""); }
  catch { return { status: 502, payload: { code: "MODEL_OUTPUT_INVALID", error: "The itinerary response was malformed." } }; }
  const repaired = repairModel(model, request);
  if (!repaired || !validateModel(repaired.plan, request)) return { status: 502,
    payload: { code: "MODEL_OUTPUT_INVALID", error: "The itinerary response used invalid days or places." } };
  if (repaired.repairs) console.info("[generate-v2] repaired model reply", { provider: provider.name, repairs: repaired.repairs });
  return { status: 200, payload: { plan: repaired.plan } };
}

export const handler = async event => {
  if (event.httpMethod !== "POST") return json(405, { code: "INVALID_INPUT", error: "POST required." });
  if (typeof event.body !== "string" || event.body.length > MAX_BODY_BYTES) {
    return json(400, { code: "INVALID_INPUT", error: "Request is missing or too large." });
  }
  let request;
  try { request = JSON.parse(event.body); }
  catch { return json(400, { code: "INVALID_INPUT", error: "Invalid JSON request." }); }
  if (!validateRequest(request)) return json(400, { code: "INVALID_INPUT", error: "Invalid route or candidate places." });
  const list = providers();
  if (!list.length) return json(500, { code: "SERVER_CONFIGURATION", error: "Itinerary service is not configured." });
  const started = Date.now();
  let result;
  let servedBy;
  for (const [index, provider] of list.entries()) {
    let timeoutMs;
    if (provider.slowBackup) {
      // The slow backup has its own, longer window; it is skipped when too little of it is left.
      timeoutMs = SLOW_BACKUP_DEADLINE_MS - (Date.now() - started);
      if (timeoutMs < SLOW_BACKUP_MIN_MS) { console.info("[generate-v2] skipped: no time left for the slow backup", { provider: provider.name }); continue; }
    } else {
      const remaining = DEADLINE_MS - (Date.now() - started);
      if (remaining < 3_000) continue;
      const isLast = index === list.length - 1;
      const cap = index === 0 ? FIRST_PROVIDER_TIMEOUT_MS : FALLBACK_PROVIDER_TIMEOUT_MS;
      timeoutMs = isLast ? Math.min(cap + 2_000, remaining) : Math.min(cap, remaining);
    }
    result = await attempt(provider, request, timeoutMs);
    if (result.status === 200) {
      servedBy = provider.extra.model;
      if (index > 0) console.info("[generate-v2] served by fallback", { provider: provider.name });
      break;
    }
    if (result.skipped) { console.info("[generate-v2] skipped: trip too large for this provider", { provider: provider.name }); continue; }
    console.warn("[generate-v2] provider failed", { provider: provider.name, code: result.payload.code,
      ...(result.upstream ? { upstream: result.upstream } : {}) });
  }
  const response = json(result?.status ?? 504, result?.payload ?? { code: "GROQ_TIMEOUT", ...unavailable });
  // Which model answered, for checking bursts in the browser's network panel. Not secret.
  if (result?.status === 200 && servedBy) response.headers["X-WanderRoute-Model"] = servedBy;
  return response;
};
