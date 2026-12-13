// Runs an existing Netlify function handler as a Vercel Function (Web Request/Response signature).
// Files starting with "_" in /api are not deployed as routes; the four route files import this.
import {
  API_SECURITY_HEADERS,
  checkRequestOrigin,
  clientIpFromHeaders,
  createRequestId,
  enforceRateLimit,
  hasNotifiedReceiptRecently,
  markReceiptNotified,
  rateLimitHeaders,
} from "../netlify/functions/_security.js";

const MAX_BODY_BYTES = 1_000_000;

export function netlifyRoute(loadHandler) {
  async function run(request) {
    const requestId = createRequestId();
    const url = new URL(request.url);
    const headersObj = Object.fromEntries(request.headers);
    const baseHeaders = {
      ...API_SECURITY_HEADERS,
      "Cache-Control": "no-store",
      "X-Request-Id": requestId,
    };

    const originCheck = checkRequestOrigin(request.method, headersObj);
    if (!originCheck.ok) {
      return Response.json(
        { code: "FORBIDDEN_ORIGIN", error: "Cross-origin request denied.", requestId },
        { status: 403, headers: baseHeaders },
      );
    }

    const ip = clientIpFromHeaders(headersObj);
    const rate = await enforceRateLimit(url.pathname, ip);
    const rlHeaders = rateLimitHeaders(rate);
    if (!rate.allowed) {
      return Response.json(
        { code: "RATE_LIMITED", error: "Too many requests. Please wait and try again.", requestId },
        { status: 429, headers: { ...baseHeaders, ...rlHeaders } },
      );
    }

    let body = null;
    if (request.method !== "GET" && request.method !== "HEAD") {
      body = await request.text();
      if (body.length > MAX_BODY_BYTES) {
        return Response.json(
          { code: "INVALID_INPUT", error: "Request is too large.", requestId },
          { status: 413, headers: { ...baseHeaders, ...rlHeaders } },
        );
      }
    }

    // Short-circuit duplicate quote email notifications within the same warm runtime.
    let quoteReceiptId = null;
    if (url.pathname.replace(/\/$/, "") === "/api/quote-request" && request.method === "POST" && body) {
      try {
        const parsed = JSON.parse(body);
        if (typeof parsed?.requestId === "string" && hasNotifiedReceiptRecently(parsed.requestId)) {
          return Response.json(
            { emailed: false, code: "ALREADY_NOTIFIED" },
            { status: 200, headers: { ...baseHeaders, ...rlHeaders } },
          );
        }
        if (typeof parsed?.requestId === "string") quoteReceiptId = parsed.requestId;
      } catch { /* handler returns 400 INVALID_INPUT */ }
    }

    try {
      const { handler } = await loadHandler();
      const result = await handler({
        httpMethod: request.method,
        body: body || null,
        rawQuery: url.search.replace(/^\?/, ""),
        queryStringParameters: Object.fromEntries(url.searchParams),
        headers: headersObj,
        path: url.pathname,
      });
      if (quoteReceiptId && result?.statusCode === 200 && typeof result?.body === "string") {
        try {
          if (JSON.parse(result.body)?.emailed === true) markReceiptNotified(quoteReceiptId);
        } catch { /* ignore */ }
      }
      const payload = result?.body == null ? null
        : result.isBase64Encoded ? Buffer.from(result.body, "base64") : result.body;
      return new Response(payload, {
        status: result?.statusCode ?? 200,
        headers: {
          "Content-Type": "application/json",
          ...baseHeaders,
          ...rlHeaders,
          ...(result?.headers ?? {}),
        },
      });
    } catch (error) {
      console.error(`[api] ${url.pathname} failed`, { requestId, message: error?.message });
      return Response.json(
        { code: "SERVER_ERROR", error: "Request failed.", requestId },
        { status: 500, headers: { ...baseHeaders, ...rlHeaders } },
      );
    }
  }
  return { GET: run, POST: run };
}
