import { useMemo, useState } from "react";
import { ArrowRight, CalendarHeart, CarFront, RotateCcw, Route, TrainFront, WalletCards } from "lucide-react";
import { suggestOptimalDayOrder } from "../../../lib/dayRouteOptimizer";
import { estimateLeg, formatLeg } from "../../../lib/dayTravel";
import { STUDIO_PREVIEW_STOPS } from "../../../lib/homeStarter";
import { hillCountryRailAdvisory, poyaAdvisoryForDate } from "../../../lib/sriLankaAdvisories";

const PROCESS_STEPS = [
  {
    number: "01",
    title: "Pick mood and month",
    detail: "Choose when you fly and what draws you. We match your dates against both Sri Lankan monsoons.",
  },
  {
    number: "02",
    title: "Route on real roads",
    detail: "Every leg uses realistic Sri Lankan driving speeds, not optimistic highway averages.",
  },
  {
    number: "03",
    title: "Edit in Trip Studio",
    detail: "Drag stops, fix hotel nights, run 1-click daily route order, and inspect every published price.",
  },
  {
    number: "04",
    title: "Request a local quote",
    detail: "Send your exact route for a free driver-guide or full-trip quote. Share a link or download a PDF.",
  },
];

/**
 * Warm Sand band uniting Classic Travel's 4-step dotted workflow with a live interactive
 * Trip Studio preview card running WanderRoute's real `suggestOptimalDayOrder` engine.
 */
