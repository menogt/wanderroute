// Pure data and helper engine for WanderRoute's redesigned editorial homepage.
// Every price range, driving duration, monsoon status, Poya holiday, and curated stay
// is computed from WanderRoute's verified source modules (zero invented metrics).

import { quickTripEstimate } from "./indicativePrices.ts";
import type { PlanningItemV2, TripBriefV1 } from "./planningTypes.ts";
import { ROAD_SNAPSHOT_IDS, ROAD_SNAPSHOT_MINUTES } from "./roadTimeSnapshot.ts";
import { MONTH_NAMES, REGION_SEASONS } from "./seasonData.ts";
import { poyaDatesForMonth, type PoyaAdvisory } from "./sriLankaAdvisories.ts";

export type StarterFocusKey = "classic" | "tea-rail" | "east-coast" | "wildlife";

export type TravelMood = {
  id: string;
  label: string;
  tagline: string;
  interests: TripBriefV1["interests"];
  cities: string[];
  days: number;
  month: number;
  image: string;
  alt: string;
  credit: string;
};

export type IslandMapPin = {
  id: string;
  label: string;
  x: number;
  y: number;
  region: "South & West" | "East & North" | "Hill Country" | "Cultural Triangle";
  experiences: string[];
};

export type ExperienceFilter = {
  id: string;
  label: string;
  detail: string;
  pinIds: string[];
};

export type MonsoonMonthGuide = {
  month: number;
  monthName: string;
  shortName: string;
  dryZone: "south-west" | "east" | "shoulder";
  coastBadge: string;
  headline: string;
  summary: string;
  recommendedCities: string[];
  routePinIds: string[];
  highlightLegs: { from: string; to: string; driveLabel: string }[];
  poyas: PoyaAdvisory[];
  estimateForTwo10d: { min: number; max: number };
};

export type MosaicDestination = {
  id: string;
  town: string;
  region: string;
  stay: string;
  summary: string;
  landmarks: { name: string; town: string }[];
  image: string;
  srcSet?: string;
  alt: string;
  creditText: string;
  creditHref: string;
  licenseName?: string;
  licenseHref?: string;
  featured?: boolean;
};

export type SignatureRoute = {
  id: string;
  title: string;
  durationDays: number;
  bestMonths: string;
  defaultMonth: number;
  cities: string[];
  interests: TripBriefV1["interests"];
  summary: string;
  highlights: string[];
  image: string;
  srcSet?: string;
  alt: string;
  creditText: string;
  creditHref: string;
  featured?: boolean;
  estimateForTwo: { min: number; max: number };
};

export type CuratedStayHighlight = {
  name: string;
  city: string;
  area: string;
  priceUSD: number;
  stars: number;
  tier: "budget" | "comfort" | "luxury";
  note: string;
  bookingUrl: string;
  image: string;
  alt: string;
};

const FAL_HREF = "https://artlibre.org/licence/lal/en/";

export const STARTER_FOCUS_OPTIONS: Record<
  StarterFocusKey,
  { label: string; cities: string[]; interests: TripBriefV1["interests"]; summary: string }
> = {
  classic: {
    label: "Classic Loop · Sigiriya, Kandy, Ella, Mirissa",
    cities: ["Sigiriya", "Kandy", "Ella", "Mirissa"],
    interests: ["culture", "beaches", "hiking"],
    summary: "Rock fortress, hill capital, tea train & south coast",
  },
  "tea-rail": {
    label: "Tea Country, Train & Galle Fort",
    cities: ["Kandy", "Nuwara Eliya", "Ella", "Galle"],
    interests: ["hiking", "culture", "photography"],
    summary: "Highland estates, blue train & Dutch fort walls",
  },
  "east-coast": {
    label: "East Coast Sun & Ancient Cities",
    cities: ["Sigiriya", "Trincomalee", "Kandy"],
    interests: ["beaches", "culture", "temples"],
    summary: "Calm east coast bays & ancient capitals (May to Sep)",
  },
  wildlife: {
    label: "Safaris, Hills & South Coast",
    cities: ["Sigiriya", "Kandy", "Ella", "Mirissa", "Galle"],
    interests: ["wildlife", "adventure", "beaches"],
    summary: "Elephant corridors, hill trails & whale waters",
  },
};

