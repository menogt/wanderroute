// Netlify / Vercel Function — restricted server-side proxy for Foursquare Places API.
//
// Security hardening:
// - GET requests only (405 otherwise)
// - Server-only FOURSQUARE_API_KEY preferred over legacy VITE_FOURSQUARE_API_KEY
// - Strict query parameter allowlist (no verbatim rawQuery forwarding)
// - Coordinates (`ll`) restricted to Sri Lanka's geographic bounding box
// - Generic upstream error responses (no internal stack or error string leaks)

const SRI_LANKA_BOUNDS = {
  minLat: 5.70,
  maxLat: 10.05,
  minLng: 79.40,
  maxLng: 82.10,
};

const ALLOWED_PARAMS = new Set(["ll", "radius", "categories", "limit", "sort", "query"]);
const ALLOWED_SORTS = new Set(["POPULARITY", "RELEVANCE", "DISTANCE", "RATING"]);
const CATEGORY_LIST_RE = /^\d{4,6}(?:,\d{4,6}){0,4}$/;
const UPSTREAM_TIMEOUT_MS = 8_000;

function json(statusCode, payload, extraHeaders = {}) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json", ...extraHeaders },
    body: JSON.stringify(payload),
  };
}

/** Validate and sanitize Foursquare query parameters, locking searches to Sri Lanka. */
export function validateFoursquareQuery(rawParams) {
  const input = rawParams instanceof URLSearchParams
    ? rawParams
    : new URLSearchParams(typeof rawParams === "string" ? rawParams : "");

  for (const key of input.keys()) {
    if (!ALLOWED_PARAMS.has(key)) {
      return { ok: false, error: `Unsupported parameter: ${key}` };
    }
  }

  const ll = (input.get("ll") || "").trim();
  const parts = ll.split(",");
  if (parts.length !== 2) {
    return { ok: false, error: "Valid Sri Lanka coordinates (ll=lat,lng) are required." };
  }
  const lat = Number(parts[0]);
  const lng = Number(parts[1]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) ||
      lat < SRI_LANKA_BOUNDS.minLat || lat > SRI_LANKA_BOUNDS.maxLat ||
      lng < SRI_LANKA_BOUNDS.minLng || lng > SRI_LANKA_BOUNDS.maxLng) {
    return { ok: false, error: "Coordinates must be within Sri Lanka." };
  }

  const sanitized = new URLSearchParams();
  sanitized.set("ll", `${lat.toFixed(5)},${lng.toFixed(5)}`);

  const rawRadius = input.get("radius");
  if (rawRadius !== null && rawRadius !== "") {
    const radius = Number(rawRadius);
    if (!Number.isInteger(radius) || radius < 100 || radius > 25_000) {
      return { ok: false, error: "radius must be an integer between 100 and 25000." };
    }
    sanitized.set("radius", String(radius));
  }

  const rawLimit = input.get("limit");
  if (rawLimit !== null && rawLimit !== "") {
    const limit = Number(rawLimit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
      return { ok: false, error: "limit must be an integer between 1 and 20." };
    }
    sanitized.set("limit", String(limit));
  } else {
    sanitized.set("limit", "15");
  }

  const rawCategories = input.get("categories");
  if (rawCategories !== null && rawCategories !== "") {
    if (!CATEGORY_LIST_RE.test(rawCategories)) {
      return { ok: false, error: "categories must be comma-separated numeric IDs." };
    }
    sanitized.set("categories", rawCategories);
  }

  const rawSort = input.get("sort");
  if (rawSort !== null && rawSort !== "") {
    const upper = rawSort.trim().toUpperCase();
    if (!ALLOWED_SORTS.has(upper)) {
      return { ok: false, error: "Invalid sort option." };
    }
    sanitized.set("sort", upper);
  }

  const rawQuery = input.get("query");
  if (rawQuery !== null && rawQuery !== "") {
    const cleanQuery = rawQuery.replace(/[\u0000-\u001F\u007F]/g, "").trim();
    if (!cleanQuery || cleanQuery.length > 80) {
      return { ok: false, error: "query must be 1 to 80 characters." };
    }
    sanitized.set("query", cleanQuery);
  }

  return { ok: true, searchParams: sanitized };
}

export const handler = async (event = {}) => {
  if (event.httpMethod && event.httpMethod !== "GET") {
    return json(405, { code: "METHOD_NOT_ALLOWED", error: "GET required." });
  }

  const key = (process.env.FOURSQUARE_API_KEY || process.env.VITE_FOURSQUARE_API_KEY || "").trim();
  if (!key) {
    return json(503, { code: "SERVER_CONFIGURATION", error: "Place lookup service is not configured." });
  }

  const rawSource = typeof event.rawQuery === "string" && event.rawQuery.length > 0
    ? event.rawQuery
    : new URLSearchParams(event.queryStringParameters ?? {});
  const checked = validateFoursquareQuery(rawSource);
  if (!checked.ok) {
    return json(400, { code: "INVALID_INPUT", error: checked.error });
  }

  const url = `https://places-api.foursquare.com/places/search?${checked.searchParams.toString()}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        "X-Places-Api-Version": "2025-06-17",
      },
    });

    if (!resp.ok) {
      console.warn("[foursquare] upstream non-OK", { status: resp.status });
      return json(resp.status === 429 ? 429 : 502, {
        code: "UPSTREAM_ERROR",
        error: "Place lookup is temporarily unavailable.",
      });
    }

    const body = await resp.text();
    return {
      statusCode: 200,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "public, max-age=86400",
      },
      body,
    };
  } catch (error) {
    console.warn("[foursquare] upstream fetch failed", { name: error?.name });
    return json(error?.name === "AbortError" ? 504 : 502, {
      code: "UPSTREAM_ERROR",
      error: "Place lookup is temporarily unavailable.",
    });
  } finally {
    clearTimeout(timeout);
  }
};
