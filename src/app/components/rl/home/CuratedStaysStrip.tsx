import { ArrowRight, ExternalLink, Star } from "lucide-react";
import { bookingLink } from "../../../lib/affiliates";
import { CURATED_STAYS_SHOWCASE } from "../../../lib/homeStarter";

/**
 * Jetwing-inspired "Stays along the way" strip backed by WanderRoute's real HOTELS_BY_CITY data.
 * Horizontal snap cards on mobile, 4-column editorial strip on desktop.
 */
export function CuratedStaysStrip({ onOpenHotels }: { onOpenHotels: () => void }) {
  return (
    <section className="wr-stays" aria-labelledby="wr-stays-title" data-reveal>
      <div className="wr-home-wrap">
        <header className="wr-editorial-head wr-editorial-head--split">
          <div>
            <p className="wr-atlas-kicker">Stays along the route</p>
            <h2 id="wr-stays-title">
              Curated places to <em>stay</em> across Sri Lanka
            </h2>
          </div>
          <button type="button" className="wr-stays__all" onClick={onOpenHotels}>
            Browse all Sri Lanka hotels <ArrowRight size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="wr-stays__rail" role="list" aria-label="Curated Sri Lanka stays">
          {CURATED_STAYS_SHOWCASE.map((stay, index) => (
            <article
              key={stay.name}
              role="listitem"
              style={{ ["--stagger-index" as string]: index }}
              className="wr-stay-card"
            >
              <div className="wr-stay-card__media">
                <img
                  src={stay.image}
                  alt={stay.alt}
                  width={600}
                  height={400}
                  loading="lazy"
                  decoding="async"
                />
                <span className="wr-stay-card__city">{stay.city}</span>
              </div>
              <div className="wr-stay-card__body">
                <div className="wr-stay-card__stars" aria-label={`${stay.stars} star property`}>
                  {Array.from({ length: stay.stars }).map((_, i) => (
                    <Star key={i} size={12} fill="currentColor" aria-hidden="true" />
                  ))}
                  <span>{stay.area}</span>
                </div>
                <h3>{stay.name}</h3>
                <p>{stay.note}</p>
                <div className="wr-stay-card__foot">
                  <strong>
                    ~${stay.priceUSD} <span>/ night ref.</span>
                  </strong>
                  <a
                    href={bookingLink(stay.name, stay.city, undefined, undefined, stay.bookingUrl)}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Check dates <ExternalLink size={13} aria-hidden="true" />
                  </a>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
