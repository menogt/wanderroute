import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestOptimalDayOrder } from "./dayRouteOptimizer.ts";
import { hillCountryRailAdvisory, poyaAdvisoryForDate } from "./sriLankaAdvisories.ts";
import type { PlanningItemV2 } from "./planningTypes.ts";

function stop(id: string, latitude: number, longitude: number, preferredStart?: string): PlanningItemV2 {
  return {
    id,
    city: "Kandy",
    time: "Flexible",
    label: id,
    detail: "",
    icon: "landmark",
    category: "activity",
    placeId: `place-${id}`,
    coordinates: { latitude, longitude },
    ...(preferredStart ? { preferredStart } : {}),
  };
}

test("intra-day route optimizer eliminates zig-zag backtracking across Kandy stops", () => {
  const toothTemple = stop("tooth", 7.2936, 80.6413);
  const peradeniya = stop("peradeniya", 7.2683, 80.5966);
  const udawattakele = stop("udawattakele", 7.2989, 80.6424);
  const bahirawakanda = stop("bahirawakanda", 7.2911, 80.6290);

  // Zig-zag order: east -> far west (Peradeniya) -> back east -> centre.
  const zigzag = [toothTemple, peradeniya, udawattakele, bahirawakanda];
  const suggestion = suggestOptimalDayOrder(zigzag, "Kandy");
  assert.ok(suggestion, "expected a shorter route suggestion");
  assert.ok(suggestion.savedMinutes >= 15, `expected >=15 min saved, got ${suggestion.savedMinutes}`);
  assert.ok(suggestion.savedKm >= 4, `expected >=4 km saved, got ${suggestion.savedKm}`);

  // Once reordered, running the optimizer again returns null (already optimal).
  const byId = new Map(zigzag.map((item) => [item.id, item]));
  const ordered = suggestion.orderedIds.map((id) => byId.get(id)!);
  assert.equal(suggestOptimalDayOrder(ordered, "Kandy"), null);
});

test("intra-day route optimizer keeps time-pinned stops anchored at their slot", () => {
  const toothTemple = stop("tooth", 7.2936, 80.6413);
  const peradeniya = stop("peradeniya", 7.2683, 80.5966, "11:00");
  const udawattakele = stop("udawattakele", 7.2989, 80.6424);
  const gatambe = stop("gatambe", 7.2735, 80.6042);

  const items = [udawattakele, peradeniya, toothTemple, gatambe];
  const suggestion = suggestOptimalDayOrder(items, "Kandy");
  if (suggestion) {
    assert.equal(suggestion.orderedIds[1], "peradeniya", "time-pinned stop must stay at index 1");
  }
});

test("Sri Lanka Poya calendar flags official 2026–2027 Full-Moon Poya days and ignores ordinary dates", () => {
  const vesak = poyaAdvisoryForDate("2026-05-01");
  assert.ok(vesak);
  assert.ok(vesak.name.includes("Vesak"));
  assert.ok(vesak.summary.includes("alcohol sales"));

  const esala2027 = poyaAdvisoryForDate("2027-07-18");
  assert.ok(esala2027);
  assert.ok(esala2027.name.includes("Esala"));

  assert.equal(poyaAdvisoryForDate("2026-05-02"), null);
  assert.equal(poyaAdvisoryForDate(undefined), null);
});

test("Hill-country rail advisory triggers on Main Line legs and ignores coastal road transfers", () => {
  const kandyToElla = hillCountryRailAdvisory("Kandy", "Ella");
  assert.ok(kandyToElla);
  assert.equal(kandyToElla.corridor, "Kandy → Ella");
  assert.ok(kandyToElla.summary.includes("30 days ahead"));

  const nuwaraToElla = hillCountryRailAdvisory("Nuwara Eliya", "Ella");
  assert.ok(nuwaraToElla);
  assert.ok(nuwaraToElla.corridor.includes("Nanu Oya"));

  assert.equal(hillCountryRailAdvisory("Colombo", "Galle"), null);
  assert.equal(hillCountryRailAdvisory("Kandy", "Kandy"), null);
});
