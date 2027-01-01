// Construit une version isolée (demo-swochi, émulateurs uniquement) puis lance Playwright.
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const FIREBASE_TOOLS = "firebase-tools@15.0.0";
const EST_WINDOWS = process.platform === "win32";

function envAvecJavaEn(extra = {}) {
  const existant = process.env.JAVA_TOOL_OPTIONS || "";
  const javaOpts = existant.includes("-Duser.language=")
    ? existant
    : `${existant} -Duser.language=en`.trim();
  return { ...process.env, JAVA_TOOL_OPTIONS: javaOpts, ...extra };
}

function lancer(commande, args, env = process.env) {
  return new Promise(resolve => {
    const enfant = EST_WINDOWS
      ? spawn("cmd.exe", ["/d", "/c", commande, ...args], { stdio: "inherit", env })
      : spawn(commande, args, { stdio: "inherit", env });
    enfant.on("close", code => resolve(code ?? 1));
    enfant.on("error", () => resolve(1));
  });
}

const args = process.argv.slice(2);
const skipBuild = args.includes("--skip-build");
const pwArgs = args.filter(a => a !== "--skip-build");

const buildDir = path.resolve(process.cwd(), "build-e2e");
if (!skipBuild || !fs.existsSync(path.join(buildDir, "index.html"))) {
  console.log("Construction de la version E2E (demo-swochi, emulateurs uniquement)...");
  const envBuild = {
    ...process.env,
    CI: "true",
    BUILD_PATH: "build-e2e",
    REACT_APP_EMULATEURS: "1",
    REACT_APP_FIREBASE_API_KEY: "demo-swochi-key",
    REACT_APP_FIREBASE_AUTH_DOMAIN: "demo-swochi.firebaseapp.com",
    REACT_APP_FIREBASE_PROJECT_ID: "demo-swochi",
    REACT_APP_FIREBASE_STORAGE_BUCKET: "demo-swochi.appspot.com",
    REACT_APP_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
    REACT_APP_FIREBASE_APP_ID: "1:000000000000:web:demoswochi",
    REACT_APP_TMDB_KEY: "demo-tmdb-key",
    REACT_APP_RECAPTCHA_KEY: "",
  };
  const rcBuild = await lancer("npm", ["run", "build"], envBuild);
  if (rcBuild !== 0) process.exit(rcBuild);
}

const cmdPlaywright = ["npx", "playwright", "test", ...pwArgs].join(" ");
const rc = await lancer(
  "npx",
  ["--yes", "--prefer-offline", FIREBASE_TOOLS, "emulators:exec", "--only", "auth,firestore", "--project", "demo-swochi", cmdPlaywright],
  envAvecJavaEn()
);
process.exit(rc);
