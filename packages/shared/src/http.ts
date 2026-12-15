/** Security headers for every response (S9) and the CSRF check for state-changing requests. */
export const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const BASE_HEADERS: Readonly<Record<string, string>> = {
  "content-security-policy": CSP,
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "x-frame-options": "DENY",
};

export function withSecurityHeaders(response: Response, extra: Record<string, string> = {}): Response {
  const res = new Response(response.body, response);
  for (const [k, v] of Object.entries({ ...BASE_HEADERS, ...extra })) res.headers.set(k, v);
  res.headers.delete("x-powered-by");
  return res;
}

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * CSRF: a state-changing request must come from our own origin. Browsers always send Origin on POST;
 * Sec-Fetch-Site (when present) must be same-origin. Cookies are also SameSite=Lax/Strict.
 */
export function isSameOriginWrite(request: Request): boolean {
  if (SAFE_METHODS.has(request.method)) return true;
  const url = new URL(request.url);
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  return origin === url.origin;
}

export function readCookie(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return undefined;
}

/** __Host- cookies: Secure, Path=/, no Domain. Localhost dev drops Secure-only prefixes, so the name changes there. */
export function cookieName(base: string, secure: boolean): string {
  return secure ? `__Host-${base}` : base;
}

export function setCookie(name: string, value: string, opts: { maxAge: number; secure: boolean; sameSite?: "Lax" | "Strict" }): string {
  return [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", `SameSite=${opts.sameSite ?? "Lax"}`, `Max-Age=${opts.maxAge}`, opts.secure ? "Secure" : ""]
    .filter(Boolean).join("; ");
}

/**
 * One JSON line per security event, for Workers Logs (free, enabled in wrangler config). Never pass personal data:
 * use paths, reasons and hashed keys only.
 */
export function securityEvent(event: "csrf_blocked" | "rate_limited" | "admin_denied" | "stepup_failed" | "login_failed", fields: Record<string, string | number> = {}): void {
  console.warn(JSON.stringify({ security: event, at: new Date().toISOString(), ...fields }));
}

/** Parses a form body; a malformed or truncated body yields an empty form (schemas then reject it) instead of a 500. */
export async function readForm(request: Request): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    return new FormData();
  }
}
