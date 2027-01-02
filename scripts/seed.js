/* Remplit l'émulateur avec trois comptes : vide, moyen (200 titres), gros (6 000 titres, 80 séries en cours).

     npm run emulateurs      dans un premier terminal
     node scripts/seed.js    dans un second

   Mots de passe tirés au hasard et affichés à la fin. Ne peut pas viser la vraie base :
   le projet est « demo- » et les adresses des émulateurs sont imposées. */

process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8181";
process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";

const { randomBytes } = require("node:crypto");
const admin = require("firebase-admin");

admin.initializeApp({ projectId: "demo-swochi" });
const db = admin.firestore();

const film = i => ({ id: 100000 + i, title: `Film d'essai ${i}`, poster_path: null, release_date: String(1960 + (i % 65)), vote_average: (i % 100) / 10 });
const serie = i => ({ ...film(i), id: 200000 + i, title: `Série d'essai ${i}`, mediaType: "tv" });
const suite = (n, f) => Array.from({ length: n }, (_, i) => f(i + 1));

const COMPTES = [
  { pseudo: "essai_vide", films: 0, series: 0 },
  { pseudo: "essai_moyen", films: 190, series: 10 },
  { pseudo: "essai_gros", films: 5920, series: 80 },
];

async function creer({ pseudo, films, series }) {
  const email = `${pseudo}@demo.test`, password = randomBytes(9).toString("base64url");
  await admin.auth().getUserByEmail(email).then(u => admin.auth().deleteUser(u.uid)).catch(() => {});
  const { uid } = await admin.auth().createUser({ email, password });
  const tous = suite(films, film), moitie = Math.floor(films / 2);
  const listes = { aVoir: tous.slice(0, moitie), dejavu: tous.slice(moitie), enCours: suite(series, serie), pasInteresse: [] };
  await db.doc(`usernames/${pseudo}`).set({ uid });
  await db.doc(`users/${uid}`).set({ username: pseudo, amis: [], listes });
  await db.doc(`partage/${uid}`).set({ aVoir: listes.aVoir.slice(-3000) });
  for (const s of listes.enCours) {
    await db.doc(`users/${uid}/suivi/tv_${s.id}`).set({ id: s.id, type: "tv", vus: { 1: { 1: "2026-01-01" } }, maj: Date.now() });
  }
  console.log(`${email}  ${password}  (${films + series} titres)`);
}

(async () => { for (const c of COMPTES) await creer(c); })()
  .catch(e => { console.error("Émulateurs injoignables ? Lance d'abord « npm run emulateurs ».", e.message); process.exitCode = 1; });