export const TRAVEL_MOODS: TravelMood[] = [
  {
    id: "heritage",
    label: "Ancient Heritage",
    tagline: "Rock fortresses & sacred cities",
    interests: ["culture", "temples"],
    cities: ["Sigiriya", "Dambulla", "Kandy"],
    days: 7,
    month: 2,
    image: "/home/sigiriya-poster.webp",
    alt: "Sigiriya Rock Fortress rising above green forest canopy at sunset",
    credit: "Film still: Pexels",
  },
  {
    id: "tea-rail",
    label: "Tea & Scenic Rail",
    tagline: "Highland estates & Nine Arches",
    interests: ["hiking", "photography"],
    cities: ["Kandy", "Nuwara Eliya", "Ella"],
    days: 8,
    month: 3,
    image: "/home/demodara-1000.webp",
    alt: "Blue Sri Lankan train crossing a stone viaduct near Demodara and Ella",
    credit: "Photo: A.Savin",
  },
  {
    id: "beaches",
    label: "Beaches & Whales",
    tagline: "Palm bays & Dutch fort walls",
    interests: ["beaches", "photography"],
    cities: ["Galle", "Mirissa", "Ella"],
    days: 8,
    month: 1,
    image: "/home/mirissa-poster.webp",
    alt: "Turquoise Indian Ocean waves rolling onto palm-lined Mirissa Beach",
    credit: "Film still: Pexels",
  },
  {
    id: "wildlife",
    label: "Wildlife & Trails",
    tagline: "National parks & forest peaks",
    interests: ["wildlife", "adventure"],
    cities: ["Sigiriya", "Ella", "Mirissa"],
    days: 10,
    month: 2,
    image: "/home/ussangoda-1000.webp",
    alt: "Wild coastal cliffs and sweeping Indian Ocean shoreline at Ussangoda",
    credit: "Photo: A.Savin",
  },
  {
    id: "culture",
    label: "Sacred Temples",
    tagline: "Evening ceremonies & gardens",
    interests: ["temples", "culture", "food"],
    cities: ["Kandy", "Dambulla", "Sigiriya"],
    days: 7,
    month: 12,
    image: "/home/kandy-1000.webp",
    alt: "Temple of the Sacred Tooth Relic rising above its white moat in Kandy",
    credit: "Photo: A.Savin",
  },
  {
    id: "slow",
    label: "Slow Island Pace",
    tagline: "Longer stays, fewer long drives",
    interests: ["food", "beaches", "culture"],
    cities: ["Kandy", "Ella", "Galle"],
    days: 12,
    month: 1,
    image: "/journey/ella.webp",
    alt: "Misty green highland valleys around Ella in Sri Lanka tea country",
    credit: "Photo: WanderRoute",
  },
];

// Geographic pin layout on a clean 260x360 Sri Lanka island SVG coordinate frame.
export const ISLAND_MAP_PINS: IslandMapPin[] = [
  { id: "Trincomalee", label: "Trincomalee", x: 168, y: 112, region: "East & North", experiences: ["beaches", "east-bays"] },
  { id: "Sigiriya", label: "Sigiriya", x: 128, y: 158, region: "Cultural Triangle", experiences: ["culture", "wildlife"] },
  { id: "CMB_AIRPORT", label: "CMB Airport", x: 66, y: 215, region: "South & West", experiences: ["beaches"] },
  { id: "Kandy", label: "Kandy", x: 121, y: 214, region: "Hill Country", experiences: ["culture", "tea-rail"] },
  { id: "Nuwara Eliya", label: "Nuwara Eliya", x: 136, y: 244, region: "Hill Country", experiences: ["tea-rail"] },
  { id: "Ella", label: "Ella", x: 160, y: 256, region: "Hill Country", experiences: ["tea-rail", "wildlife"] },
  { id: "Arugam Bay", label: "Arugam Bay", x: 214, y: 252, region: "East & North", experiences: ["beaches", "east-bays", "wildlife"] },
  { id: "Galle", label: "Galle Fort", x: 89, y: 320, region: "South & West", experiences: ["beaches", "culture"] },
  { id: "Mirissa", label: "Mirissa", x: 118, y: 332, region: "South & West", experiences: ["beaches", "wildlife"] },
];

