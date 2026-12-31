/* Bilan d'une année : les chiffres, puis une image à partager (1080 × 1350). */

import { formaterTemps } from "./journalDonnees";

/** `vues` : visionnages datés ; `metas` : durées ; `genres` : [{ id, name }]. */
export function bilanAnnee(vues, metas, genres, annee) {
  const retenues = vues.filter(v => v.date.startsWith(`${annee}-`));
  const parTitre = new Map(), parGenre = new Map(), parMois = new Map(), parSoir = new Map();
  let minutes = 0, films = 0, episodes = 0;
  const plus = (m, k, n) => m.set(k, (m.get(k) || 0) + n);
  for (const v of retenues) {
    const serie = v.saison !== undefined;
    const duree = (serie ? metas[v.cle]?.e : metas[v.cle]?.d) || 0;
    minutes += duree;
    if (serie) { episodes++; plus(parSoir, v.date, 1); } else films++;
    const t = parTitre.get(v.cle) || { cle: v.cle, film: v.film, serie, n: 0, minutes: 0 };
    t.n++; t.minutes += duree;
    parTitre.set(v.cle, t);
    plus(parMois, v.date.slice(5, 7), duree || 1);
  }
  for (const t of parTitre.values()) for (const g of t.film.genre_ids?.length ? t.film.genre_ids : metas[t.cle]?.g || []) plus(parGenre, g, 1);
  const premier = m => [...m.entries()].sort((a, b) => b[1] - a[1])[0];
  const titres = [...parTitre.values()];
  const rangAvis = { adore: 2, aime: 1 };
  const series = titres.filter(t => t.serie).sort((a, b) => b.n - a.n);
  const coups = titres.filter(t => !t.serie).sort((a, b) => (rangAvis[b.film.avis] || 0) - (rangAvis[a.film.avis] || 0) || (b.film.vote_average || 0) - (a.film.vote_average || 0));
  // Trois affiches : jusqu'à deux séries, puis des films, puis ce qui reste.
  const affiches = [...new Set([...series.slice(0, 2), ...coups.slice(0, 3), ...series.slice(2)])].filter(t => t.film.poster_path).slice(0, 3);
  const genre = premier(parGenre), mois = premier(parMois), soir = premier(parSoir);
  return {
    annee, minutes, films, episodes, nbSeries: series.length, affiches,
    genre: genre ? genres.find(g => g.id === genre[0])?.name || null : null,
    mois: mois ? new Date(annee, Number(mois[0]) - 1, 1).toLocaleDateString("fr-FR", { month: "long" }) : null,
    marathon: soir && soir[1] > 1 ? { n: soir[1], jour: soir[0] } : null,
  };
}

const chargerAffiche = chemin => new Promise(ok => {
  const img = new Image();
  img.crossOrigin = "anonymous"; // sinon l'image finale ne peut plus être exportée
  img.onload = () => ok(img);
  img.onerror = () => ok(null);
  // Adresse distincte : une copie en cache sans CORS serait refusée.
  img.src = `https://image.tmdb.org/t/p/w500${chemin}?bilan`;
});

export async function dessinerBilan(b) {
  const L = 1080, H = 1350, MARGE = 72;
  const toile = Object.assign(document.createElement("canvas"), { width: L, height: H });
  const c = toile.getContext("2d");
  await Promise.all([400, 800].map(g => document.fonts?.load(`${g} 40px Manrope`).catch(() => {})));
  const images = await Promise.all(b.affiches.map(a => chargerAffiche(a.film.poster_path)));

  const fond = c.createLinearGradient(0, 0, L, H);
  fond.addColorStop(0, "#1d2b57"); fond.addColorStop(0.55, "#15181d"); fond.addColorStop(1, "#15181d");
  c.fillStyle = fond; c.fillRect(0, 0, L, H);

  const ecrire = (texte, x, y, taille, { gras = 800, couleur = "#fff", max = L - 2 * MARGE } = {}) => {
    c.fillStyle = couleur;
    c.font = `${gras} ${taille}px Manrope, sans-serif`;
    let t = texte;
    while (t.length > 1 && c.measureText(t).width > max) t = `${t.replace(/…$/, "").slice(0, -1).trimEnd()}…`;
    c.fillText(t, x, y);
  };
  const s = n => (n > 1 ? "s" : "");

  ecrire("SWOCHI", MARGE, 112, 34, { couleur: "#8fb0ff" });
  ecrire(`Mon année ${b.annee}`, MARGE, 200, 76);
  ecrire(formaterTemps(b.minutes), MARGE, 340, 124);
  ecrire([b.films && `${b.films} film${s(b.films)}`, b.episodes && `${b.episodes} épisode${s(b.episodes)} de ${b.nbSeries} série${s(b.nbSeries)}`].filter(Boolean).join(" et "),
    MARGE, 404, 38, { gras: 400 });

  const larg = 296, haut = 444, ecart = 24, y0 = 470;
  b.affiches.forEach((a, i) => {
    const x = MARGE + i * (larg + ecart);
    c.save();
    c.beginPath(); c.roundRect(x, y0, larg, haut, 22); c.clip();
    c.fillStyle = "#2a2f3a"; c.fillRect(x, y0, larg, haut);
    if (images[i]) c.drawImage(images[i], x, y0, larg, haut);
    c.restore();
    ecrire(a.film.title, x, y0 + haut + 46, 29, { max: larg });
    ecrire(a.serie ? `${a.n} épisode${s(a.n)}` : "Film", x, y0 + haut + 84, 27, { gras: 400, max: larg });
  });

  const faits = [
    b.genre && ["Genre favori", b.genre],
    b.mois && ["Mois le plus actif", b.mois[0].toUpperCase() + b.mois.slice(1)],
    b.marathon && ["Plus gros marathon", `${b.marathon.n} épisodes en un jour`],
  ].filter(Boolean);
  faits.forEach(([nom, valeur], i) => {
    const y = 1086 + i * 62;
    ecrire(nom, MARGE, y, 32, { gras: 400, max: 340 });
    ecrire(valeur, MARGE + 360, y, 34, { max: L - 2 * MARGE - 360 });
  });
  ecrire("swochi.vercel.app", MARGE, H - 62, 30, { couleur: "#8fb0ff" });
  // Pas toBlob() : dans la WebView il attend des moments libres, jusqu'à 13 s sur un S23.
  const octets = atob(toile.toDataURL("image/jpeg", 0.92).split(",")[1]);
  return new Blob([Uint8Array.from(octets, o => o.charCodeAt(0))], { type: "image/jpeg" });
}

