import type { CandidatePlace, TripBriefV1 } from "./planningTypes";
import type { CandidateRoute } from "./routeTypes";
import { eligibleActivityPlaces } from "./planningV2Places.ts";
import { routeDayCities, type DaySelection } from "./planningV2Scheduling.ts";
import { activitiesPerDay } from "./requestedPlaces.ts";
import { arrivalDayUsableMinutes, departureDayUsableMinutes } from "./routeConstraints.ts";

export type AiDaySelection = Pick<DaySelection, "placeIds" | "descriptions" | "note"> & { day: number };
export type AiActivityPlan = { schemaVersion: 2; routeConceptId: string; days: AiDaySelection[] };

/** Day indexes with no time to sightsee: a late arrival, or a flight that leaves under two hours of daylight. */
export function daysWithoutSightseeing(brief: TripBriefV1, dayCount: number): Set<number> {
  const days = new Set<number>();
  if (arrivalDayUsableMinutes(brief) === 0) days.add(0);
  const departure = departureDayUsableMinutes(brief);
  if (departure !== undefined && departure < 120) days.add(dayCount - 1);
  return days;
}

/** `fixed` holds the places the traveller chose for each day; the AI fills only the remaining slots. */
export function validateAiActivityPlan(value: unknown, route: CandidateRoute,
  brief: TripBriefV1, places: CandidatePlace[], fixed: string[][] = []): AiActivityPlan {
  const dayCities = routeDayCities(route, brief.durationDays);
  const plan = value as Partial<AiActivityPlan> | null;
  if (!plan || plan.schemaVersion !== 2 || plan.routeConceptId !== route.id ||
      !Array.isArray(plan.days) || plan.days.length !== dayCities.length) {
    throw new Error("The activity service returned an invalid route or day count.");
  }
  const used = new Set<string>(fixed.flat());
  for (const [index, day] of plan.days.entries()) {
    const allowed = new Set(eligibleActivityPlaces(places, dayCities[index]).map(place => place.databaseId));
    const pinned = fixed[index] ?? [];
    const paceLimit = Math.max(0, activitiesPerDay(brief.pace) - pinned.length);
    if (!day || day.day !== index + 1 || !Array.isArray(day.placeIds) || day.placeIds.length > paceLimit ||
        day.placeIds.some(id => typeof id !== "string" || !allowed.has(id)) ||
        new Set(day.placeIds).size !== day.placeIds.length || day.placeIds.some(id => used.has(id)) ||
        day.note !== undefined && (typeof day.note !== "string" || day.note.length > 240) ||
        day.descriptions !== undefined && (!Array.isArray(day.descriptions) || day.descriptions.length > 6 ||
          day.descriptions.some(item => !item || !(day.placeIds.includes(item.placeId) || pinned.includes(item.placeId)) ||
            typeof item.text !== "string" || item.text.length > 240))) {
      throw new Error(`The activity service returned an untrusted place for day ${index + 1}.`);
    }
    day.placeIds.forEach(id => used.add(id));
  }
  // Project the model response onto the validated fields. Extra keys must not
  // override trusted place selections or provide item identities to the scheduler.
  return { schemaVersion: 2, routeConceptId: route.id,
    days: plan.days.map(day => ({ day: day.day, placeIds: [...day.placeIds],
      ...(day.note !== undefined ? { note: day.note } : {}),
      ...(day.descriptions !== undefined ? { descriptions: day.descriptions.map(item =>
        ({ placeId: item.placeId, text: item.text })) } : {}),
    })) };
}

/** V2 asks the server only to select trusted IDs and write short descriptions. */
export async function requestAiActivityPlan(brief: TripBriefV1, route: CandidateRoute,
  places: CandidatePlace[], signal?: AbortSignal, fixed: string[][] = []): Promise<AiActivityPlan> {
  signal?.throwIfAborted();
  const cities = routeDayCities(route, brief.durationDays);
  const noTime = daysWithoutSightseeing(brief, cities.length);
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  // Fast models answer in seconds; the server's slow last-resort backup (NVIDIA) can take up to 55 s.
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetch("/api/generate-v2-itinerary", { method: "POST", signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ schemaVersion: 2, routeConceptId: route.id,
        interests: brief.interests, pace: brief.pace,
        days: cities.map((city, index) => {
          // No candidates on a day without sightseeing time, so nothing can be picked for it.
          if (noTime.has(index)) return { day: index + 1, city, places: [] };
          const pinned = fixed[index] ?? [];
          const eligible = eligibleActivityPlaces(places, city);
          // Chosen places lead the list so they are always among the places the AI can describe.
          const ordered = [...pinned.map(id => eligible.find(place => place.databaseId === id))
            .filter((place): place is CandidatePlace => !!place), ...eligible.filter(place => !pinned.includes(place.databaseId!))];
          return { day: index + 1, city, ...(pinned.length ? { fixed: pinned } : {}),
            places: ordered.slice(0, 15).map(place => ({ id: place.databaseId!, name: place.name, category: place.category })) };
        }) }) });
    let payload: any;
    try { payload = await response.json(); }
    catch { throw new Error("The activity service returned an unreadable response."); }
    if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error :
      "Activity suggestions are unavailable.");
    signal?.throwIfAborted();
    return validateAiActivityPlan(payload?.plan, route, brief, places, fixed);
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", abort);
  }
}
