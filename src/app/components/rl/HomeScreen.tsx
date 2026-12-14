import { useMemo, useRef, useState } from "react";
import { ArrowRight, MapPin } from "lucide-react";
import { MAX_REQUESTED_PLACES, pickablePlaces, placeKey, type RequestedPlace } from "../../lib/requestedPlaces";
import type { MosaicDestination } from "../../lib/homeStarter";
import type { TripBriefV1 } from "../../lib/planningTypes";
import type { Screen } from "./types";
import { useBreakpoint } from "../../hooks/useBreakpoint";
import { CuratedStaysStrip } from "./home/CuratedStaysStrip";
import { HomeHero } from "./home/HomeHero";
import { SeasonCompass } from "./home/SeasonCompass";
import { SignatureRoutes } from "./home/SignatureRoutes";
import { StudioPreviewBand } from "./home/StudioPreviewBand";
import { TravelMoods } from "./home/TravelMoods";
import { TripStarterBar } from "./home/TripStarterBar";
import { prefersReducedMotion, useLandingMotion } from "./home/useLandingMotion";
import { LegalDialog, type LegalTab } from "./LegalDialog";
import "../../../styles/core-ui.css";
import "../../../styles/home-landing.css";

const ADMIN_TAP_THRESHOLD = 5;
const ADMIN_TAP_WINDOW_MS = 2500;

/**
 * Editorial Living Sri Lanka Atlas homepage:
 * Band 1: Full-bleed hero film + italic-gold Fraunces headline + Interactive Trip Starter Bar
 * Band 2: Travel Moods medallions ("What is your Sri Lanka?")
 * Band 3: 12-Month Monsoon Compass + Scroll-Drawn Cartographic Sri Lanka SVG Map
 * Band 4: Destinations Photo Mosaic + Swipeable Duration-Tagged Signature Routes
 * Band 5: 4-Step Dotted Workflow + Live Interactive Trip Studio Day 4 Proof
 * Band 6: Curated Stays Strip + Ussangoda Coastal Finale + Compact Footer
 */
