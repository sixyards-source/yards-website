export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    if (pathname === "/health") {
      return new Response("OK", { headers: { "content-type": "text/plain" } });
    }
    return new Response("Not found", { status: 404 });
  },
};
