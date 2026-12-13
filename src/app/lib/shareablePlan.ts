// Self-contained, PII-free shareable trip link encoder/decoder (`?trip=<base64url>`).
// Allows couples and groups to share a live itinerary preview with zero backend DB reads
// or auth, while strictly validating decoded payloads against malformed or tampered URLs.

import type { DetailedPlanningResult } from "./planningV2Itinerary.ts";
import type { TripBriefV1 } from "./planningTypes.ts";

export type SharedPlanStop = {
  city: string;
  nights: number;
};

export type SharedPlanDay = {
  day: number;
  date?: string;
  city: string;
  visitCity?: string;
  activities: string[];
};

export type SharedPlanSnapshot = {
  v: 1;
  title: string;
  days: number;
  travellers: number;
  currency: string;
  budgetAmount?: number;
  estMin?: number;
  estMax?: number;
  stops: SharedPlanStop[];
  schedule: SharedPlanDay[];
};

const MAX_TOKEN_CHARS = 6_000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const cleanStr = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/[\u0000-\u001F\u007F]/g, "").trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
};

function bytesToBase64Url(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64url");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(token: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  if (typeof Buffer !== "undefined") {
    try {
      return new Uint8Array(Buffer.from(token, "base64url"));
    } catch {
      return null;
    }
  }
  try {
    const padded = token.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (token.length % 4)) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

/** Extract a compact, PII-free shareable snapshot from the active editable trip. */
export function buildSharedPlanSnapshot(
  detail: DetailedPlanningResult,
  brief: TripBriefV1,
): SharedPlanSnapshot {
  const { itinerary, ledger } = detail;
  const stops: SharedPlanStop[] = [];
  for (const day of itinerary.days) {
    if (!day.overnightCity) continue;
    const prev = stops[stops.length - 1];
    if (prev && prev.city === day.overnightCity) prev.nights += 1;
    else stops.push({ city: day.overnightCity.slice(0, 60), nights: 1 });
  }
  const estMin = ledger.summary.trip.minimum > 0 ? Math.floor(ledger.summary.trip.minimum) : undefined;
  const estMax = ledger.summary.trip.maximum > 0 ? Math.ceil(ledger.summary.trip.maximum) : undefined;

  return {
    v: 1,
    title: itinerary.routeName.slice(0, 120),
    days: Math.max(1, Math.min(30, itinerary.totalDays)),
    travellers: Math.max(1, Math.min(30, itinerary.totalPeople)),
    currency: (ledger.currency || brief.budget.currency || "USD").slice(0, 6),
    ...(Number.isFinite(brief.budget.amount) && brief.budget.amount > 0
      ? { budgetAmount: Math.round(brief.budget.amount) }
      : {}),
    ...(estMin !== undefined ? { estMin } : {}),
    ...(estMax !== undefined ? { estMax } : {}),
    stops: stops.slice(0, 15),
    schedule: itinerary.days.slice(0, 30).map((day) => ({
      day: day.day,
      ...(day.date && ISO_DATE_RE.test(day.date) ? { date: day.date } : {}),
      city: day.city.slice(0, 60),
      ...(day.visitCity ? { visitCity: day.visitCity.slice(0, 60) } : {}),
      activities: day.items
        .filter((item) => item.category === "activity" && !item.isFreeTime)
        .slice(0, 8)
        .map((item) => item.label.slice(0, 100)),
    })),
  };
}

/** Encode a validated snapshot into a compact URL-safe token. */
export function encodeSharedPlan(snapshot: SharedPlanSnapshot): string {
  const wire = {
    v: 1,
    t: snapshot.title.slice(0, 120),
    d: snapshot.days,
    p: snapshot.travellers,
    c: snapshot.currency.slice(0, 6),
    ...(snapshot.budgetAmount !== undefined ? { b: snapshot.budgetAmount } : {}),
    ...(snapshot.estMin !== undefined && snapshot.estMax !== undefined
      ? { e: [snapshot.estMin, snapshot.estMax] }
      : {}),
    s: snapshot.stops.slice(0, 15).map((stop) => [stop.city.slice(0, 60), stop.nights]),
    sc: snapshot.schedule.slice(0, 30).map((day) => [
      day.day,
      day.date ?? "",
      day.city.slice(0, 60),
      day.visitCity?.slice(0, 60) ?? "",
      day.activities.slice(0, 8).map((label) => label.slice(0, 80)),
    ]),
  };
  const json = JSON.stringify(wire);
  const bytes = new TextEncoder().encode(json);
  const token = bytesToBase64Url(bytes);
  if (token.length <= MAX_TOKEN_CHARS) return token;

  // Fallback for very long 21-day trips: trim activity strings so the URL stays portable.
  const trimmed = {
    ...wire,
    sc: wire.sc.map((entry) => [
      entry[0],
      entry[1],
      entry[2],
      entry[3],
      (entry[4] as string[]).slice(0, 4).map((label) => label.slice(0, 45)),
    ]),
  };
  return bytesToBase64Url(new TextEncoder().encode(JSON.stringify(trimmed))).slice(0, MAX_TOKEN_CHARS);
}

