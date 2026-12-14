import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildSeededBrief,
  buildSignatureRoutes,
  CURATED_STAYS_SHOWCASE,
  monsoonGuideForMonth,
  snapshotDriveLabel,
  STUDIO_PREVIEW_STOPS,
  TRAVEL_MOODS,
} from "./homeStarter.ts";
import { suggestOptimalDayOrder } from "./dayRouteOptimizer.ts";
import { poyaDatesForMonth } from "./sriLankaAdvisories.ts";

test("monsoonGuideForMonth accurately distinguishes south-west dry season vs east-coast summer season", () => {
  const dec = monsoonGuideForMonth(12);
  assert.equal(dec.dryZone, "south-west");
  assert.ok(dec.recommendedCities.includes("Mirissa"));
  assert.ok(dec.estimateForTwo10d.min > 0 && dec.estimateForTwo10d.max > dec.estimateForTwo10d.min);
  assert.ok(dec.poyas.length >= 1, "December should surface Unduvap Poya");

  const jul = monsoonGuideForMonth(7);
  assert.equal(jul.dryZone, "east");
  assert.ok(jul.recommendedCities.includes("Trincomalee"));
  assert.ok(jul.poyas.length >= 1, "July should surface Esala Poya");

  const oct = monsoonGuideForMonth(10);
  assert.equal(oct.dryZone, "shoulder");
});

test("every calendar month has at least one official Poya holiday date in 2026/2027", () => {
  for (let month = 1; month <= 12; month += 1) {
    assert.ok(poyaDatesForMonth(month, 2026).length >= 1, `missing 2026 Poya for month ${month}`);
    assert.ok(poyaDatesForMonth(month, 2027).length >= 1, `missing 2027 Poya for month ${month}`);
  }
});

test("snapshotDriveLabel returns realistic formatted driving durations for Sri Lanka city pairs", () => {
  const cmbToSigiriya = snapshotDriveLabel("CMB_AIRPORT", "Sigiriya");
  assert.match(cmbToSigiriya, /^\d+h( \d+m)?$/);
  assert.equal(snapshotDriveLabel("Unknown", "Kandy"), "Road time to confirm");
});

test("buildSignatureRoutes computes sourced estimates and STUDIO_PREVIEW_STOPS optimizes cleanly", () => {
  const routes = buildSignatureRoutes();
  assert.equal(routes.length, 3);
  for (const route of routes) {
    assert.ok(route.estimateForTwo.min > 200);
    assert.ok(route.estimateForTwo.max > route.estimateForTwo.min);
  }
  assert.equal(TRAVEL_MOODS.length, 6);
  assert.equal(CURATED_STAYS_SHOWCASE.length, 4);

  const optimized = suggestOptimalDayOrder(STUDIO_PREVIEW_STOPS, "Kandy");
  assert.ok(optimized, "Studio preview stops should demonstrate a real route saving");
  assert.ok(optimized.savedMinutes >= 15);
});

test("buildSeededBrief produces valid bounded TripBriefV1 values", () => {
  const brief = buildSeededBrief({ month: 7, days: 99, travellers: 0, cities: ["Sigiriya", "Trincomalee"] });
  assert.equal(brief.durationDays, 21);
  assert.equal(brief.travellerCount, 1);
  assert.equal(brief.travelMonth, 7);
  assert.deepEqual(brief.requestedCities, ["Sigiriya", "Trincomalee"]);
  assert.ok(brief.budget.amount >= 500);
});
