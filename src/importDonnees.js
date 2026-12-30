/* ══════════════════════════════════════════════════
   Import : retrouver chaque titre sur TMDB, puis fusionner.

   La fusion n'efface jamais rien : un épisode déjà coché garde sa date, un
   avis déjà donné reste, un titre déjà classé ne bouge que s'il a été vu
   depuis (À voir ou Ignorés, vers Déjà vu ou En cours).
══════════════════════════════════════════════════ */

import { cleMedia } from "./filtres";
import { ajouterVus, chargerSaison, etatSerie, fusionnerExtras } from "./suiviDonnees";

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
const PARALLELE = 5;

export async function tmdb(chemin, params = "", signal) {
  for (let essai = 0; ; essai++) {
    const r = await fetch(`https://api.themoviedb.org/3/${chemin}?api_key=${TMDB_KEY}${params}`, { signal });
    if (r.ok) return r.json();
    if (r.status === 404) return null;
    if (r.status !== 429 || essai >= 4) throw new Error(`TMDB ${r.status}`);
    await new Promise(ok => setTimeout(ok, 1500 * (essai + 1)));
  }
}

const simplifier = t => (t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, "");

/** Meilleur résultat de recherche, ou null plutôt qu'un titre au hasard. */
export function choisirResultat(resultats, titre, annee) {
  const cible = simplifier(titre);
  const anneeDe = r => Number((r.release_date || r.first_air_date || "").slice(0, 4)) || null;
  const memeTitre = r => [r.title, r.name, r.original_title, r.original_name].some(t => t && simplifier(t) === cible);
  const proche = r => annee && anneeDe(r) && Math.abs(anneeDe(r) - annee) <= 1;
  return resultats.find(r => memeTitre(r) && annee && anneeDe(r) === annee)
    || resultats.find(r => memeTitre(r) && (!annee || proche(r)))
    || (annee ? resultats.slice(0, 3).find(r => anneeDe(r) === annee) : null)
    || null;
}

async function trouverId(t, signal) {
  if (t.ids.tmdb) return t.ids.tmdb;
  const champ = t.type === "tv" ? "tv_results" : "movie_results";
  for (const source of t.type === "tv" ? ["tvdb", "imdb"] : ["imdb"]) {
    if (!t.ids[source]) continue;
    const r = await tmdb(`find/${t.ids[source]}`, `&external_source=${source}_id`, signal);
    if (r?.[champ]?.[0]) return r[champ][0].id;
  }
  if (!t.titre) return null;
  // Les exports portent le titre anglais ou original ; TV Time ajoute parfois « (2019) ».
  const suffixe = t.titre.match(/^(.*?)\s*\((\d{4})\)$/);
  const titre = suffixe ? suffixe[1] : t.titre;
  const annee = t.annee || (suffixe ? Number(suffixe[2]) : null);
  const params = `&language=en-US&query=${encodeURIComponent(titre)}`;
  const parAnnee = annee ? `&${t.type === "tv" ? "first_air_date_year" : "year"}=${annee}` : "";
  let choix = choisirResultat((await tmdb(`search/${t.type}`, params + parAnnee, signal))?.results || [], titre, annee);
  if (!choix && parAnnee) choix = choisirResultat((await tmdb(`search/${t.type}`, params, signal))?.results || [], titre, annee);
  return choix?.id || null;
}

/** Fait correspondre les numéros d'une saison importée à ceux de TMDB. */
export function alignerEpisodes(importes, saisonTmdb) {
  const numeros = new Set(saisonTmdb.map(e => e.episode));
  const trouves = importes.filter(e => numeros.has(e.episode));
  if (trouves.length === importes.length) return { episodes: importes, perdus: 0 };
  // TMDB numérote parfois en continu (One Piece S3 commence à 78) : le rang dans la saison fait foi.
  if (trouves.length === 0 && importes.every(e => e.episode <= saisonTmdb.length)) {
    return { episodes: importes.map(e => ({ ...e, episode: saisonTmdb[e.episode - 1].episode })), perdus: 0 };
  }
  return { episodes: trouves, perdus: importes.length - trouves.length };
}

async function resoudreTitre(t, signal) {
  const id = await trouverId(t, signal);
  const d = id && await tmdb(`${t.type}/${id}`, "&language=fr-FR", signal);
  if (!d) return null;
  const film = {
    id: d.id,
    title: d.title || d.name || t.titre,
    poster_path: d.poster_path || null,
    release_date: d.release_date || d.first_air_date || "",
    vote_average: d.vote_average || 0,
    genre_ids: (d.genres || []).map(g => g.id),
    ...(t.type === "tv" ? { mediaType: "tv" } : {}),
  };
  if (t.type === "movie") return { ...t, film };

  const parSaison = new Map();
  for (const e of t.episodes) parSaison.set(e.saison, [...(parSaison.get(e.saison) || []), e]);
  const episodes = [];
  let perdus = 0;
  for (const [saison, liste] of parSaison) {
    if (!(d.seasons || []).some(s => s.season_number === saison)) { perdus += liste.length; continue; }
    const r = alignerEpisodes(liste, await chargerSaison(d.id, saison));
    episodes.push(...r.episodes);
    perdus += r.perdus;
  }
  let terminee = false;
  if (episodes.length) {
    const details = {
      saisonsListe: (d.seasons || []).map(s => ({ numero: s.season_number, nbEpisodes: s.episode_count || 0 })).sort((a, b) => a.numero - b.numero),
      dernierDiffuse: d.last_episode_to_air ? { saison: d.last_episode_to_air.season_number, episode: d.last_episode_to_air.episode_number } : null,
      finie: d.status === "Ended" || d.status === "Canceled",
    };
    terminee = (await etatSerie(d.id, details, ajouterVus({}, episodes, ""))).statut === "terminee";
  }
  return { ...t, film, episodes, perdus, terminee };
}