/** Decode and strictly validate a `?trip=` query parameter, returning `null` if invalid. */
export function decodeSharedPlan(token: string | null | undefined): SharedPlanSnapshot | null {
  if (typeof token !== "string" || token.length < 8 || token.length > MAX_TOKEN_CHARS) return null;
  const bytes = base64UrlToBytes(token);
  if (!bytes || bytes.length > 8_192) return null;

  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.v !== 1) return null;

  const title = cleanStr(obj.t, 120);
  const currency = cleanStr(obj.c, 6);
  const days = typeof obj.d === "number" && Number.isInteger(obj.d) && obj.d >= 1 && obj.d <= 30 ? obj.d : null;
  const travellers = typeof obj.p === "number" && Number.isInteger(obj.p) && obj.p >= 1 && obj.p <= 30 ? obj.p : null;
  if (!title || !currency || !days || !travellers) return null;

  if (!Array.isArray(obj.s) || obj.s.length > 15 || !Array.isArray(obj.sc) || obj.sc.length === 0 || obj.sc.length > 30) {
    return null;
  }

  const stops: SharedPlanStop[] = [];
  for (const entry of obj.s) {
    if (!Array.isArray(entry) || entry.length < 2) return null;
    const city = cleanStr(entry[0], 60);
    const nights = entry[1];
    if (!city || typeof nights !== "number" || !Number.isInteger(nights) || nights < 1 || nights > 30) return null;
    stops.push({ city, nights });
  }

  const schedule: SharedPlanDay[] = [];
  for (const entry of obj.sc) {
    if (!Array.isArray(entry) || entry.length < 5) return null;
    const day = entry[0];
    const dateRaw = entry[1];
    const city = cleanStr(entry[2], 60);
    const visitRaw = entry[3];
    const actsRaw = entry[4];
    if (typeof day !== "number" || !Number.isInteger(day) || day < 1 || day > 30 || !city || !Array.isArray(actsRaw)) {
      return null;
    }
    const date = typeof dateRaw === "string" && ISO_DATE_RE.test(dateRaw) ? dateRaw : undefined;
    const visitCity = cleanStr(visitRaw, 60) ?? undefined;
    const activities = actsRaw
      .slice(0, 8)
      .map((item) => cleanStr(item, 100))
      .filter((item): item is string => item !== null);
    schedule.push({
      day,
      ...(date ? { date } : {}),
      city,
      ...(visitCity ? { visitCity } : {}),
      activities,
    });
  }

  const budgetAmount =
    typeof obj.b === "number" && Number.isFinite(obj.b) && obj.b > 0 && obj.b <= 10_000_000
      ? Math.round(obj.b)
      : undefined;

  let estMin: number | undefined;
  let estMax: number | undefined;
  if (Array.isArray(obj.e) && obj.e.length === 2 &&
      typeof obj.e[0] === "number" && Number.isFinite(obj.e[0]) && obj.e[0] >= 0 &&
      typeof obj.e[1] === "number" && Number.isFinite(obj.e[1]) && obj.e[1] >= obj.e[0]) {
    estMin = Math.round(obj.e[0]);
    estMax = Math.round(obj.e[1]);
  }

  return {
    v: 1,
    title,
    days,
    travellers,
    currency,
    ...(budgetAmount !== undefined ? { budgetAmount } : {}),
    ...(estMin !== undefined ? { estMin } : {}),
    ...(estMax !== undefined ? { estMax } : {}),
    stops,
    schedule,
  };
}

export function buildShareUrl(
  detail: DetailedPlanningResult,
  brief: TripBriefV1,
  origin: string,
): string {
  const snapshot = buildSharedPlanSnapshot(detail, brief);
  const token = encodeSharedPlan(snapshot);
  return `${origin.replace(/\/$/, "")}/?trip=${token}`;
}

export function whatsappShareUrl(snapshot: SharedPlanSnapshot, shareUrl: string): string {
  const route = snapshot.stops.map((s) => `${s.city} (${s.nights}n)`).join(" → ");
  const text = `Check out this ${snapshot.days}-day Sri Lanka trip plan on WanderRoute: ${route || snapshot.title}\n${shareUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
