import { useState } from "react";
import { ArrowRight, CalendarHeart, Check, Copy, MapPin, MessageCircle, TrainFront, Users, WalletCards } from "lucide-react";
import { encodeSharedPlan, whatsappShareUrl, type SharedPlanSnapshot } from "../../lib/shareablePlan";
import { hillCountryRailAdvisory, poyaAdvisoryForDate } from "../../lib/sriLankaAdvisories";
import { LegalDialog, type LegalTab } from "./LegalDialog";
import "../../../styles/shared-trip.css";

export function SharedTripView({
  snapshot,
  onCustomize,
  onHome,
}: {
  snapshot: SharedPlanSnapshot;
  onCustomize: (cities: string[]) => void;
  onHome: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [legalTab, setLegalTab] = useState<LegalTab | null>(null);

  const shareUrl = typeof window !== "undefined"
    ? `${window.location.origin}/?trip=${encodeSharedPlan(snapshot)}`
    : "";

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 3000);
    } catch {
      window.prompt("Copy this shareable Sri Lanka trip link:", shareUrl);
    }
  };

  const uniqueCities = [...new Set(snapshot.stops.map((stop) => stop.city))];

  return (
    <main className="wr-shared-trip" aria-labelledby="wr-shared-title">
      <header className="wr-shared-trip__hero">
        <div className="wr-shared-trip__wrap">
          <p className="wr-kicker">Shared Sri Lanka itinerary · WanderRoute</p>
          <h1 id="wr-shared-title">{snapshot.title}</h1>
          <div className="wr-shared-trip__meta">
            <span><MapPin size={16} aria-hidden="true" /> {snapshot.days} days</span>
            <span><Users size={16} aria-hidden="true" /> {snapshot.travellers} {snapshot.travellers === 1 ? "traveller" : "travellers"}</span>
            {snapshot.estMin !== undefined && snapshot.estMax !== undefined && (
              <span>
                <WalletCards size={16} aria-hidden="true" /> Est. {snapshot.currency} {snapshot.estMin.toLocaleString()}–{snapshot.estMax.toLocaleString()}
              </span>
            )}
          </div>
          {snapshot.stops.length > 0 && (
            <p className="wr-shared-trip__route">
              {snapshot.stops.map((stop) => `${stop.city} ${stop.nights}n`).join(" → ")}
            </p>
          )}
          <div className="wr-shared-trip__actions">
            <button
              type="button"
              className="wr-button wr-button--gold"
              onClick={() => onCustomize(uniqueCities)}
            >
              Customize this route in WanderRoute <ArrowRight size={17} aria-hidden="true" />
            </button>
            <button type="button" className="wr-shared-trip__btn" onClick={copyLink}>
              {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied ? "Link copied" : "Copy link"}
            </button>
            <a
              className="wr-shared-trip__btn"
              href={whatsappShareUrl(snapshot, shareUrl)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle size={16} aria-hidden="true" /> WhatsApp
            </a>
          </div>
        </div>
      </header>

      <div className="wr-shared-trip__wrap wr-shared-trip__body">
        <ol className="wr-shared-trip__days">
          {snapshot.schedule.map((day, index) => {
            const poya = poyaAdvisoryForDate(day.date);
            const prevCity = index > 0 ? snapshot.schedule[index - 1].city : undefined;
            const rail = prevCity && prevCity !== day.city ? hillCountryRailAdvisory(prevCity, day.city) : null;
            return (
              <li key={day.day} className="wr-shared-trip__day">
                <div className="wr-shared-trip__day-head">
                  <span className="wr-shared-trip__day-num">Day {day.day}</span>
                  <div>
                    <h2>{day.visitCity ? `${day.visitCity} (day visit from ${day.city})` : day.city}</h2>
                    {day.date && <time dateTime={day.date}>{day.date}</time>}
                  </div>
                </div>
                {poya && (
                  <p className="wr-shared-trip__note wr-shared-trip__note--poya">
                    <CalendarHeart size={15} aria-hidden="true" />
                    <span><strong>{poya.name}:</strong> {poya.summary}</span>
                  </p>
                )}
                {rail && (
                  <p className="wr-shared-trip__note wr-shared-trip__note--rail">
                    <TrainFront size={15} aria-hidden="true" />
                    <span><strong>Hill-country rail tip:</strong> {rail.summary}</span>
                  </p>
                )}
                {day.activities.length > 0 ? (
                  <ul className="wr-shared-trip__acts">
                    {day.activities.map((label, actIdx) => (
                      <li key={`${day.day}-${actIdx}`}>{label}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="wr-shared-trip__open">Travel day or open time to explore at your own pace.</p>
                )}
              </li>
            );
          })}
        </ol>

        <footer className="wr-shared-trip__footer">
          <p>
            Estimates are based on published Sri Lanka prices and real road times. Customize this trip for free — no account needed.
          </p>
          <div className="wr-shared-trip__footer-links">
            <button type="button" className="wr-legal-link" onClick={onHome}>Explore WanderRoute</button>
            <span aria-hidden="true">·</span>
            <button type="button" className="wr-legal-link" onClick={() => setLegalTab("privacy")}>Privacy Notice</button>
            <span aria-hidden="true">·</span>
            <button type="button" className="wr-legal-link" onClick={() => setLegalTab("terms")}>Terms &amp; Disclosure</button>
          </div>
        </footer>
      </div>

      {legalTab && <LegalDialog tab={legalTab} onTab={setLegalTab} onClose={() => setLegalTab(null)} />}
    </main>
  );
}