export function HomeScreen({
  navigate,
  onStartPlanner,
  onStartBrief,
  initialPlaces,
}: {
  navigate: (s: Screen) => void;
  onStartPlanner?: (places: RequestedPlace[]) => void;
  onStartBrief?: (brief: TripBriefV1, places?: RequestedPlace[]) => void;
  initialPlaces?: RequestedPlace[];
}) {
  const bp = useBreakpoint();
  const [tapCount, setTapCount] = useState(0);
  const [tapTimer, setTapTimer] = useState<ReturnType<typeof setTimeout> | null>(null);
  const [places, setPlaces] = useState<RequestedPlace[]>(initialPlaces ?? []);
  const [selectedMonth, setSelectedMonth] = useState<number>(12);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);
  const [addedNote, setAddedNote] = useState("");

  const root = useRef<HTMLElement>(null);
  useLandingMotion(root);

  const catalogue = useMemo(() => pickablePlaces(), []);
  const isAdded = (town: string, name: string) =>
    places.some((place) => place.key === placeKey(town, name));

  const scrollToId = (id: string) =>
    document.getElementById(id)?.scrollIntoView({
      behavior: prefersReducedMotion() ? "auto" : "smooth",
      block: "start",
    });

  const startWithPlaces = () => (onStartPlanner ? onStartPlanner(places) : navigate("planner"));

  const startWithBrief = (brief: TripBriefV1) => {
    if (onStartBrief) onStartBrief(brief, places);
    else if (onStartPlanner) onStartPlanner(places);
    else navigate("planner");
  };

  const toggleDestination = (dest: MosaicDestination) => {
    const keys = dest.landmarks.map((place) => placeKey(place.town, place.name));
    if (keys.every((key) => places.some((place) => place.key === key))) {
      setPlaces(places.filter((place) => !keys.includes(place.key)));
      setAddedNote(`${dest.town} removed from your trip.`);
      return;
    }
    const next = [...places];
    for (const key of keys) {
      const match = catalogue.find((place) => place.key === key);
      if (match && !next.some((place) => place.key === key) && next.length < MAX_REQUESTED_PLACES) {
        next.push({
          key: match.key,
          name: match.name,
          city: match.city,
          source: match.source,
          ...(match.category ? { category: match.category } : {}),
        });
      }
    }
    setPlaces(next);
    setAddedNote(`${dest.town} added. ${next.length} ${next.length === 1 ? "place" : "places"} in your trip.`);
  };

  const handleLogoTap = () => {
    if (bp !== "mobile") return;
    const next = tapCount + 1;
    if (next >= ADMIN_TAP_THRESHOLD) {
      setTapCount(0);
      if (tapTimer) clearTimeout(tapTimer);
      navigate("admin");
      return;
    }
    setTapCount(next);
    if (tapTimer) clearTimeout(tapTimer);
    const timer = setTimeout(() => setTapCount(0), ADMIN_TAP_WINDOW_MS);
    setTapTimer(timer);
  };

  const planLabel = places.length
    ? `Plan my trip with ${places.length} ${places.length === 1 ? "place" : "places"}`
    : "Plan my Sri Lanka trip";

  return (
    <main className="wr-home wr-landing" ref={root}>
      <div className="wr-scroll-bar" aria-hidden="true">
        <span />
      </div>

      {/* Band 1: Full-Bleed Hero Film + Interactive Trip Starter Bar */}
      <HomeHero>
        <div className="wr-home-mobilebar">
          <button
            type="button"
            className="wr-home-mobilebar__brand"
            onClick={handleLogoTap}
            aria-label="WanderRoute"
          >
            <span className="wr-brand-mark" aria-hidden="true">
              <img src="/logo-mark.png" alt="" width={28} height={28} />
            </span>
            <span>
              Wander<strong>Route</strong>
            </span>
          </button>
          <button type="button" onClick={() => navigate("routes")}>
            Routes
          </button>
        </div>

        <div className="wr-landing-hero__content">
          <div className="wr-landing-hero__copy">
            <h1>
              See Sri Lanka, <em>planned</em> around real roads.
            </h1>
            <p className="wr-landing-hero__lead">
              Shape a day-by-day island route with realistic driving times, published prices, Full-Moon Poya checks, and a free quote from a local driver.
            </p>
            <div className="wr-landing-hero__quicklinks">
              <button type="button" className="wr-landing-hero__jump" onClick={() => scrollToId("season-compass")}>
                Season map
              </button>
              <button type="button" className="wr-landing-hero__jump" onClick={() => scrollToId("signature-routes")}>
                Proven loops
              </button>
            </div>
          </div>

          <TripStarterBar
            onBuildRoute={startWithBrief}
            onMonthChange={setSelectedMonth}
          />
        </div>
      </HomeHero>

      {/* Band 2: Travel Moods Medallions */}
      <TravelMoods onSelectMood={startWithBrief} />

      {/* Band 3: 12-Month Monsoon Compass + Scroll-Drawn Cartographic Island Map */}
      <SeasonCompass
        month={selectedMonth}
        onMonthChange={setSelectedMonth}
        onStartMonthRoute={startWithBrief}
      />

      {/* Band 4: Destinations Photo Mosaic + Duration-Tagged Signature Routes */}
      <SignatureRoutes
        isAdded={isAdded}
        onToggleDestination={toggleDestination}
        onCustomizeRoute={startWithBrief}
        onBrowseRoutes={() => navigate("routes")}
      />
      <p className="wr-sr-only" role="status">
        {addedNote}
      </p>

      {/* Band 5: 4-Step Dotted Workflow + Live Interactive Trip Studio Proof */}
      <StudioPreviewBand onOpenPlanner={startWithPlaces} />

      {/* Band 6A: Curated Sri Lanka Stays Along the Route */}
      <CuratedStaysStrip onOpenHotels={() => navigate("hotels")} />

      {/* Band 6B: Full-Bleed Ussangoda Coastal Finale + Compact Footer */}
      <section className="wr-landing-final" aria-labelledby="final-cta-title">
        <div className="wr-landing-final__image" data-parallax="0.14" aria-hidden="true">
          <img
            src="/home/ussangoda-1000.webp"
            srcSet="/home/ussangoda-1000.webp 1000w, /home/ussangoda-2000.webp 2000w"
            sizes="100vw"
            width={2000}
            height={1333}
            alt=""
            loading="lazy"
            decoding="async"
          />
        </div>
        <div className="wr-landing-final__content" data-reveal>
          <p className="wr-atlas-kicker wr-atlas-kicker--gold">Free, editable, no account required</p>
          <h2 id="final-cta-title">
            Start with one place you have always wanted to <em>see</em>.
          </h2>
          <p>
            Add your flights, nights, and budget. WanderRoute shapes the loop around Sri Lanka&rsquo;s real roads and lets you compare quotes with zero pressure.
          </p>
          <div className="wr-landing-hero__actions">
            <button type="button" className="wr-button wr-button--gold" onClick={startWithPlaces}>
              {planLabel} <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button type="button" className="wr-landing-ghost" onClick={() => navigate("map")}>
              Open island map
            </button>
          </div>
        </div>
      </section>

      <footer className="wr-home-footer" aria-label="Site footer">
        <div className="wr-home-footer__wrap">
          <div className="wr-home-footer__inner">
            <div className="wr-home-footer__brand">
              <strong>WanderRoute</strong>
              <span>Sri Lanka Trip Planner</span>
            </div>
            <nav className="wr-home-footer__nav" aria-label="Footer links">
              <button type="button" onClick={() => navigate("planner")}>Plan</button>
              <button type="button" onClick={() => navigate("routes")}>Routes</button>
              <button type="button" onClick={() => navigate("hotels")}>Hotels</button>
              <button type="button" onClick={() => navigate("map")}>Explore</button>
              <button type="button" onClick={() => setLegalTab("privacy")}>Privacy Notice</button>
              <button type="button" onClick={() => setLegalTab("terms")}>Terms &amp; Disclosure</button>
            </nav>
          </div>
          <p className="wr-landing-credits">
            Photography: <a href="https://commons.wikimedia.org/wiki/File:SL_Ussangoda_NP_asv2020-01_img06.jpg" target="_blank" rel="noopener noreferrer">A.Savin</a> (<a href="https://artlibre.org/licence/lal/en/" target="_blank" rel="noopener noreferrer">Free Art License</a>) and <a href="https://www.pexels.com/license/" target="_blank" rel="noopener noreferrer">Pexels</a> clips filmed in Sri Lanka.
          </p>
        </div>
      </footer>

      {places.length > 0 && (
        <div className="wr-tripbar" role="region" aria-label="Your trip so far">
          <span>
            <MapPin size={16} aria-hidden="true" /> {places.length}{" "}
            {places.length === 1 ? "place" : "places"} collected
          </span>
          <button type="button" onClick={startWithPlaces}>
            Plan it <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
      )}

      {legalTab && (
        <LegalDialog tab={legalTab} onTab={setLegalTab} onClose={() => setLegalTab(null)} />
      )}
    </main>
  );
}