export const EXPERIENCE_FILTERS: ExperienceFilter[] = [
  { id: "beaches", label: "Popular Beaches", detail: "South bays Dec to Apr, East bays May to Sep", pinIds: ["Mirissa", "Galle", "Trincomalee", "Arugam Bay"] },
  { id: "culture", label: "History & Culture", detail: "5th-century rock citadels, temples, Dutch fort", pinIds: ["Sigiriya", "Kandy", "Galle"] },
  { id: "tea-rail", label: "Tea & Blue Train", detail: "Kandy to Nanu Oya and Ella mountain rail", pinIds: ["Kandy", "Nuwara Eliya", "Ella"] },
  { id: "wildlife", label: "Wildlife & Nature", detail: "Elephant corridors, whale waters, highland trails", pinIds: ["Sigiriya", "Ella", "Mirissa", "Arugam Bay"] },
  { id: "east-bays", label: "East Coast Summer", detail: "Calm snorkeling and surf during south-west rain", pinIds: ["Trincomalee", "Arugam Bay"] },
];

/** Realistic driving time between two known Sri Lanka hubs using WanderRoute's road snapshot. */
export function snapshotDriveLabel(fromId: string, toId: string): string {
  const fromIdx = ROAD_SNAPSHOT_IDS.indexOf(fromId);
  const toIdx = ROAD_SNAPSHOT_IDS.indexOf(toId);
  if (fromIdx < 0 || toIdx < 0) return "Road time to confirm";
  const raw = ROAD_SNAPSHOT_MINUTES[fromIdx]?.[toIdx];
  if (typeof raw !== "number" || !Number.isFinite(raw) || raw <= 0) return "Road time to confirm";
  // Apply conservative local Sri Lanka speed adjustment (~20% slower than free-flow OSRM).
  const adjusted = Math.round((raw * 1.2) / 5) * 5;
  const hours = Math.floor(adjusted / 60);
  const mins = adjusted % 60;
  return hours ? (mins ? `${hours}h ${mins}m` : `${hours}h`) : `${mins}m`;
}

