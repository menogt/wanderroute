// Notification is secondary to the quote_requests row. Look up the receipt
// with a server-only key so an arbitrary browser payload cannot trigger an
// operator email for a request that was never stored.
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const QUOTE_COLUMNS = [
  "id", "full_name", "email", "whatsapp", "start_date", "travellers", "note",
  "route_name", "cities", "total_days", "travel_style", "estimated_total", "currency", "itinerary_json",
].join(",");

const SERVICES = {
  WHOLE_TRIP: "Car with driver-guide for the whole trip",
  FULL_JOURNEY: "Complete trip arrangement (driver, stays & safaris/trains)",
  AIRPORT_TRANSFERS: "Airport transfers only",
  NOT_SURE: "Not sure yet; please advise",
};
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const VEHICLES = { CAR: "Car (up to 3 travellers)", VAN: "Van (up to 6 travellers)", NOT_SURE: "Not sure; please advise" };
const text = (value, max = 160) => typeof value === "string" ? value.slice(0, max) : "";
const flight = (point) => point && typeof point === "object"
  ? `${text(point.location, 40).replace("CMB_AIRPORT", "CMB airport") || "location to confirm"}${point.dateTime ? ` ${text(point.dateTime, 16).replace("T", " ")}` : ""}` : "—";

/** Extra lines for a main-planner request: what the driver needs to quote this exact route. */
function plannerLines(snapshot) {
  if (!snapshot || typeof snapshot !== "object" || snapshot.kind !== "planning-v2") return [];
  const stops = Array.isArray(snapshot.stops) ? snapshot.stops.slice(0, 12)
    .map(stop => `${text(stop?.name, 40)} ${Number(stop?.nights) || "?"}n`).join(" → ") : "";
  const transfers = Array.isArray(snapshot.transfers) ? snapshot.transfers.slice(0, 20)
    .map(leg => `  - ${text(leg?.from, 40)} to ${text(leg?.to, 40)}: ${text(leg?.timing, 120)}`) : [];
  const estimate = snapshot.estimate && typeof snapshot.estimate === "object"
    ? `${Number(snapshot.estimate.min).toLocaleString("en-US")}–${Number(snapshot.estimate.max).toLocaleString("en-US")} ${text(snapshot.estimate.currency, 3)} (published-price estimate, checked ${text(snapshot.estimate.checked, 10)}; not a quote)`
    : "not available";
  return [
    `Service:    ${SERVICES[snapshot.request?.service] ?? "—"}`,
    `Vehicle:    ${VEHICLES[snapshot.request?.vehicle] ?? "—"}`,
    `Flight in:  ${flight(snapshot.arrival)}`,
    `Flight out: ${flight(snapshot.departure)}`,
    `Stops:      ${stops || "—"}`,
    ...(Array.isArray(snapshot.mustSee) && snapshot.mustSee.length
      ? [`Must-see:   ${snapshot.mustSee.slice(0, 12).map(place => text(place, 80)).join(" · ")}`] : []),
    `Comfort:    ${text(snapshot.comfort, 20) || "not chosen"} · Pace: ${text(snapshot.pace, 20) || "balanced"}`,
    `Estimate:   ${estimate}`,
    `Plan ref:   ${text(snapshot.reference, 12)}`,
    "Transfers:",
    ...(transfers.length ? transfers : ["  - none listed"]),
    "",
  ];
}

function json(statusCode, payload) {
  return { statusCode, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) };
}