export function StudioPreviewBand({ onOpenPlanner }: { onOpenPlanner: () => void }) {
  const [optimized, setOptimized] = useState(false);

  const suggestion = useMemo(
    () => suggestOptimalDayOrder(STUDIO_PREVIEW_STOPS, "Kandy"),
    [],
  );

  const displayedStops = useMemo(() => {
    if (!optimized || !suggestion) return STUDIO_PREVIEW_STOPS;
    const byId = new Map(STUDIO_PREVIEW_STOPS.map((stop) => [stop.id, stop]));
    return suggestion.orderedIds
      .map((id) => byId.get(id))
      .filter((stop): stop is NonNullable<typeof stop> => Boolean(stop));
  }, [optimized, suggestion]);

  const legs = useMemo(() => {
    const out: Array<ReturnType<typeof estimateLeg> | null> = [null];
    for (let i = 1; i < displayedStops.length; i += 1) {
      const a = displayedStops[i - 1].coordinates!;
      const b = displayedStops[i].coordinates!;
      out.push(estimateLeg(a, b, "Kandy"));
    }
    return out;
  }, [displayedStops]);

  const totalDriveMinutes = legs.reduce((sum, leg) => sum + (leg?.minutes ?? 0), 0);
  const poya = useMemo(() => poyaAdvisoryForDate("2026-05-01"), []);
  const railTip = useMemo(() => hillCountryRailAdvisory("Kandy", "Ella"), []);

  return (
    <section className="wr-studio-proof" aria-labelledby="wr-workflow-title" data-reveal>
      <div className="wr-home-wrap">
        {/* Part A: Classic Travel-inspired 4-step dotted workflow */}
        <header className="wr-editorial-head wr-editorial-head--center">
          <p className="wr-atlas-kicker">How WanderRoute works</p>
          <h2 id="wr-workflow-title">
            What makes it <em>work</em> on real roads
          </h2>
          <div className="wr-atlas-rule" aria-hidden="true">
            <span />
            <i />
            <span />
          </div>
        </header>

        <ol className="wr-process" aria-label="Four steps from idea to Sri Lanka trip plan">
          {PROCESS_STEPS.map((step, index) => (
            <li
              key={step.number}
              className="wr-process__step"
              style={{ ["--stagger-index" as string]: index }}
            >
              <span className="wr-process__num" aria-hidden="true">
                {step.number}
              </span>
              <h3>{step.title}</h3>
              <p>{step.detail}</p>
            </li>
          ))}
        </ol>

        {/* Part B: Interactive Live Trip Studio Proof */}
        <div className="wr-proof-split">
          <div className="wr-proof-split__copy">
            <p className="wr-atlas-kicker">Inside Trip Studio</p>
            <h3>
              Test a live Kandy day before you <em>start</em>
            </h3>
            <p>
              Generic AI itineraries list famous sights in zig-zag order and hide Sri Lanka&rsquo;s local realities. Tap the route optimizer on the sample day card to see WanderRoute reorder four real Kandy landmarks on the spot.
            </p>
            <ul className="wr-proof-checks">
              <li>
                <Route size={17} aria-hidden="true" />
                <span>
                  <strong>1-click daily driving order</strong> removes backtracking around hill-country traffic at zero cost.
                </span>
              </li>
              <li>
                <CalendarHeart size={17} aria-hidden="true" />
                <span>
                  <strong>Full-Moon Poya holiday checks</strong> flag dry days and busy temple dates automatically.
                </span>
              </li>
              <li>
                <TrainFront size={17} aria-hidden="true" />
                <span>
                  <strong>Hill train + driver luggage tip</strong> explains how to ride Kandy to Ella light while your driver carries bags.
                </span>
              </li>
              <li>
                <WalletCards size={17} aria-hidden="true" />
                <span>
                  <strong>Published-price cost ledger</strong> separates rooms, transport, tickets, and unpriced items honestly.
                </span>
              </li>
            </ul>
            <button type="button" className="wr-button wr-button--navy" onClick={onOpenPlanner}>
              Open Trip Studio for my dates <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>

          <div className="wr-proof-card" aria-label="Interactive Day 4 Kandy preview">
            <header className="wr-proof-card__head">
              <div>
                <span className="wr-proof-card__kicker">Sample Day 4 · Kandy</span>
                <h4>Hill capital landmarks</h4>
              </div>
              <div className="wr-proof-card__drive" role="status" aria-live="polite">
                <CarFront size={15} aria-hidden="true" />
                <span>{totalDriveMinutes} min local drive</span>
              </div>
            </header>

            {poya && (
              <div className="wr-proof-card__advisory">
                <CalendarHeart size={15} aria-hidden="true" />
                <span>
                  <strong>{poya.name}:</strong> alcohol sales closed island-wide; dress modestly for evening temple ceremony.
                </span>
              </div>
            )}

            <ol className="wr-proof-card__stops">
              {displayedStops.map((stop, index) => {
                const leg = legs[index];
                return (
                  <li key={stop.id} className={optimized ? "is-optimized" : ""}>
                    {leg && (
                      <div className="wr-proof-card__leg">
                        <CarFront size={13} aria-hidden="true" />
                        <span>{formatLeg(leg)}</span>
                      </div>
                    )}
                    <div className="wr-proof-card__stop">
                      <span className="wr-proof-card__num">{index + 1}</span>
                      <div>
                        <strong>{stop.label}</strong>
                        <small>{stop.detail}</small>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>

            {suggestion && (
              <div className="wr-proof-card__controls">
                {!optimized ? (
                  <button
                    type="button"
                    className="wr-proof-card__opt-btn"
                    onClick={() => setOptimized(true)}
                  >
                    <Route size={16} aria-hidden="true" />
                    Best driving order · save ~{suggestion.savedMinutes} min
                  </button>
                ) : (
                  <button
                    type="button"
                    className="wr-proof-card__reset-btn"
                    onClick={() => setOptimized(false)}
                  >
                    <RotateCcw size={15} aria-hidden="true" />
                    Saved ~{suggestion.savedMinutes} min ({suggestion.savedKm} km) · Reset
                  </button>
                )}
              </div>
            )}

            {railTip && (
              <p className="wr-proof-card__rail">
                <TrainFront size={15} aria-hidden="true" />
                <span>
                  <strong>Next leg ({railTip.corridor}):</strong> reserve train seats 30 days ahead; send luggage with your driver.
                </span>
              </p>
            )}

            <div className="wr-proof-card__budget" aria-label="Sample budget breakdown">
              <div className="wr-proof-card__budget-head">
                <span>Published-rate breakdown (10d comfort, 2 guests)</span>
              </div>
              <div className="wr-proof-card__bars">
                <span className="is-stays" style={{ width: "40%" }}>Stays 40%</span>
                <span className="is-driver" style={{ width: "28%" }}>Driver 28%</span>
                <span className="is-food" style={{ width: "18%" }}>Meals</span>
                <span className="is-tickets" style={{ width: "14%" }}>Sites</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