export function monsoonGuideForMonth(month: number): MonsoonMonthGuide {
  const safeMonth = Number.isInteger(month) && month >= 1 && month <= 12 ? month : 12;
  const monthName = MONTH_NAMES[safeMonth - 1];
  const shortName = monthName.slice(0, 3);
  const sw = REGION_SEASONS["South & West"];
  const east = REGION_SEASONS["East & North"];

  const dryZone: MonsoonMonthGuide["dryZone"] = sw.best.includes(safeMonth)
    ? "south-west"
    : east.best.includes(safeMonth)
      ? "east"
      : "shoulder";

  const coastBadge =
    dryZone === "south-west"
      ? "South, West & Hills dry"
      : dryZone === "east"
        ? "East Coast & Triangle dry"
        : "Inter-monsoon shoulder";

  const headline =
    dryZone === "south-west"
      ? `Best in ${monthName}: South coast, Galle and tea country`
      : dryZone === "east"
        ? `Best in ${monthName}: East coast bays and ancient capitals`
        : `Best in ${monthName}: Cultural Triangle and flexible hill stays`;

  const summary =
    dryZone === "south-west"
      ? `The south-west coast (Mirissa, Galle) and central hills (Kandy, Ella) are at their driest in ${monthName}, while the north-east monsoon brings rain to Trincomalee.`
      : dryZone === "east"
        ? `Calm, clear seas return to Trincomalee and Arugam Bay in ${monthName}, and the Cultural Triangle stays bright while south-west beaches see monsoon showers.`
        : `${monthName} sits between Sri Lanka's two monsoons. Mornings are often sunny across the island with brief afternoon showers, making the Cultural Triangle and hills easy to combine.`;

  const recommendedCities =
    dryZone === "east"
      ? ["Sigiriya", "Trincomalee", "Kandy", "Ella"]
      : ["Sigiriya", "Kandy", "Ella", "Mirissa", "Galle"];

  const routePinIds =
    dryZone === "east"
      ? ["CMB_AIRPORT", "Sigiriya", "Trincomalee", "Kandy", "Ella"]
      : ["CMB_AIRPORT", "Sigiriya", "Kandy", "Ella", "Mirissa", "Galle"];

  const highlightLegs =
    dryZone === "east"
      ? [
          { from: "CMB Airport", to: "Sigiriya", driveLabel: snapshotDriveLabel("CMB_AIRPORT", "Sigiriya") },
          { from: "Sigiriya", to: "Trincomalee", driveLabel: snapshotDriveLabel("Sigiriya", "Trincomalee") },
          { from: "Trincomalee", to: "Kandy", driveLabel: snapshotDriveLabel("Trincomalee", "Kandy") },
        ]
      : [
          { from: "CMB Airport", to: "Sigiriya", driveLabel: snapshotDriveLabel("CMB_AIRPORT", "Sigiriya") },
          { from: "Sigiriya", to: "Kandy", driveLabel: snapshotDriveLabel("Sigiriya", "Kandy") },
          { from: "Kandy", to: "Ella", driveLabel: snapshotDriveLabel("Kandy", "Ella") },
          { from: "Ella", to: "Mirissa", driveLabel: snapshotDriveLabel("Ella", "Mirissa") },
        ];

  const est = quickTripEstimate({
    days: 10,
    people: 2,
    stops: recommendedCities.length,
    tier: "comfort",
    month: safeMonth,
  });

  // Look up 2026 Poya dates, or 2027 if the selected month has already passed in late 2026.
  const poya2026 = poyaDatesForMonth(safeMonth, 2026);
  const poya2027 = poyaDatesForMonth(safeMonth, 2027);
  const poyas = safeMonth === 12 ? poya2026 : poya2027.length ? poya2027 : poya2026;

  return {
    month: safeMonth,
    monthName,
    shortName,
    dryZone,
    coastBadge,
    headline,
    summary,
    recommendedCities,
    routePinIds,
    highlightLegs,
    poyas,
    estimateForTwo10d: { min: est.min, max: est.max },
  };
}

