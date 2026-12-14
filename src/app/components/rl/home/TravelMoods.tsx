import { TRAVEL_MOODS, buildSeededBrief, type TravelMood } from "../../../lib/homeStarter";
import type { TripBriefV1 } from "../../../lib/planningTypes";

/**
 * Jetwing-inspired travel mood medallions paired with Classic Travel's italic-serif heading.
 * Horizontal scroll-snap strip on mobile; balanced 6-across editorial row on desktop.
 */
export function TravelMoods({ onSelectMood }: { onSelectMood: (brief: TripBriefV1) => void }) {
  const handleSelect = (mood: TravelMood) => {
    onSelectMood(
      buildSeededBrief({
        month: mood.month,
        days: mood.days,
        travellers: 2,
        cities: mood.cities,
        interests: mood.interests,
        comfortTier: "comfort",
      }),
    );
  };

  return (
    <section className="wr-moods" aria-labelledby="wr-moods-title" data-reveal>
      <div className="wr-home-wrap">
        <header className="wr-editorial-head wr-editorial-head--center">
          <p className="wr-atlas-kicker">Start with a mood</p>
          <h2 id="wr-moods-title">
            What is <em>your</em> Sri Lanka?
          </h2>
          <div className="wr-atlas-rule" aria-hidden="true">
            <span />
            <i />
            <span />
          </div>
          <p className="wr-editorial-lead">
            Pick the kind of holiday you have in mind. WanderRoute pre-fills matching stops, interests, and the best dry season for you to customize.
          </p>
        </header>

        <div className="wr-moods__rail" role="list" aria-label="Sri Lanka travel moods">
          {TRAVEL_MOODS.map((mood, index) => (
            <button
              key={mood.id}
              type="button"
              role="listitem"
              className="wr-mood-card"
              style={{ ["--stagger-index" as string]: index }}
              onClick={() => handleSelect(mood)}
            >
              <span className="wr-mood-card__ring">
                <img
                  src={mood.image}
                  alt={mood.alt}
                  width={180}
                  height={180}
                  loading="lazy"
                  decoding="async"
                />
              </span>
              <strong>{mood.label}</strong>
              <small>{mood.tagline}</small>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
