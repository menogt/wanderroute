import { useMemo, useRef, useState } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Plus } from "lucide-react";
import {
  buildSeededBrief,
  buildSignatureRoutes,
  MOSAIC_DESTINATIONS,
  type MosaicDestination,
  type SignatureRoute,
} from "../../../lib/homeStarter";
import type { TripBriefV1 } from "../../../lib/planningTypes";

/**
 * Midnight Navy editorial showcase combining:
 * 1. Jetwing-inspired sharp-edged Sri Lanka Destinations Photo Mosaic with 1-tap "+ Add to my trip".
 * 2. Asymmetric duration-tagged Signature Routes (1 featured left + 2 stacked right on desktop;
 *    swipeable 86vw snap-carousel with dot indicators on mobile).
 */
export function SignatureRoutes({
  isAdded,
  onToggleDestination,
  onCustomizeRoute,
  onBrowseRoutes,
}: {
  isAdded: (town: string, name: string) => boolean;
  onToggleDestination: (dest: MosaicDestination) => void;
  onCustomizeRoute: (brief: TripBriefV1) => void;
  onBrowseRoutes: () => void;
}) {
  const routes = useMemo(() => buildSignatureRoutes(), []);
  const deckRef = useRef<HTMLDivElement>(null);
  const [activeSlide, setActiveSlide] = useState(0);

  const handleCustomize = (route: SignatureRoute) => {
    onCustomizeRoute(
      buildSeededBrief({
        month: route.defaultMonth,
        days: route.durationDays,
        travellers: 2,
        cities: route.cities,
        interests: route.interests,
        comfortTier: "comfort",
      }),
    );
  };

  const scrollDeckTo = (index: number) => {
    const deck = deckRef.current;
    if (!deck) return;
    const clamped = Math.max(0, Math.min(routes.length - 1, index));
    const card = deck.children[clamped] as HTMLElement | undefined;
    if (card) {
      deck.scrollTo({ left: card.offsetLeft - 16, behavior: "smooth" });
      setActiveSlide(clamped);
    }
  };

  const handleDeckScroll = () => {
    const deck = deckRef.current;
    if (!deck) return;
    const cardWidth = deck.firstElementChild?.clientWidth || 300;
    const next = Math.round(deck.scrollLeft / (cardWidth + 14));
    const clamped = Math.max(0, Math.min(routes.length - 1, next));
    if (clamped !== activeSlide) setActiveSlide(clamped);
  };

  return (
    <section id="signature-routes" className="wr-showcase" aria-labelledby="wr-destinations-title">
      <div className="wr-home-wrap">
        {/* Part A: Destinations Photo Mosaic */}
        <div className="wr-showcase__block" data-reveal>
          <header className="wr-editorial-head wr-editorial-head--dark">
            <div>
              <p className="wr-atlas-kicker wr-atlas-kicker--gold">Fortresses, hills, warm bays</p>
              <h2 id="wr-destinations-title">
                Iconic Sri Lanka <em>destinations</em>
              </h2>
            </div>
            <p className="wr-editorial-lead wr-editorial-lead--dark">
              Tap any destination to collect its must-see landmarks before opening the planner. Every stop is ordered along realistic island roads.
            </p>
          </header>

          <div className="wr-mosaic" role="list" aria-label="Featured Sri Lanka destinations">
            {MOSAIC_DESTINATIONS.map((dest, index) => {
              const allAdded = dest.landmarks.every((place) => isAdded(place.town, place.name));
              return (
                <article
                  key={dest.id}
                  role="listitem"
                  style={{ ["--stagger-index" as string]: index }}
                  className={`wr-mosaic__card${dest.featured ? " is-featured" : ""}`}
                >
                  <img
                    src={dest.image}
                    srcSet={dest.srcSet}
                    sizes={dest.featured ? "(min-width: 1024px) 46vw, 85vw" : "(min-width: 1024px) 24vw, 82vw"}
                    alt={dest.alt}
                    width={1000}
                    height={800}
                    loading="lazy"
                    decoding="async"
                  />
                  <div className="wr-mosaic__scrim" aria-hidden="true" />
                  <div className="wr-mosaic__body">
                    <span className="wr-mosaic__meta">
                      {dest.region} · {dest.stay}
                    </span>
                    <h3>{dest.town}</h3>
                    <p>{dest.summary}</p>
                    <div className="wr-mosaic__foot">
                      <button
                        type="button"
                        aria-pressed={allAdded}
                        className={`wr-mosaic__add${allAdded ? " is-added" : ""}`}
                        onClick={() => onToggleDestination(dest)}
                      >
                        {allAdded ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
                        {allAdded ? "In your trip" : `Add ${dest.town}`}
                      </button>
                      <a
                        className="wr-mosaic__credit"
                        href={dest.creditHref}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {dest.creditText}
                      </a>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* Part B: Asymmetric Signature Routes to Remix */}
        <div className="wr-showcase__block wr-showcase__block--routes" data-reveal>
          <header className="wr-editorial-head wr-editorial-head--dark">
            <div>
              <p className="wr-atlas-kicker wr-atlas-kicker--gold">Proven circuits you can edit</p>
              <h2 id="wr-routes-title">
                Start from a <em>proven</em> Sri Lanka loop
              </h2>
            </div>
            <div className="wr-showcase__head-actions">
              <button type="button" className="wr-showcase__all" onClick={onBrowseRoutes}>
                <span className="wr-showcase__all-full">Compare all sample routes</span>
                <span className="wr-showcase__all-short">All routes</span>
                <ArrowRight size={15} aria-hidden="true" />
              </button>
              <div className="wr-deck-nav" aria-label="Slide through signature routes">
                <button
                  type="button"
                  onClick={() => scrollDeckTo(activeSlide - 1)}
                  disabled={activeSlide === 0}
                  aria-label="Previous route"
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollDeckTo(activeSlide + 1)}
                  disabled={activeSlide === routes.length - 1}
                  aria-label="Next route"
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </div>
            </div>
          </header>

          <div
            ref={deckRef}
            className="wr-routes-grid"
            onScroll={handleDeckScroll}
            role="list"
            aria-label="Signature Sri Lanka itineraries"
          >
            {routes.map((route, index) => (
              <article
                key={route.id}
                role="listitem"
                style={{ ["--stagger-index" as string]: index }}
                className={`wr-route-card${route.featured ? " is-featured" : ""}`}
              >
                <div className="wr-route-card__media">
                  <img
                    src={route.image}
                    srcSet={route.srcSet}
                    sizes={route.featured ? "(min-width: 1024px) 48vw, 88vw" : "(min-width: 1024px) 38vw, 88vw"}
                    alt={route.alt}
                    width={1000}
                    height={720}
                    loading="lazy"
                    decoding="async"
                  />
                  <span className="wr-route-card__days">
                    {route.durationDays} Days · {route.bestMonths}
                  </span>
                </div>
                <div className="wr-route-card__body">
                  <p className="wr-route-card__stops">{route.cities.join(" -> ")}</p>
                  <h3>{route.title}</h3>
                  <p className="wr-route-card__summary">{route.summary}</p>
                  <ul className="wr-route-card__highlights">
                    {route.highlights.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                  <div className="wr-route-card__foot">
                    <div className="wr-route-card__price">
                      <span>Est. for 2 (comfort)</span>
                      <strong>
                        USD {route.estimateForTwo.min.toLocaleString()} to {route.estimateForTwo.max.toLocaleString()}
                      </strong>
                    </div>
                    <button
                      type="button"
                      className="wr-button wr-button--gold"
                      onClick={() => handleCustomize(route)}
                    >
                      Customize route
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>

          <div className="wr-deck-dots" role="tablist" aria-label="Signature route slides">
            {routes.map((route, index) => (
              <button
                key={route.id}
                type="button"
                role="tab"
                aria-selected={index === activeSlide}
                aria-label={`Show ${route.title}`}
                className={index === activeSlide ? "is-active" : ""}
                onClick={() => scrollDeckTo(index)}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
