const SECURITY_HEADERS = {
  "content-type": "text/plain; charset=utf-8",
  "content-security-policy": "default-src 'none'; frame-ancestors 'none'",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
};

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/health") {
      return new Response("OK", { headers: { ...SECURITY_HEADERS, "cache-control": "no-store" } });
    }
    return new Response("Not found", { status: 404, headers: SECURITY_HEADERS });
  },
};