/** Rend { trouves, introuvables, echecs }. */
export async function resoudreTitres(titres, signal, surProgres) {
  const trouves = [], introuvables = [], echecs = [];
  let suivant = 0, fait = 0;
  async function ouvrier() {
    while (suivant < titres.length && !signal?.aborted) {
      const t = titres[suivant++];
      try {
        const r = await resoudreTitre(t, signal);
        (r ? trouves : introuvables).push(r || t);
      } catch {
        if (signal?.aborted) return;
        echecs.push(t);
      }
      surProgres?.(++fait, titres.length);
    }
  }
  await Promise.all(Array.from({ length: PARALLELE }, ouvrier));
  return { trouves, introuvables, echecs };
}

export function avisDepuisNote(note) {
  if (!note) return null;
  return note >= 9 ? "adore" : note >= 7 ? "aime" : note >= 5 ? "bof" : "deteste";
}

export function resumer(trouves) {
  const series = trouves.filter(t => t.type === "tv" && t.episodes.length);
  return {
    films: trouves.filter(t => t.type === "movie" && t.vu).length,
    series: series.length,
    episodes: series.reduce((n, t) => n + t.episodes.length, 0),
    aVoir: trouves.filter(t => t.aVoir).length,
    perdus: trouves.reduce((n, t) => n + (t.perdus || 0), 0),
  };
}

/** Nouvelles listes et entrées de suivi modifiées, sans rien écrire. */
export function fusionnerImport(listes, entrees, trouves, maintenant = Date.now()) {
  const place = new Map();
  for (const l of Object.keys(listes)) for (const f of listes[l]) place.set(cleMedia(f), { liste: l, film: f });
  const suivi = {};

  for (const t of trouves) {
    const cle = cleMedia(t.film);
    const avant = place.get(cle);
    const vu = t.type === "movie" ? t.vu : t.episodes.length > 0;
    let liste = avant?.liste;
    if (vu && (!liste || liste === "aVoir" || liste === "pasInteresse")) liste = t.type === "movie" || t.terminee ? "dejavu" : "enCours";
    if (!liste && t.aVoir) liste = "aVoir";
    if (!liste) liste = t.liste; // sauvegarde Swochi : même rangement
    if (!liste) continue; // une note seule ne classe pas le titre

    const film = { ...(avant?.film || t.film) };
    const avis = avisDepuisNote(t.note);
    if (avis && !film.avis && (liste === "dejavu" || liste === "enCours")) film.avis = avis;
    if (!film.genre_ids?.length && t.film.genre_ids?.length) film.genre_ids = t.film.genre_ids;
    if (avant && avant.liste !== liste) place.delete(cle); // rangé en dernier dans sa nouvelle liste
    place.set(cle, { liste, film });

    const e = suivi[cle] || entrees[cle];
    const base = { id: t.film.id, type: t.type, ...e, maj: Math.max(maintenant, (entrees[cle]?.maj || 0) + 1), attente: true };
    if (t.type === "tv" && t.episodes.length) {
      let vus = e?.vus || {};
      for (const x of t.episodes) vus = ajouterVus(vus, [x], x.date);
      if (JSON.stringify(vus) !== JSON.stringify(e?.vus || {})) suivi[cle] = { ...base, vus };
    } else if (t.type === "movie" && t.date && !e?.vuLe) {
      suivi[cle] = { ...base, vuLe: t.date };
    }
    if (t.extras) { // avis et revisionnages d'une sauvegarde Swochi
      const avantExtras = suivi[cle] || e || {};
      const extras = fusionnerExtras(avantExtras, t.extras);
      if (Object.keys(extras).some(k => JSON.stringify(extras[k]) !== JSON.stringify(avantExtras[k]))) suivi[cle] = { ...base, ...suivi[cle], ...extras };
    }
  }

  const res = Object.fromEntries(Object.keys(listes).map(l => [l, []]));
  for (const { liste, film } of place.values()) res[liste].push(film);
  return { listes: res, suivi };
}

// ─── Sauvegarde Swochi ────────────────────────────────────────────────────────

export function creerSauvegarde(username, listes, entrees, perso = []) {
  const suivi = Object.fromEntries(Object.entries(entrees).map(([cle, { attente, ...e }]) => [cle, e]));
  return { swochi: 1, date: new Date().toISOString(), pseudo: username, listes, suivi, listesPerso: perso.map(({ nom, titres }) => ({ nom, titres })) };
}

/** Une sauvegarde Swochi passe par la même fusion, sans appel à TMDB. */
export function titresDeSauvegarde(s) {
  const res = [], vus = new Set();
  for (const [liste, films] of Object.entries(s.listes || {})) {
    for (const film of Array.isArray(films) ? films : []) {
      if (!film?.id) continue;
      const cle = cleMedia(film), e = s.suivi?.[cle];
      vus.add(cle);
      const type = film.mediaType === "tv" ? "tv" : "movie";
      const episodes = Object.entries(e?.vus || {}).flatMap(([saison, eps]) => Object.entries(eps).map(([ep, date]) => ({ saison: Number(saison), episode: Number(ep), date })));
      res.push({ type, titre: film.title, film, liste, vu: liste === "dejavu", aVoir: liste === "aVoir", date: e?.vuLe || "", note: null, ids: {}, terminee: liste === "dejavu", ...(type === "tv" ? { episodes } : {}), extras: e && (e.notes || e.revus || e.revusLe) ? { notes: e.notes, revus: e.revus, revusLe: e.revusLe } : null });
    }
  }
  return res;
}
