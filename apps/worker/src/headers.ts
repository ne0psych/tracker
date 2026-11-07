/** Security headers applied to every response (guide §12). */

export function securityHeaders(res: Response): Response {
  const out = new Response(res.body, res);
  out.headers.set(
    "Content-Security-Policy",
    [
      "default-src 'self'",
      // 'wasm-unsafe-eval' allows WebAssembly compilation only (hash-wasm's
      // Argon2id) — it does NOT allow eval/Function, scripts stay 'self'.
      "script-src 'self' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline'", // inline style attrs for dynamic widths (CSP: scripts stay strict)
      "img-src 'self' blob:",
      "font-src 'self'",
      "connect-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  );
  out.headers.set("X-Frame-Options", "DENY");
  out.headers.set("X-Content-Type-Options", "nosniff");
  out.headers.set("Referrer-Policy", "no-referrer");
  out.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  out.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  if (!out.headers.has("Cache-Control")) {
    out.headers.set("Cache-Control", "no-store");
  }
  return out;
}
