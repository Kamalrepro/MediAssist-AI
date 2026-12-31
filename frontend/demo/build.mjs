// Builds the self-contained demo (demo-dist/) from the same screens, swapping the API and navigation adapters.
import { build } from "esbuild";
import { execSync } from "node:child_process";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "demo-dist");
mkdirSync(out, { recursive: true });
const alias = { "@/lib/nav": path.join(root, "demo/nav.tsx"), "@/lib/client": path.join(root, "demo/client.ts") };
await build({
  entryPoints: [path.join(root, "demo/main.tsx")], bundle: true, outfile: path.join(out, "app.js"), format: "esm", target: "es2020",
  jsx: "automatic", minify: true, sourcemap: false, legalComments: "none",
  define: { "process.env.NODE_ENV": '"production"', "process.env.NEXT_PUBLIC_API_BASE": '""' },
  plugins: [{ name: "alias", setup(b) {
    b.onResolve({ filter: /^@\// }, (a) => {
      if (alias[a.path]) return { path: alias[a.path] };
      const base = path.join(root, a.path.slice(2));
      for (const ext of [".tsx", ".ts", "/index.tsx", "/index.ts", ""]) { try { execSync(`test -f "${base + ext}"`); return { path: base + ext }; } catch {} }
      return { path: base };
    });
  } }],
});
execSync(`npx tailwindcss -i app/globals.css -o demo-dist/app.css --minify`, { cwd: root, stdio: "inherit" });
copyFileSync(path.join(root, "e2e/fixtures/sample-prescription.png"), path.join(out, "sample-prescription.png"));
copyFileSync(path.join(root, "e2e/fixtures/sample-lab-report.pdf"), path.join(out, "sample-lab-report.pdf"));
copyFileSync(path.join(root, "node_modules/pdfjs-dist/build/pdf.worker.min.js"), path.join(out, "pdf.worker.min.js"));
writeFileSync(path.join(out, "index.html"), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MediAssist AI demo</title>
<meta name="claude:search" content="A working demo of MediAssist AI, an app that reads a prescription photo, asks the person to confirm what was read, then explains each medicine in plain language with next steps and urgency. It also reads PDF lab reports. It includes doctor search on a map, appointment records, reminders and privacy controls. Clean teal healthcare design, like a patient portal or health app. Uses sample data only.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Literata:opsz,wght@7..72,600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css">
<link rel="stylesheet" href="app.css">
<style>#boot{font:16px/1.5 Inter,system-ui,sans-serif;color:#4a5d66;padding:48px 16px;text-align:center}</style>
</head>
<body>
<div id="root"><p id="boot">Loading MediAssist AI demo…</p></div>
<script type="module" src="app.js"></script>
</body>
</html>
`);
console.log("demo built ->", out);