export const handler = async (event) => {
  if (event.httpMethod !== "POST") return json(405, { emailed: false, code: "METHOD_NOT_ALLOWED" });

  let payload;
  try { payload = JSON.parse(event.body || "{}"); }
  catch { return json(400, { emailed: false, code: "INVALID_INPUT" }); }
  const requestId = payload?.requestId;
  if (typeof requestId !== "string" || !UUID_RE.test(requestId)) {
    return json(400, { emailed: false, code: "INVALID_INPUT" });
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
  const serverKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serverKey) {
    console.warn("[quote-request] notification unavailable", { requestId, category: "STORAGE_LOOKUP_CONFIG" });
    return json(503, { emailed: false, code: "STORAGE_LOOKUP_CONFIG" });
  }

  let quote;
  const authHeaders = { apikey: serverKey };
  // Legacy service-role keys are JWTs; new sb_secret_ keys are not.
  if (!serverKey.startsWith("sb_secret_")) authHeaders.Authorization = `Bearer ${serverKey}`;
  try {
    const url = new URL(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/quote_requests`);
    url.searchParams.set("id", `eq.${requestId}`);
    // Select `*` so `notified_at` is returned automatically once added in SQL,
    // without failing with undefined_column on pre-migration databases.
    url.searchParams.set("select", "*");
    const response = await fetch(url, {
      headers: authHeaders,
    });
    if (!response.ok) {
      console.warn("[quote-request] storage lookup failed", { requestId, status: response.status });
      return json(502, { emailed: false, code: "STORAGE_LOOKUP_FAILED" });
    }
    const rows = await response.json();
    quote = Array.isArray(rows) && rows.length === 1 ? rows[0] : null;
  } catch {
    console.warn("[quote-request] storage lookup failed", { requestId, category: "NETWORK_OR_RESPONSE" });
    return json(502, { emailed: false, code: "STORAGE_LOOKUP_FAILED" });
  }
  if (quote?.id !== requestId) {
    console.warn("[quote-request] receipt not found", { requestId });
    return json(404, { emailed: false, code: "REQUEST_NOT_FOUND" });
  }
  if (quote.notified_at) {
    console.info("[quote-request] duplicate notification skipped", { requestId });
    return json(200, { emailed: false, code: "ALREADY_NOTIFIED" });
  }

  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.QUOTE_ALERT_TO;
  const from = process.env.QUOTE_ALERT_FROM || "WanderRoute <onboarding@resend.dev>";
  if (!apiKey || !to) {
    console.warn("[quote-request] notification unavailable", { requestId, category: "EMAIL_CONFIG" });
    return json(200, { emailed: false, code: "EMAIL_CONFIG" });
  }

  const route = Array.isArray(quote.cities) && quote.cities.length
    ? quote.cities.join(" → ") : quote.route_name;
  const lines = [
    `Receipt:    ${requestId}`,
    `Name:       ${text(quote.full_name, 120)}`,
    `Email:      ${text(quote.email, 254)}`,
    `WhatsApp:   ${text(quote.whatsapp, 40) || "—"}`,
    `Arrival:    ${text(quote.start_date, 20) || "—"}`,
    `Travellers: ${quote.travellers || "—"}`,
    "",
    `Route:      ${text(route, 240)}`,
    `Days:       ${quote.total_days}`,
    ...(quote.itinerary_json?.kind === "planning-v2" ? plannerLines(quote.itinerary_json) : [
      `Style:      ${text(quote.travel_style, 40)}`,
      `Est. total: ${quote.estimated_total} ${text(quote.currency, 8)}`,
      "",
    ]),
    `Note:       ${text(quote.note, 1000) || "—"}`,
  ].join("\n");

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `quote-request/${requestId}`,
      },
      body: JSON.stringify({
        from, to: [to], reply_to: quote.email || undefined,
        subject: `Quote request ${requestId} · ${quote.total_days} days`,
        text: lines,
      }),
    });
    if (!response.ok) {
      console.warn("[quote-request] email failed", { requestId, status: response.status });
      return json(200, { emailed: false, code: "EMAIL_FAILED" });
    }

    // Optional instant confirmation receipt to the traveller. Enabled only when
    // QUOTE_CONFIRM_TRAVELLER=true and QUOTE_ALERT_FROM uses a verified domain
    // (Resend's sandbox onboarding@resend.dev only delivers to the account owner).
    const confirmTraveller = process.env.QUOTE_CONFIRM_TRAVELLER === "true" && !/onboarding@resend\.dev/i.test(from);
    if (confirmTraveller && typeof quote.email === "string" && EMAIL_RE.test(quote.email.trim())) {
      const refCode = requestId.slice(0, 8).toUpperCase();
      const serviceLabel = SERVICES[quote.itinerary_json?.request?.service] ?? "Sri Lanka travel quote";
      const confirmText = [
        `Hi ${text(quote.full_name, 120) || "there"},`,
        "",
        `We have received your WanderRoute quote request (Reference: ${refCode}).`,
        "",
        `Route:      ${text(route, 240)}`,
        `Duration:   ${quote.total_days} days`,
        `Service:    ${serviceLabel}`,
        "",
        "What happens next:",
        "- Our local Sri Lanka team will review your route, dates, and requests.",
        "- You will receive a clear written quote stating exact inclusions and provider details.",
        "- No payment has been taken and you are under no obligation.",
        "",
        "Reply directly to this email if you need to adjust your plan or request deletion of your quote details.",
        "",
        "— WanderRoute (https://wanderroute.vercel.app)",
      ].join("\n");
      try {
        await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": `quote-confirm/${requestId}`,
          },
          body: JSON.stringify({
            from,
            to: [quote.email.trim()],
            reply_to: to,
            subject: `WanderRoute quote request received · Ref ${refCode}`,
            text: confirmText,
          }),
        });
      } catch {
        console.warn("[quote-request] traveller confirmation failed", { requestId });
      }
    }
    if ("notified_at" in quote) {
      try {
        const markUrl = new URL(`${supabaseUrl.replace(/\/$/, "")}/rest/v1/quote_requests`);
        markUrl.searchParams.set("id", `eq.${requestId}`);
        markUrl.searchParams.set("notified_at", "is.null");
        await fetch(markUrl, {
          method: "PATCH",
          headers: { ...authHeaders, "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ notified_at: new Date().toISOString() }),
        });
      } catch {
        console.warn("[quote-request] notified_at stamp failed", { requestId });
      }
    }
    console.info("[quote-request] email sent", { requestId });
    return json(200, { emailed: true });
  } catch {
    console.warn("[quote-request] email failed", { requestId, category: "NETWORK_ERROR" });
    return json(200, { emailed: false, code: "EMAIL_FAILED" });
  }
};
