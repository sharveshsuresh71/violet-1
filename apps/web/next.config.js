// Same-origin proxy so the httpOnly session cookie works without CORS. API URL is server-side config only.
// Strip trailing slashes: API_URL="https://x.onrender.com/" would otherwise rewrite to "//api/v1/..." and 404.
const API = (process.env.API_URL || "http://localhost:8000").trim().replace(/\/+$/, "");
const dev = process.env.NODE_ENV !== "production";
if (process.env.NODE_ENV === "production" && !process.env.API_URL) {
  console.warn("[violet] API_URL is not set. /api/v1 will proxy to localhost and every request will fail with 502. Set API_URL to the API origin.");
}

// Security headers for every page. Next injects small inline bootstrap scripts, so script-src needs 'unsafe-inline'
// (a per-request nonce via middleware is the next hardening step). Everything else is locked to this origin.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'${dev ? " 'unsafe-eval'" : ""}`,   // wasm: meshopt decoder for the husky GLB,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",            // data: is used for the cached husky avatar stills
  "font-src 'self' data:",
  "connect-src 'self' blob: data:",       // GLB textures are decoded from blob: URLs
  "media-src 'self' blob:",                // voice playback
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

// The /motion page is a static showcase: it loads its own three.js and four CDN videos. It gets its own
// policy; every other page keeps the strict one above.
const motionCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' https://pub-86dc5b5484314368ac5436a674b0d919.r2.dev",
  "connect-src 'self'",
  "font-src 'self' data:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const sharedHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), payment=(), microphone=(self)" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  ...(dev ? [] : [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]),
];
const headers = [{ key: "Content-Security-Policy", value: csp }, ...sharedHeaders];
const motionHeaders = [{ key: "Content-Security-Policy", value: motionCsp }, ...sharedHeaders];

module.exports = {
  output: "standalone",
  poweredByHeader: false,
  // Everything except /motion gets the strict policy; /motion gets its own.
  async headers() { return [
    { source: "/((?!motion(?:/|$)).*)", headers },
    { source: "/motion", headers: motionHeaders },
    { source: "/motion/:path*", headers: motionHeaders },
  ]; },
  async rewrites() { return [
    { source: "/api/health", destination: `${API}/health` },
    { source: "/api/v1/:path*", destination: `${API}/api/v1/:path*` },
  ]; },
};
