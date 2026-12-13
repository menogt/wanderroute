import { useEffect, useRef } from "react";
import { ShieldCheck, X } from "lucide-react";
import "../../../styles/legal-dialog.css";

export type LegalTab = "privacy" | "terms";

export function LegalDialog({
  tab,
  onTab,
  onClose,
}: {
  tab: LegalTab;
  onTab: (next: LegalTab) => void;
  onClose: () => void;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="wr-legal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="wr-legal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="wr-legal-title"
      >
        <header className="wr-legal-modal__head">
          <div className="wr-legal-modal__title">
            <ShieldCheck size={20} aria-hidden="true" />
            <h2 id="wr-legal-title">
              {tab === "privacy" ? "Privacy Notice" : "Terms & Affiliate Disclosure"}
            </h2>
          </div>
          <button
            ref={closeRef}
            type="button"
            className="wr-legal-modal__close"
            onClick={onClose}
            aria-label="Close legal notice"
          >
            <X size={20} aria-hidden="true" />
          </button>
        </header>

        <div className="wr-legal-tabs" role="tablist" aria-label="Legal documents">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "privacy"}
            onClick={() => onTab("privacy")}
          >
            Privacy Notice
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "terms"}
            onClick={() => onTab("terms")}
          >
            Terms &amp; Disclosure
          </button>
        </div>

        <div className="wr-legal-modal__body" role="tabpanel">
          {tab === "privacy" ? (
            <>
              <p className="wr-legal-updated">Last updated: December 2026</p>
              <h3>1. Planning without an account</h3>
              <p>
                You can plan, edit, optimize, and download itineraries in WanderRoute without
                creating an account. Draft trips stay locally in your browser&rsquo;s{" "}
                <code>localStorage</code> until you clear your browser data or choose to submit a
                quote request.
              </p>
              <h3>2. What we collect when you request a quote</h3>
              <p>
                When you submit a quote request, we store the details you provide — your name,
                email address, optional WhatsApp number, travel dates, traveller count, route
                snapshot, and notes — in our database (Supabase) and notify our operations inbox
                (via Resend) solely to prepare and follow up on your Sri Lanka travel quote.
              </p>
              <h3>3. Third-party services</h3>
              <p>
                To render maps, road times, exchange rates, and landmark images, your browser loads
                public resources from Esri ArcGIS, OpenStreetMap/OSRM, Wikimedia Commons, and
                ExchangeRate API. We never sell your personal details or store payment card data.
              </p>
              <h3>4. Shareable links</h3>
              <p>
                When you click <strong>Share link</strong>, your trip summary (stops, dates, day
                activities, and budget range — never your email or WhatsApp) is encoded directly
                into the URL you choose to share.
              </p>
              <h3>5. Data deletion</h3>
              <p>
                To update or permanently delete a submitted quote request, reply to your quote
                confirmation email with your 8-character reference code and we will remove it
                promptly.
              </p>
            </>
          ) : (
            <>
              <p className="wr-legal-updated">Last updated: December 2026</p>
              <h3>1. Planning estimates, not live fares</h3>
              <p>
                Road durations, attraction admission fees, hotel ranges, Full-Moon Poya notices,
                and seasonal weather guidance are informational estimates prepared from published
                sources. Traffic, weather, park closures, train schedules, and live pricing can
                change without notice — always verify critical bookings before travelling.
              </p>
              <h3>2. Quotes and local travel services</h3>
              <p>
                Requesting a quote through WanderRoute is free and carries no obligation. No
                payment is taken on this website. Any confirmed driver-guide or arranged-journey
                service is finalized directly with the designated local provider, who will confirm
                final pricing, vehicle/licence details, inclusions, and cancellation terms in
                writing before you commit.
              </p>
              <h3>3. Hotel affiliate links</h3>
              <p>
                Outbound links to Booking.com and Agoda may contain affiliate tracking parameters.
                If you book through those links, WanderRoute may earn a small commission at no
                additional cost to you.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
