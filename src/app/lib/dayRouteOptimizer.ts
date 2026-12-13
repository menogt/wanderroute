// Exact intra-day route optimizer for up to MAX_PER_DAY (6) stops.
// Evaluates every valid permutation locally (6! = 720 checks, <1 ms, $0 API cost)
// using WanderRoute's Sri Lanka hill/lowland road-winding model (`estimateLeg`),
// while keeping any stop with a traveller-pinned `preferredStart` at its slot.

import { estimateLeg, type Point } from "./dayTravel.ts";
import type { PlanningItemV2 } from "./planningTypes.ts";

export type DayOrderSuggestion = {
  orderedIds: string[];
  currentMinutes: number;
  optimalMinutes: number;
  savedMinutes: number;
  savedKm: number;
};

const MIN_SAVED_MINUTES = 5;
const MIN_SAVED_KM = 0.8;

function toPoint(item: PlanningItemV2): Point | null {
  if (!item.coordinates) return null;
  const { latitude, longitude } = item.coordinates;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return { latitude, longitude };
}

function routeMetrics(items: PlanningItemV2[], city: string): { minutes: number; km: number } {
  const points = items.map(toPoint).filter((point): point is Point => point !== null);
  let minutes = 0;
  let km = 0;
  for (let index = 1; index < points.length; index += 1) {
    const leg = estimateLeg(points[index - 1], points[index], city);
    minutes += leg.minutes;
    km += leg.km;
  }
  return { minutes, km: Math.round(km * 10) / 10 };
}

function permute<T>(items: T[], visit: (order: T[]) => void): void {
  const work = [...items];
  const n = work.length;
  const c = new Array<number>(n).fill(0);
  visit(work);
  let i = 0;
  while (i < n) {
    if (c[i] < i) {
      const swapIdx = i % 2 === 0 ? 0 : c[i];
      [work[swapIdx], work[i]] = [work[i], work[swapIdx]];
      visit(work);
      c[i] += 1;
      i = 0;
    } else {
      c[i] = 0;
      i += 1;
    }
  }
}

/**
 * Suggest a shorter driving/walking sequence for a day's activities, or return `null`
 * when the current order is already optimal (within 5 min / 0.8 km) or has <3 mapped stops.
 * Items with `preferredStart` or without coordinates stay anchored at their current index.
 */
export function suggestOptimalDayOrder(
  activities: PlanningItemV2[],
  city: string,
): DayOrderSuggestion | null {
  if (activities.length < 3 || activities.length > 7) return null;

  const movableIndices: number[] = [];
  const movableItems: PlanningItemV2[] = [];
  activities.forEach((item, index) => {
    const anchored = Boolean(item.preferredStart) || Boolean(item.isFreeTime) || !toPoint(item);
    if (!anchored) {
      movableIndices.push(index);
      movableItems.push(item);
    }
  });

  if (movableItems.length < 3) return null;

  const baseline = routeMetrics(activities, city);
  let bestMinutes = baseline.minutes;
  let bestKm = baseline.km;
  let bestOrder: PlanningItemV2[] | null = null;

  const candidate = [...activities];
  permute(movableItems, (perm) => {
    for (let k = 0; k < movableIndices.length; k += 1) {
      candidate[movableIndices[k]] = perm[k];
    }
    const metrics = routeMetrics(candidate, city);
    if (metrics.minutes < bestMinutes || (metrics.minutes === bestMinutes && metrics.km < bestKm - 0.2)) {
      bestMinutes = metrics.minutes;
      bestKm = metrics.km;
      bestOrder = [...candidate];
    }
  });

  if (!bestOrder) return null;
  const savedMinutes = baseline.minutes - bestMinutes;
  const savedKm = Math.round((baseline.km - bestKm) * 10) / 10;
  if (savedMinutes < MIN_SAVED_MINUTES || savedKm < MIN_SAVED_KM) return null;

  return {
    orderedIds: (bestOrder as PlanningItemV2[]).map((item) => item.id),
    currentMinutes: baseline.minutes,
    optimalMinutes: bestMinutes,
    savedMinutes,
    savedKm,
  };
}