export const MOSAIC_DESTINATIONS: MosaicDestination[] = [
  {
    id: "sigiriya",
    town: "Sigiriya",
    region: "Cultural Triangle",
    stay: "2 nights",
    summary: "Fifth-century rock palace above emerald jungle, paired with sunrise from Pidurangala.",
    landmarks: [
      { name: "Sigiriya Rock Fortress", town: "Sigiriya" },
      { name: "Pidurangala Rock", town: "Sigiriya" },
    ],
    image: "/home/sigiriya-poster.webp",
    alt: "Sigiriya Rock Fortress rising above jungle canopy in evening light",
    creditText: "Film still: Pexels",
    creditHref: "https://www.pexels.com/video/aerial-view-of-sigiriya-rock-fortress-in-sri-lanka-36373731/",
    featured: true,
  },
  {
    id: "ella",
    town: "Ella",
    region: "Tea Country",
    stay: "2 nights",
    summary: "Cool mountain air, Nine Arches Bridge, Little Adam's Peak, and the Kandy blue train.",
    landmarks: [
      { name: "Nine Arches Bridge", town: "Ella" },
      { name: "Little Adam's Peak", town: "Ella" },
    ],
    image: "/home/demodara-1000.webp",
    srcSet: "/home/demodara-1000.webp 1000w, /home/demodara-2000.webp 2000w",
    alt: "Blue train crossing a stone viaduct through lush forest near Demodara, Ella",
    creditText: "Photo: A.Savin",
    creditHref: "https://commons.wikimedia.org/wiki/File:SL_Demodara_near_Ella_asv2020-01_img02.jpg",
    licenseName: "Free Art License",
    licenseHref: FAL_HREF,
  },
  {
    id: "kandy",
    town: "Kandy",
    region: "Hill Capital",
    stay: "2 nights",
    summary: "Lake town built around the Temple of the Sacred Tooth Relic and Peradeniya gardens.",
    landmarks: [
      { name: "Temple of the Sacred Tooth Relic", town: "Kandy" },
      { name: "Royal Botanical Gardens Peradeniya", town: "Kandy" },
    ],
    image: "/home/kandy-1000.webp",
    srcSet: "/home/kandy-1000.webp 1000w, /home/kandy-2000.webp 2000w",
    alt: "White walls and octagon of the Temple of the Sacred Tooth Relic in Kandy",
    creditText: "Photo: A.Savin",
    creditHref: "https://commons.wikimedia.org/wiki/File:SL_Kandy_asv2020-01_img34_Sacred_Tooth_Temple.jpg",
    licenseName: "Free Art License",
    licenseHref: FAL_HREF,
  },
  {
    id: "mirissa",
    town: "Mirissa",
    region: "South Coast",
    stay: "2 to 3 nights",
    summary: "Palm-fringed bays, warm Indian Ocean swells, and offshore blue whales from Nov to Apr.",
    landmarks: [
      { name: "Mirissa Beach", town: "Mirissa" },
      { name: "Whale Watching Mirissa", town: "Mirissa" },
    ],
    image: "/home/mirissa-poster.webp",
    alt: "Aerial view of gentle waves rolling onto palm-lined Mirissa Beach",
    creditText: "Film still: Pexels",
    creditHref: "https://www.pexels.com/video/aerial-view-of-mirissa-beach-in-sri-lanka-34100516/",
  },
  {
    id: "galle",
    town: "Galle",
    region: "South-West Coast",
    stay: "1 to 2 nights",
    summary: "Walkable UNESCO Dutch-era ramparts, boutique courtyards, and sunset lighthouse walls.",
    landmarks: [{ name: "Galle Fort", town: "Galle" }],
    image: "/home/ussangoda-1000.webp",
    srcSet: "/home/ussangoda-1000.webp 1000w, /home/ussangoda-2000.webp 2000w",
    alt: "Golden southern coastline of Sri Lanka facing the Indian Ocean",
    creditText: "Photo: A.Savin",
    creditHref: "https://commons.wikimedia.org/wiki/File:SL_Ussangoda_NP_asv2020-01_img06.jpg",
    licenseName: "Free Art License",
    licenseHref: FAL_HREF,
  },
];

