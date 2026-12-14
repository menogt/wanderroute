import { useMemo, useState, type FormEvent } from "react";
import { ArrowRight, Calendar, Compass, Users } from "lucide-react";
import { quickTripEstimate } from "../../../lib/indicativePrices";
import {
  buildSeededBrief,
  monsoonGuideForMonth,
  STARTER_FOCUS_OPTIONS,
  type StarterFocusKey,
} from "../../../lib/homeStarter";
import { MONTH_NAMES } from "../../../lib/seasonData";
import type { TripBriefV1 } from "../../../lib/planningTypes";

const DAY_CHOICES = [5, 7, 8, 10, 12, 14, 18];
const TRAVELLER_CHOICES = [1, 2, 3, 4, 5, 6];

/**
 * Interactive Trip Starter Bar anchored cleanly in the hero.
 * Lets visitors choose month, trip length, travellers, and route focus in 3 seconds,
 * displaying a live sourced USD estimate and launching Planning V2 pre-filled.
 */
export function TripStarterBar({
  onBuildRoute,
  onMonthChange,
}: {
  onBuildRoute: (brief: TripBriefV1) => void;
  onMonthChange?: (month: number) => void;
}) {
  const [month, setMonth] = useState<number>(12);
  const [days, setDays] = useState<number>(10);
  const [travellers, setTravellers] = useState<number>(2);
  const [focus, setFocus] = useState<StarterFocusKey>("classic");

  const monthGuide = useMemo(() => monsoonGuideForMonth(month), [month]);
  const focusOption = STARTER_FOCUS_OPTIONS[focus];

  const liveEstimate = useMemo(
    () =>
      quickTripEstimate({
        days,
        people: travellers,
        stops: focusOption.cities.length,
        tier: "comfort",
        month,
      }),
    [days, travellers, focusOption.cities.length, month],
  );

  const handleMonthSelect = (nextMonth: number) => {
    setMonth(nextMonth);
    onMonthChange?.(nextMonth);
    // Helpful default: switch focus to East Coast when choosing May to Sep unless already set.
    const nextGuide = monsoonGuideForMonth(nextMonth);
    if (nextGuide.dryZone === "east" && focus === "classic") setFocus("east-coast");
    if (nextGuide.dryZone === "south-west" && focus === "east-coast") setFocus("classic");
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const brief = buildSeededBrief({
      month,
      days,
      travellers,
      cities: focusOption.cities,
      interests: focusOption.interests,
      comfortTier: "comfort",
    });
    onBuildRoute(brief);
  };

  return (
    <form className="wr-starter" onSubmit={handleSubmit} aria-label="Quick Sri Lanka trip starter">
      <div className="wr-starter__fields">
        <div className="wr-starter__field">
          <label htmlFor="wr-starter-month">
            <Calendar size={14} aria-hidden="true" /> Travel month
          </label>
          <select
            id="wr-starter-month"
            value={month}
            onChange={(event) => handleMonthSelect(Number(event.target.value))}
          >
            {MONTH_NAMES.map((name, index) => (
              <option key={name} value={index + 1}>
                {name}
              </option>
            ))}
          </select>
          <span className={`wr-starter__season is-${monthGuide.dryZone}`}>{monthGuide.coastBadge}</span>
        </div>

        <div className="wr-starter__pair">
          <div className="wr-starter__field">
            <label htmlFor="wr-starter-days">Trip length</label>
            <select
              id="wr-starter-days"
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
            >
              {DAY_CHOICES.map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </div>

          <div className="wr-starter__field">
            <label htmlFor="wr-starter-people">
              <Users size={14} aria-hidden="true" /> Travellers
            </label>
            <select
              id="wr-starter-people"
              value={travellers}
              onChange={(event) => setTravellers(Number(event.target.value))}
            >
              {TRAVELLER_CHOICES.map((count) => (
                <option key={count} value={count}>
                  {count} {count === 1 ? "guest" : "guests"}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="wr-starter__field wr-starter__field--focus">
          <label htmlFor="wr-starter-focus">
            <Compass size={14} aria-hidden="true" /> Starting loop
          </label>
          <select
            id="wr-starter-focus"
            value={focus}
            onChange={(event) => setFocus(event.target.value as StarterFocusKey)}
          >
            {(Object.keys(STARTER_FOCUS_OPTIONS) as StarterFocusKey[]).map((key) => (
              <option key={key} value={key}>
                {STARTER_FOCUS_OPTIONS[key].label}
              </option>
            ))}
          </select>
          <span className="wr-starter__hint">{focusOption.summary}</span>
        </div>

        <div className="wr-starter__cta-wrap">
          <button type="submit" className="wr-starter__submit">
            Build my route <ArrowRight size={17} aria-hidden="true" />
          </button>
        </div>
      </div>

      <p className="wr-starter__footnote" role="status" aria-live="polite">
        <span className="wr-starter__price">
          Est. USD {liveEstimate.min.toLocaleString()} to {liveEstimate.max.toLocaleString()}
        </span>{" "}
        for {travellers} ({days} days, comfort tier, published Sri Lanka rates). Free to edit, no account needed.
      </p>
    </form>
  );
}
