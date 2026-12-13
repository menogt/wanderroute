// Production web server for hosts without Netlify (e.g. DigitalOcean App Platform).
// Serves the Vite build in dist/ with an SPA fallback, and exposes the existing
// Netlify function handlers at the same /api/* paths netlify.toml rewrites, so the
// browser code and the functions run unchanged. No dependencies beyond Node.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  API_SECURITY_HEADERS,
  STATIC_SECURITY_HEADERS,
  checkRequestOrigin,
  clientIpFromHeaders,
  createRequestId,
  enforceRateLimit,
  hasNotifiedReceiptRecently,
  markReceiptNotified,
  rateLimitHeaders,
} from "./netlify/functions/_security.js";

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const DIST = join(ROOT, "dist");
const PORT = Number(process.env.PORT) || 8080;
const MAX_BODY_BYTES = 1_000_000;

// Same mapping as the [[redirects]] in netlify.toml.
const FUNCTIONS = {
  "/api/foursquare": "foursquare.js",
  "/api/generate-itinerary": "generate-itinerary.js",
  "/api/generate-v2-itinerary": "generate-v2-itinerary.js",
  "/api/quote-request": "quote-request.js",
};
const handlers = new Map();
async function loadHandler(file) {
  if (!handlers.has(file)) {
    const module = await import(pathToFileURL(join(ROOT, "netlify", "functions", file)).href);
    handlers.set(file, module.handler);
  }
  return handlers.get(file);
}

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8", ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".webp": "image/webp", ".gif": "image/gif", ".ico": "image/x-icon",
  ".woff": "font/woff", ".woff2": "font/woff2", ".ttf": "font/ttf", ".pdf": "application/pdf",
  ".webmanifest": "application/manifest+json",
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", chunk => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) { reject(Object.assign(new Error("Body too large"), { status: 413 })); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(chunks.length ? Buffer.concat(chunks).toString("utf8") : null));
    req.on("error", reject);
  });
}

async function handleApi(req, res, url, file) {
  const requestId = createRequestId();
  const baseHeaders = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Request-Id": requestId,
    ...API_SECURITY_HEADERS,
  };
  const originCheck = checkRequestOrigin(req.method, req.headers);
  if (!originCheck.ok) {
    res.writeHead(403, baseHeaders)
      .end(JSON.stringify({ code: "FORBIDDEN_ORIGIN", error: "Cross-origin request denied.", requestId }));
    return;
  }
  const ip = clientIpFromHeaders(req.headers);
  const rate = await enforceRateLimit(url.pathname, ip);
  const rlHeaders = rateLimitHeaders(rate);
  if (!rate.allowed) {
    res.writeHead(429, { ...baseHeaders, ...rlHeaders })
      .end(JSON.stringify({ code: "RATE_LIMITED", error: "Too many requests. Please wait and try again.", requestId }));
    return;
  }
  try {
    const handler = await loadHandler(file);
    const body = req.method === "GET" || req.method === "HEAD" ? null : await readBody(req);
    let quoteReceiptId = null;
    if (url.pathname.replace(/\/$/, "") === "/api/quote-request" && req.method === "POST" && body) {
      try {
        const parsed = JSON.parse(body);
        if (typeof parsed?.requestId === "string" && hasNotifiedReceiptRecently(parsed.requestId)) {
          res.writeHead(200, { ...baseHeaders, ...rlHeaders })
            .end(JSON.stringify({ emailed: false, code: "ALREADY_NOTIFIED" }));
          return;
        }
        if (typeof parsed?.requestId === "string") quoteReceiptId = parsed.requestId;
      } catch { /* handler returns 400 INVALID_INPUT */ }
    }
    const result = await handler({
      httpMethod: req.method,
      body,
      rawQuery: url.search.replace(/^\?/, ""),
      queryStringParameters: Object.fromEntries(url.searchParams),
      headers: req.headers,
      path: url.pathname,
    });
    if (quoteReceiptId && result?.statusCode === 200 && typeof result?.body === "string") {
      try {
        if (JSON.parse(result.body)?.emailed === true) markReceiptNotified(quoteReceiptId);
      } catch { /* ignore */ }
    }
    const status = result?.statusCode ?? 200;
    const headers = { ...baseHeaders, ...rlHeaders, ...(result?.headers ?? {}) };
    const payload = result?.body == null ? "" :
      result.isBase64Encoded ? Buffer.from(result.body, "base64") : result.body;
    res.writeHead(status, headers).end(payload);
  } catch (error) {
    const status = error?.status ?? 500;
    console.error(`[api] ${url.pathname} failed`, { requestId, message: error?.message });
    res.writeHead(status, { ...baseHeaders, ...rlHeaders })
      .end(JSON.stringify({ code: status === 413 ? "INVALID_INPUT" : "SERVER_ERROR", error: "Request failed.", requestId }));
  }
}

async function sendFile(res, path, method) {
  const type = MIME[extname(path).toLowerCase()] ?? "application/octet-stream";
  // Vite emits content-hashed files under /assets; everything else may change per deploy.
  const cache = path.includes(`${sep}assets${sep}`) ? "public, max-age=31536000, immutable" : "no-cache";
  const data = await readFile(path);
  res.writeHead(200, { "Content-Type": type, "Cache-Control": cache, ...STATIC_SECURITY_HEADERS });
  res.end(method === "HEAD" ? undefined : data);
}

async function handleStatic(req, res, url) {
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
  const target = normalize(join(DIST, pathname));
  if (target !== DIST && !target.startsWith(DIST + sep)) { res.writeHead(403).end(); return; }
  try {
    if ((await stat(target)).isFile()) return await sendFile(res, target, req.method);
  } catch { /* fall through to SPA fallback */ }
  // SPA fallback, like the final /* rewrite in netlify.toml. Missing assets stay 404.
  if (pathname.startsWith("/assets/") || extname(pathname)) { res.writeHead(404).end("Not found"); return; }
  await sendFile(res, join(DIST, "index.html"), req.method);
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const file = FUNCTIONS[url.pathname.replace(/\/$/, "")];
  if (file) return handleApi(req, res, url, file);
  if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405).end(); return; }
  try { await handleStatic(req, res, url); }
  catch (error) { console.error("[static]", error?.message); res.writeHead(500).end(); }
}).listen(PORT, () => console.log(`WanderRoute listening on port ${PORT}`));
