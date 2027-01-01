// Petit serveur statique pour la version E2E (build-e2e/), avec repli SPA.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const DOSSIER = path.resolve(process.cwd(), "build-e2e");
const PORT = Number(process.env.E2E_PORT || 4173);

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js":   "application/javascript; charset=utf-8",
  ".css":  "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg":  "image/svg+xml",
  ".png":  "image/png",
  ".ico":  "image/x-icon",
  ".woff2": "font/woff2",
  ".woff":  "font/woff",
  ".txt":   "text/plain; charset=utf-8",
};

const serveur = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  let cible = path.join(DOSSIER, urlPath === "/" ? "index.html" : urlPath);
  if (!cible.startsWith(DOSSIER) || !fs.existsSync(cible) || fs.statSync(cible).isDirectory()) {
    cible = path.join(DOSSIER, "index.html");
  }
  const ext = path.extname(cible).toLowerCase();
  res.writeHead(200, { "Content-Type": TYPES[ext] || "application/octet-stream" });
  fs.createReadStream(cible).pipe(res);
});

serveur.listen(PORT, "127.0.0.1", () => {
  console.log(`Serveur E2E pret sur http://127.0.0.1:${PORT}`);
});