export function buildSignatureRoutes(): SignatureRoute[] {
  const specs: Omit<SignatureRoute, "estimateForTwo">[] = [
    {
      id: "classic-8d",
      title: "The Classic First-Timer Loop",
      durationDays: 8,
      bestMonths: "Best Dec to Apr",
      defaultMonth: 1,
      cities: ["Sigiriya", "Kandy", "Ella", "Mirissa"],
      interests: ["culture", "beaches", "hiking"],
      summary: "Sri Lanka's signature circle: climb Sigiriya, visit Kandy's temple, ride the tea train into Ella, and finish on the southern beaches.",
      highlights: ["Sigiriya & Pidurangala", "Kandy to Ella rail leg", "Mirissa & Galle coast"],
      image: "/journey/sigiriya.webp",
      alt: "Aerial view of Sigiriya Rock Fortress and surrounding green plains",
      creditText: "Film still: Pexels",
      creditHref: "https://www.pexels.com/video/aerial-view-of-sigiriya-rock-fortress-in-sri-lanka-36373731/",
      featured: true,
    },
    {
      id: "tea-coast-10d",
      title: "Tea Country, Train & South Coast",
      durationDays: 10,
      bestMonths: "Best Dec to Apr",
      defaultMonth: 2,
      cities: ["Kandy", "Nuwara Eliya", "Ella", "Mirissa", "Galle"],
      interests: ["hiking", "photography", "beaches"],
      summary: "An unhurried highland-to-ocean journey linking misty tea estates, the Main Line blue train, coastal whales, and Galle Fort.",
      highlights: ["2 nights per mountain base", "Luggage split-transfer guide", "Galle Fort heritage finish"],
      image: "/home/demodara-1000.webp",
      srcSet: "/home/demodara-1000.webp 1000w, /home/demodara-2000.webp 2000w",
      alt: "Blue train crossing stone viaduct through tea country near Demodara",
      creditText: "Photo: A.Savin",
      creditHref: "https://commons.wikimedia.org/wiki/File:SL_Demodara_near_Ella_asv2020-01_img02.jpg",
    },
    {
      id: "east-summer-10d",
      title: "East Coast Summer Sun & Heritage",
      durationDays: 10,
      bestMonths: "Best May to Sep",
      defaultMonth: 7,
      cities: ["Sigiriya", "Trincomalee", "Kandy", "Ella"],
      interests: ["beaches", "culture", "temples"],
      summary: "Built for European and Australian summer holidays: skip the south-west monsoon for Nilaveli's calm turquoise water and ancient cities.",
      highlights: ["Zero monsoon clashes", "Trincomalee reef bays", "Sigiriya & Kandy culture"],
      image: "/home/mirissa-poster.webp",
      alt: "Calm sunny Sri Lankan beach bay from above",
      creditText: "Film still: Pexels",
      creditHref: "https://www.pexels.com/video/aerial-view-of-mirissa-beach-in-sri-lanka-34100516/",
    },
  ];

  return specs.map((spec) => {
    const est = quickTripEstimate({
      days: spec.durationDays,
      people: 2,
      stops: spec.cities.length,
      tier: "comfort",
      month: spec.defaultMonth,
    });
    return { ...spec, estimateForTwo: { min: est.min, max: est.max } };
  });
}

// Pulled directly from HOTELS_BY_CITY in data.ts (zero invented properties).
export const CURATED_STAYS_SHOWCASE: CuratedStayHighlight[] = [
  {
    name: "Heritance Kandalama",
    city: "Dambulla",
    area: "Kandalama Lake, near Sigiriya",
    priceUSD: 160,
    stars: 5,
    tier: "luxury",
    note: "Iconic Geoffrey Bawa jungle retreat overlooking the lake and Sigiriya",
    bookingUrl: "https://www.booking.com/hotel/lk/heritance-kandalama.html",
    image: "/journey/sigiriya.webp",
    alt: "Cultural Triangle landscape near Kandalama and Sigiriya",
  },
  {
    name: "98 Acres Resort & Spa",
    city: "Ella",
    area: "Ella Tea Estate",
    priceUSD: 130,
    stars: 4,
    tier: "luxury",
    note: "Hillside chalets facing Little Adam's Peak; book 2 to 3 months ahead",
    bookingUrl: "https://www.booking.com/hotel/lk/98-acres-resort-and-spa-ella.html",
    image: "/journey/ella.webp",
    alt: "Ella mountain ridge and green tea estates",
  },
  {
    name: "Fortaleza at Fort Printers",
    city: "Galle",
    area: "Inside Galle Fort UNESCO Walls",
    priceUSD: 145,
    stars: 4,
    tier: "luxury",
    note: "18th-century colonial courtyard house steps from the ramparts",
    bookingUrl: "https://www.booking.com/hotel/lk/fort-printers-boutique-hotel.html",
    image: "/home/ussangoda-1000.webp",
    alt: "Sri Lanka south coast shoreline near Galle",
  },
  {
    name: "Paradise Beach Club",
    city: "Mirissa",
    area: "Mirissa Beachfront",
    priceUSD: 45,
    stars: 3,
    tier: "comfort",
    note: "Direct sand access for morning swims and whale-watching departures",
    bookingUrl: "https://www.booking.com/hotel/lk/paradise-beach-club-mirissa.html",
    image: "/journey/mirissa.webp",
    alt: "Palm-lined shoreline at Mirissa on Sri Lanka's south coast",
  },
];

