// Authentic Sri Lanka travel advisories that generic global planners miss:
// 1. Official Sri Lanka Full-Moon Poya public holidays (2026–2027): island-wide
//    alcohol sales closure, peak temple pilgrimage crowds, and modest-dress reminders.
// 2. Hill-Country Scenic Rail (Kandy ↔ Nanu Oya / Nuwara Eliya ↔ Haputale ↔ Ella):
//    30-day advance seat booking + private driver luggage split-transfer pattern.

export type PoyaAdvisory = {
  date: string;
  name: string;
  summary: string;
};

export type RailAdvisory = {
  corridor: string;
  summary: string;
};

// Official Sri Lanka Full-Moon Poya public holidays (2026 & 2027).
const POYA_CALENDAR: Record<string, string> = {
  // 2026
  "2026-01-03": "Duruthu Full Moon Poya",
  "2026-02-01": "Navam Full Moon Poya",
  "2026-03-02": "Medin Full Moon Poya",
  "2026-04-01": "Bak Full Moon Poya",
  "2026-05-01": "Vesak Full Moon Poya",
  "2026-05-30": "Adhi Poson Full Moon Poya",
  "2026-06-29": "Poson Full Moon Poya",
  "2026-07-29": "Esala Full Moon Poya",
  "2026-08-27": "Nikini Full Moon Poya",
  "2026-09-26": "Binara Full Moon Poya",
  "2026-10-25": "Vap Full Moon Poya",
  "2026-11-24": "Il Full Moon Poya",
  "2026-12-23": "Unduvap Full Moon Poya",
  // 2027
  "2027-01-22": "Duruthu Full Moon Poya",
  "2027-02-20": "Navam Full Moon Poya",
  "2027-03-22": "Medin Full Moon Poya",
  "2027-04-20": "Bak Full Moon Poya",
  "2027-05-20": "Vesak Full Moon Poya",
  "2027-06-18": "Poson Full Moon Poya",
  "2027-07-18": "Esala Full Moon Poya",
  "2027-08-17": "Nikini Full Moon Poya",
  "2027-09-15": "Binara Full Moon Poya",
  "2027-10-15": "Vap Full Moon Poya",
  "2027-11-13": "Il Full Moon Poya",
  "2027-12-13": "Unduvap Full Moon Poya",
};

const HILL_RAIL_STOPS: Record<string, string> = {
  kandy: "Kandy",
  "nuwara eliya": "Nanu Oya (for Nuwara Eliya)",
  haputale: "Haputale",
  bandarawela: "Bandarawela",
  ella: "Ella",
  hatton: "Hatton",
};

export function poyaAdvisoryForDate(isoDate: string | undefined): PoyaAdvisory | null {
  if (!isoDate) return null;
  const key = isoDate.trim().slice(0, 10);
  const name = POYA_CALENDAR[key];
  if (!name) return null;
  return {
    date: key,
    name,
    summary:
      `${name} (Sri Lanka public holiday): island-wide alcohol sales are closed at hotels and restaurants, major Buddhist temples draw heavy pilgrim crowds, and modest shoulder-and-knee cover is required at shrines.`,
  };
}

/** Return official Full-Moon Poya holiday(s) falling in a given calendar month (1..12). */
export function poyaDatesForMonth(month: number, year = 2026): PoyaAdvisory[] {
  if (!Number.isInteger(month) || month < 1 || month > 12) return [];
  const prefix = `${year}-${String(month).padStart(2, "0")}-`;
  return Object.entries(POYA_CALENDAR)
    .filter(([date]) => date.startsWith(prefix))
    .map(([date]) => poyaAdvisoryForDate(date)!)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function hillCountryRailAdvisory(fromCity: string | undefined, toCity: string | undefined): RailAdvisory | null {
  if (!fromCity || !toCity) return null;
  const a = fromCity.trim().toLowerCase();
  const b = toCity.trim().toLowerCase();
  if (a === b) return null;
  const stationA = HILL_RAIL_STOPS[a];
  const stationB = HILL_RAIL_STOPS[b];
  if (!stationA || !stationB) return null;
  return {
    corridor: `${stationA} → ${stationB}`,
    summary:
      `Scenic Main Line rail option (${stationA} → ${stationB}): reserved seats open 30 days ahead on Sri Lanka Railways. With a private driver, travellers typically ride the train with a daypack while the driver carries luggage by road to meet at ${stationB}.`,
  };
}
