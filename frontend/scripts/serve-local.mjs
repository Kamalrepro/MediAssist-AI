// Serves the static export (out/) and proxies /api to the backend — the same shape as the Vercel rewrite.
// Usage: node scripts/serve-local.mjs [port] [backend]   (defaults 3000, http://127.0.0.1:8000)
import { createReadStream, existsSync, statSync } from "node:fs";
import http from "node:http";
import { extname, join, normalize } from "node:path";

const port = Number(process.argv[2] || 3000);
const backend = new URL(process.argv[3] || "http://127.0.0.1:8000");
const root = join(process.cwd(), "out");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webmanifest": "application/manifest+json", ".txt": "text/plain", ".ico": "image/x-icon" };

http.createServer((req, res) => {
  if (req.url.startsWith("/api/")) {
    const p = http.request({ host: backend.hostname, port: backend.port, path: req.url, method: req.method, headers: { ...req.headers, host: backend.host, "x-forwarded-for": req.socket.remoteAddress } }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
    p.on("error", () => { res.writeHead(502); res.end("backend unavailable"); });
    req.pipe(p);
    return;
  }
  const path = normalize(decodeURIComponent(req.url.split("?")[0])).replace(/^(\.\.[/\\])+/, "");
  let file = join(root, path);
  if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
  if (!existsSync(file)) file = join(root, "404.html");
  res.writeHead(existsSync(file) ? (file.endsWith("404.html") ? 404 : 200) : 404, { "content-type": types[extname(file)] || "application/octet-stream" });
  createReadStream(file).pipe(res);
}).listen(port, () => console.log(`serving out/ on http://localhost:${port}, API -> ${backend.href}`));
