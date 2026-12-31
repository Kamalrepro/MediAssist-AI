// Cloudflare Pages Function: forwards /api/* to the backend (set API_ORIGIN in Pages → Settings → Variables).
// Static pages stay free and unlimited; these API calls count toward the Workers free quota (100,000/day).
export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const target = new URL(url.pathname + url.search, env.API_ORIGIN);
  const headers = new Headers(request.headers);
  headers.set("X-Real-IP", request.headers.get("CF-Connecting-IP") || "");
  return fetch(new Request(target, { method: request.method, headers, body: request.body, redirect: "manual" }));
}