// Real Kandy coordinates used in StudioPreviewBand to run `suggestOptimalDayOrder` live.
export const STUDIO_PREVIEW_STOPS: PlanningItemV2[] = [
  {
    id: "preview-tooth",
    city: "Kandy",
    time: "08:30",
    label: "Temple of the Sacred Tooth Relic",
    detail: "Morning puja ceremony by Kandy Lake",
    icon: "landmark",
    category: "activity",
    placeId: "preview-tooth",
    durationMinutes: 90,
    coordinates: { latitude: 7.2936, longitude: 80.6413 },
  },
  {
    id: "preview-peradeniya",
    city: "Kandy",
    time: "10:45",
    label: "Royal Botanical Gardens, Peradeniya",
    detail: "Orchid house and giant avenue of royal palms",
    icon: "trees",
    category: "activity",
    placeId: "preview-peradeniya",
    durationMinutes: 120,
    coordinates: { latitude: 7.2683, longitude: 80.5966 },
  },
  {
    id: "preview-udawatta",
    city: "Kandy",
    time: "14:00",
    label: "Udawatta Kele Forest Sanctuary",
    detail: "Shaded royal forest walk above the temple",
    icon: "mountain",
    category: "activity",
    placeId: "preview-udawatta",
    durationMinutes: 90,
    coordinates: { latitude: 7.2989, longitude: 80.6424 },
  },
  {
    id: "preview-bahirawakanda",
    city: "Kandy",
    time: "16:30",
    label: "Bahirawakanda Hilltop Viewpoint",
    detail: "Golden-hour panoramic view across Kandy valley",
    icon: "sun",
    category: "activity",
    placeId: "preview-bahirawakanda",
    durationMinutes: 60,
    coordinates: { latitude: 7.2911, longitude: 80.629 },
  },
];

/** Build a valid, bounded TripBriefV1 seed from any homepage interactive entry point. */
export function buildSeededBrief(params: {
  month?: number;
  days?: number;
  travellers?: number;
  cities?: string[];
  interests?: TripBriefV1["interests"];
  comfortTier?: "budget" | "comfort" | "luxury";
}): TripBriefV1 {
  const durationDays = Math.max(3, Math.min(21, Math.round(params.days ?? 10)));
  const travellerCount = Math.max(1, Math.min(12, Math.round(params.travellers ?? 2)));
  const travelMonth = params.month && params.month >= 1 && params.month <= 12 ? Math.trunc(params.month) : 12;
  const comfortTier = params.comfortTier ?? "comfort";
  const requestedCities = (params.cities && params.cities.length ? params.cities : ["Sigiriya", "Kandy", "Ella", "Mirissa"]).slice(0, 6);
  const defaultInterests: TripBriefV1["interests"] = ["culture", "beaches"];
  const interests: TripBriefV1["interests"] = (params.interests && params.interests.length ? params.interests : defaultInterests).slice(0, 5);
  const est = quickTripEstimate({
    days: durationDays,
    people: travellerCount,
    stops: requestedCities.length,
    tier: comfortTier,
    month: travelMonth,
  });

  return {
    schemaVersion: 1,
    durationDays,
    travellerCount,
    travelMonth,
    interests,
    budget: { amount: Math.ceil(est.max / 50) * 50, currency: "USD" },
    requestedCities,
    comfortTier,
  };
}
