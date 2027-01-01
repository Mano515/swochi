// Scripts cross-plateforme (Windows + Linux CI) sans dépendance supplémentaire.
import { spawn } from "node:child_process";

const FIREBASE_TOOLS = "firebase-tools@15.0.0";
const EST_WINDOWS = process.platform === "win32";

function envAvecJavaEn(extra = {}) {
  const existant = process.env.JAVA_TOOL_OPTIONS || "";
  const javaOpts = existant.includes("-Duser.language=")
    ? existant
    : `${existant} -Duser.language=en`.trim();
  return { ...process.env, JAVA_TOOL_OPTIONS: javaOpts, ...extra };
}

function lancer(nom, commande, args, options = {}) {
  return new Promise(resolve => {
    const debut = Date.now();
    const stdio = options.capture ? ["ignore", "pipe", "pipe"] : "inherit";
    const env = options.env || process.env;
    const enfant = EST_WINDOWS
      ? spawn("cmd.exe", ["/d", "/c", commande, ...args], { stdio, env })
      : spawn(commande, args, { stdio, env });
    let sortie = "";
    if (options.capture) {
      enfant.stdout.on("data", d => { sortie += d; });
      enfant.stderr.on("data", d => { sortie += d; });
    }
    enfant.on("close", code => {
      resolve({ nom, code: code ?? 1, duree: ((Date.now() - debut) / 1000).toFixed(1), sortie });
    });
    enfant.on("error", err => {
      resolve({ nom, code: 1, duree: ((Date.now() - debut) / 1000).toFixed(1), sortie: String(err) });
    });
  });
}

async function executerEtape(etapes) {
  const resultats = await Promise.all(etapes.map(e => e()));
  for (const r of resultats) {
    const etat = r.code === 0 ? "OK" : "ECHEC";
    console.log(`\n=== ${r.nom} : ${etat} (${r.duree}s) ===`);
    if (r.sortie && (r.code !== 0 || process.env.VERBOSE)) {
      process.stdout.write(r.sortie);
    }
  }
  return resultats.every(r => r.code === 0);
}

const mode = process.argv[2] || "verifier";

if (mode === "regles") {
  const r = await lancer(
    "regles",
    "npx",
    ["--yes", "--prefer-offline", FIREBASE_TOOLS, "emulators:exec", "--only", "firestore", "--project", "demo-swochi", "node tests-regles/regles.test.mjs"],
    { env: envAvecJavaEn() }
  );
  process.exit(r.code);
}

if (mode === "emulateurs") {
  const r = await lancer(
    "emulateurs",
    "npx",
    ["--yes", "--prefer-offline", FIREBASE_TOOLS, "emulators:start", "--only", "auth,firestore", "--project", "demo-swochi"],
    { env: envAvecJavaEn() }
  );
  process.exit(r.code);
}

if (mode === "verifier") {
  // Phase 1 : lint et règles Firestore en parallèle (indépendants)
  const ok1 = await executerEtape([
    () => lancer("lint", "npm", ["run", "lint"], { capture: true }),
    () => lancer("test:regles", "npm", ["run", "test:regles"], { capture: true }),
  ]);
  if (!ok1) process.exit(1);

  // Phase 2 : tests unitaires (maxWorkers=2 évite la contention CPU et les faux timeouts sous Windows)
  const ok2 = await executerEtape([
    () => lancer("test", "npm", ["test", "--", "--watchAll=false", "--maxWorkers=2"], { env: { ...process.env, CI: "true" }, capture: true }),
  ]);
  if (!ok2) process.exit(1);

  // Phase 3 : build de production
  const ok3 = await executerEtape([
    () => lancer("build", "npm", ["run", "build"], { env: { ...process.env, CI: "true" }, capture: true }),
  ]);
  process.exit(ok3 ? 0 : 1);
}

console.error(`Mode inconnu : ${mode}`);
process.exit(1);
