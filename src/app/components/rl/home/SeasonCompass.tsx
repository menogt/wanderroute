import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CalendarHeart, CarFront, Sun, Waves } from "lucide-react";
import {
  buildSeededBrief,
  EXPERIENCE_FILTERS,
  ISLAND_MAP_PINS,
  monsoonGuideForMonth,
} from "../../../lib/homeStarter";
import { MONTH_NAMES } from "../../../lib/seasonData";
import type { TripBriefV1 } from "../../../lib/planningTypes";

// Clean cartographic silhouette of Sri Lanka (viewBox 0 0 260 360)
const SRI_LANKA_OUTLINE =
  "M 103 20 L 116 25 L 122 39 L 136 53 L 154 78 L 172 104 L 185 130 L 201 162 L 214 196 L 222 232 L 219 262 L 200 288 L 174 309 L 146 326 L 118 339 L 94 334 L 77 318 L 69 294 L 64 263 L 62 224 L 58 188 L 62 152 L 67 124 L 79 96 L 83 68 L 76 47 L 89 32 Z";

// Regional sunlit glow polygons matching South-West/Hills vs East/North dry zones
const DRY_ZONE_PATHS = {
  "south-west":
    "M 62 195 L 156 186 L 176 266 L 146 326 L 118 339 L 94 334 L 77 318 L 69 294 L 64 263 Z",
  east:
    "M 118 46 L 154 78 L 172 104 L 185 130 L 201 162 L 214 196 L 222 232 L 219 262 L 194 274 L 132 206 L 114 134 Z",
  shoulder:
    "M 86 120 L 172 120 L 184 264 L 106 276 L 78 214 Z",
} as const;

export function SeasonCompass({
  month,
  onMonthChange,
  onStartMonthRoute,
}: {
  month: number;
  onMonthChange: (nextMonth: number) => void;
  onStartMonthRoute: (brief: TripBriefV1) => void;
}) {
  const [activeExperience, setActiveExperience] = useState<string | null>(null);
  const [focusedPin, setFocusedPin] = useState<string | null>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const monthRailRef = useRef<HTMLDivElement>(null);

  // Center the active month horizontally inside the mobile month strip on mount/change
  // without scrolling the outer page vertically.
  useEffect(() => {
    const rail = monthRailRef.current;
    const activeTab = tabRefs.current[month - 1];
    if (!rail || !activeTab) return;
    if (rail.scrollWidth > rail.clientWidth) {
      const targetLeft = activeTab.offsetLeft - rail.clientWidth / 2 + activeTab.clientWidth / 2;
      rail.scrollTo({ left: Math.max(0, targetLeft), behavior: "auto" });
    }
  }, [month]);

  const guide = useMemo(() => monsoonGuideForMonth(month), [month]);
  const experience = EXPERIENCE_FILTERS.find((item) => item.id === activeExperience) ?? null;

  const pinById = useMemo(
    () => new Map(ISLAND_MAP_PINS.map((pin) => [pin.id, pin])),
    [],
  );

  const routePoints = useMemo(() => {
    const pts = guide.routePinIds
      .map((id) => pinById.get(id))
      .filter((pin): pin is NonNullable<typeof pin> => Boolean(pin));
    return pts.map((pin, idx) => `${idx === 0 ? "M" : "L"} ${pin.x} ${pin.y}`).join(" ");
  }, [guide.routePinIds, pinById]);

  const highlightedPins = useMemo(() => {
    if (experience) return new Set(experience.pinIds);
    return new Set(guide.routePinIds);
  }, [experience, guide.routePinIds]);

  const selectMonth = (next: number) => {
    onMonthChange(next);
    setActiveExperience(null);
    setFocusedPin(null);
  };

  const handleStartRoute = () => {
    const cities = experience
      ? experience.pinIds.filter((id) => id !== "CMB_AIRPORT")
      : guide.recommendedCities;
    onStartMonthRoute(
      buildSeededBrief({
        month,
        days: 10,
        travellers: 2,
        cities,
        interests: guide.dryZone === "east" ? ["beaches", "culture"] : ["culture", "hiking", "beaches"],
        comfortTier: "comfort",
      }),
    );
  };

  return (
    <section
      id="season-compass"
      className="wr-compass"
      aria-labelledby="wr-compass-title"
      data-reveal
      data-progress
    >
      <div className="wr-home-wrap">
        <header className="wr-editorial-head wr-editorial-head--center">
          <p className="wr-atlas-kicker">Two opposing monsoons</p>
          <h2 id="wr-compass-title">
            Our island, <em>mapped</em> by season
          </h2>
          <div className="wr-atlas-rule" aria-hidden="true">
            <span />
            <i />
            <span />
          </div>
          <p className="wr-editorial-lead">
            Sri Lanka has two monsoon calendars, so one coast is nearly always sunny. Choose your travel month to see where the dry weather, road links, and Full-Moon Poya holidays fall.
          </p>
        </header>

        <div ref={monthRailRef} className="wr-compass__months" role="tablist" aria-label="Select travel month">
          {MONTH_NAMES.map((name, index) => {
            const m = index + 1;
            const selected = m === month;
            return (
              <button
                key={name}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                aria-selected={selected}
                aria-controls="wr-compass-panel"
                className={`wr-compass__month${selected ? " is-active" : ""}`}
                onClick={() => selectMonth(m)}
              >
                <span className="wr-compass__month-short">{name.slice(0, 3)}</span>
                <span className="wr-compass__month-full">{name}</span>
              </button>
            );
          })}
        </div>

        <div id="wr-compass-panel" role="tabpanel" className="wr-compass__grid">
          {/* Left column: Jetwing-inspired interactive experience filters */}
          <div className="wr-compass__filters" aria-label="Highlight island experiences">
            <p className="wr-compass__subhead">Filter map by experience</p>
            <div className="wr-compass__pills">
              {EXPERIENCE_FILTERS.map((item) => {
                const active = activeExperience === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    className={`wr-compass__pill${active ? " is-active" : ""}`}
                    onClick={() => setActiveExperience(active ? null : item.id)}
                  >
                    <strong>{item.label}</strong>
                    <span>{item.detail}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Center: Cartographic SVG Sri Lanka Island Map with scroll-drawn route */}
          <div className="wr-compass__map-stage">
            <svg
              className="wr-compass__svg"
              viewBox="0 0 260 360"
              role="img"
              aria-label={`Sri Lanka seasonal route map for ${guide.monthName}: ${guide.coastBadge}`}
            >
              {/* Subtle cartographic latitude/longitude hairlines */}
              <g className="wr-compass__graticule" aria-hidden="true">
                <line x1="20" y1="90" x2="240" y2="90" />
                <line x1="20" y1="180" x2="240" y2="180" />
                <line x1="20" y1="270" x2="240" y2="270" />
                <line x1="130" y1="16" x2="130" y2="346" />
              </g>

              {/* Island silhouette */}
              <path d={SRI_LANKA_OUTLINE} className="wr-compass__island" />

              {/* Dry-coast sunlit zone overlay */}
              <path d={DRY_ZONE_PATHS[guide.dryZone]} className={`wr-compass__dry is-${guide.dryZone}`} />

              {/* Scroll-drawn gold route line */}
              <path d={routePoints} className="wr-compass__route-bg" />
              <path
                d={routePoints}
                pathLength={1}
                className="wr-compass__route-draw"
              />

              {/* Town pins */}
              {ISLAND_MAP_PINS.map((pin) => {
                const active = highlightedPins.has(pin.id);
                const selected = focusedPin === pin.id;
                const alignLeft = pin.x < 110;
                return (
                  <g
                    key={pin.id}
                    data-stop={active ? "true" : undefined}
                    className={`wr-compass__pin${active ? " is-active" : ""}${selected ? " is-selected" : ""}`}
                    onClick={() => setFocusedPin(selected ? null : pin.id)}
                  >
                    <circle cx={pin.x} cy={pin.y} r={active ? 6 : 4} className="wr-compass__pin-dot" />
                    {active && <circle cx={pin.x} cy={pin.y} r={11} className="wr-compass__pin-halo" />}
                    <text
                      x={alignLeft ? pin.x - 10 : pin.x + 10}
                      y={pin.y + 4}
                      textAnchor={alignLeft ? "end" : "start"}
                      className="wr-compass__pin-label"
                    >
                      {pin.label}
                    </text>
                  </g>
                );
              })}
            </svg>
            <p className="wr-compass__map-caption">
              {guide.dryZone === "east" ? (
                <>
                  <Waves size={15} aria-hidden="true" /> East coast &amp; Cultural Triangle highlighted for {guide.monthName}
                </>
              ) : (
                <>
                  <Sun size={15} aria-hidden="true" /> South-west coast &amp; Hill Country highlighted for {guide.monthName}
                </>
              )}
            </p>
          </div>

          {/* Right column: Seasonal verdict, real road legs, Poya alert & CTA */}
          <div className="wr-compass__detail">
            <span className={`wr-compass__badge is-${guide.dryZone}`}>{guide.coastBadge}</span>
            <h3>{guide.headline}</h3>
            <p>{guide.summary}</p>

            <div className="wr-compass__legs">
              <p className="wr-compass__subhead">
                <CarFront size={15} aria-hidden="true" /> Realistic road legs on this loop
              </p>
              <ul>
                {guide.highlightLegs.map((leg) => (
                  <li key={`${leg.from}-${leg.to}`}>
                    <span>
                      {leg.from} to {leg.to}
                    </span>
                    <strong>{leg.driveLabel}</strong>
                  </li>
                ))}
              </ul>
            </div>

            {guide.poyas.length > 0 && (
              <div className="wr-compass__poya" role="note">
                <CalendarHeart size={17} aria-hidden="true" />
                <div>
                  <strong>
                    {guide.poyas.map((p) => `${p.name} (${p.date})`).join(" · ")}
                  </strong>
                  <span>
                    Public holiday: island-wide alcohol sales close and Buddhist temples are lively with pilgrims.
                  </span>
                </div>
              </div>
            )}

            <div className="wr-compass__action">
              <button type="button" className="wr-button wr-button--navy" onClick={handleStartRoute}>
                Start a {guide.monthName} route <ArrowRight size={17} aria-hidden="true" />
              </button>
              <small>
                10-day loop for 2: est. USD {guide.estimateForTwo10d.min.toLocaleString()} to{" "}
                {guide.estimateForTwo10d.max.toLocaleString()} (published rates)
              </small>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
