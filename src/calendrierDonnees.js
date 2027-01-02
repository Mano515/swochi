/* ══════════════════════════════════════════════════
   Calendrier : prochains épisodes et sorties de films.

   Séries en cours : tous les épisodes annoncés.
   Séries à voir   : seulement le début d'une saison.
   Films à voir    : sortie en salle et en numérique, dates françaises.
   Les films sortis depuis longtemps ne coûtent aucun appel : la liste
   connaît déjà leur année.
══════════════════════════════════════════════════ */

import { useEffect, useMemo, useRef, useState } from "react";
import { cleMedia, typeDe } from "./filtres";
import { chargerSaison, jourLocal } from "./suiviDonnees";

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
const CLE_CACHE = "swochi_calendrier_v1";
const FRAICHEUR_MS = 12 * 60 * 60 * 1000;
const PARALLELE = 5;

/** Titres dont une date peut encore tomber dans le futur. `entrees` : suivi, pour écarter les séries arrêtées. */
export function titresDuCalendrier(listes, entrees = {}, annee = new Date().getFullYear()) {
  const vus = new Set(), res = [];
  const ajouter = (film, debutSeul) => {
    const cle = cleMedia(film);
    if (vus.has(cle)) return;
    vus.add(cle);
    res.push({ film, debutSeul });
  };
  for (const f of listes.enCours || []) if (typeDe(f) === "tv" && !entrees[cleMedia(f)]?.etat) ajouter(f, false);
  for (const f of listes.dejavu || []) if (typeDe(f) === "tv") ajouter(f, true); // retour d'une série finie
  for (const f of listes.aVoir || []) {
    if (typeDe(f) === "tv") { ajouter(f, true); continue; }
    const a = Number((f.release_date || "").slice(0, 4));
    if (!a || a >= annee - 1) ajouter(f, false); // le numérique suit la salle de quelques mois
  }
  return res;
}

/** Dates françaises d'un film : salle (types 2 et 3) et numérique (type 4). */
export function datesFilm(d) {
  const fr = (d.release_dates?.results || []).find(r => r.iso_3166_1 === "FR")?.release_dates || [];
  const premiere = types => fr.filter(x => types.includes(x.type)).map(x => (x.release_date || "").slice(0, 10)).filter(Boolean).sort()[0];
  const salle = premiere([3]) || premiere([2]);
  const numerique = premiere([4]);
  const res = [];
  if (salle) res.push({ date: salle, genre: "cinema" });
  if (numerique) res.push({ date: numerique, genre: "numerique" });
  if (!res.length && d.release_date) res.push({ date: d.release_date, genre: "sortie" });
  return res;
}

async function lireTmdb(url, signal) {
  for (let essai = 0; ; essai++) {
    const r = await fetch(url, { signal });
    if (r.ok) return r.json();
    if (r.status === 404) return null; // titre retiré de TMDB
    if (r.status !== 429 || essai >= 3) throw new Error(`TMDB ${r.status}`);
    await new Promise(ok => setTimeout(ok, 1500 * (essai + 1)));
  }
}

async function telecharger(film, signal) {
  const type = typeDe(film);
  const base = `https://api.themoviedb.org/3/${type}/${film.id}?api_key=${TMDB_KEY}&language=fr-FR`;
  if (type === "movie") {
    const d = await lireTmdb(`${base}&append_to_response=release_dates`, signal);
    return d ? datesFilm(d) : [];
  }
  const prochain = (await lireTmdb(base, signal))?.next_episode_to_air;
  if (!prochain?.air_date) return [];
  const evt = e => ({ date: e.date, genre: "episode", saison: e.saison, episode: e.episode, nom: e.nom });
  const premier = evt({ date: prochain.air_date, saison: prochain.season_number, episode: prochain.episode_number, nom: prochain.name || `Épisode ${prochain.episode_number}` });
  try {
    const suite = (await chargerSaison(film.id, prochain.season_number)).filter(e => e.date >= prochain.air_date).map(evt);
    return suite.length ? suite : [premier];
  } catch {
    return [premier];
  }
}

let cache = null;
function lireCache() {
  if (cache) return cache;
  try { cache = JSON.parse(localStorage.getItem(CLE_CACHE)) || {}; } catch { cache = {}; }
  return cache;
}

/** Événements à venir, triés par date, à partir des infos déjà connues. */
export function evenementsAVenir(titres, connus, aujourdhui = jourLocal()) {
  const res = [];
  for (const { film, debutSeul } of titres) {
    const cle = cleMedia(film);
    const dates = connus[cle]?.ev || [];
    for (const e of dates) {
      if (e.date < aujourdhui) continue;
      if (debutSeul && e.genre === "episode" && e.episode !== 1) continue;
      res.push({ ...e, cle, film });
    }
  }
  return res.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.film.title.localeCompare(b.film.title, "fr") || (a.episode || 0) - (b.episode || 0)));
}

/** Télécharge ce qui manque ou date de plus de 12 h. Rend le nombre d'échecs. */
export async function chargerCalendrier(titres, signal, surProgres) {
  const connus = lireCache();
  const aLire = titres.filter(({ film }) => !(Date.now() - connus[cleMedia(film)]?.t < FRAICHEUR_MS));
  let suivant = 0, fait = 0, echecs = 0;
  async function ouvrier() {
    while (suivant < aLire.length && !signal?.aborted) {
      const { film } = aLire[suivant++];
      try {
        connus[cleMedia(film)] = { t: Date.now(), ev: await telecharger(film, signal) };
      } catch {
        if (signal?.aborted) return;
        echecs++;
      }
      surProgres?.(++fait, aLire.length);
    }
  }
  await Promise.all(Array.from({ length: PARALLELE }, ouvrier));
  if (aLire.length) {
    // Les titres sortis des listes ne restent pas indéfiniment en cache.
    const utiles = new Set(titres.map(t => cleMedia(t.film)));
    for (const cle of Object.keys(connus)) if (!utiles.has(cle)) delete connus[cle];
    try { localStorage.setItem(CLE_CACHE, JSON.stringify(connus)); } catch { /* plein : reste en mémoire */ }
  }
  return echecs;
}

export function useCalendrier(listes, entrees) {
  const titres = useMemo(() => titresDuCalendrier(listes, entrees), [listes, entrees]);
  const titresRef = useRef(titres);
  titresRef.current = titres;
  const signature = useMemo(() => titres.map(t => cleMedia(t.film)).join(","), [titres]);
  const [version, setVersion] = useState(0);
  const [etat, setEtat] = useState({ fait: 0, total: 0, echecs: 0, enCours: true });
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setEtat({ fait: 0, total: 0, echecs: 0, enCours: true });
    let dernier = 0;
    chargerCalendrier(titresRef.current, ctrl.signal, (fait, total) => {
      if (ctrl.signal.aborted || Date.now() - dernier < 400) return; // pas un rendu par titre
      dernier = Date.now();
      setEtat({ fait, total, echecs: 0, enCours: true });
    }).then(echecs => {
      if (ctrl.signal.aborted) return;
      setEtat({ fait: 0, total: 0, echecs, enCours: false });
      setVersion(n => n + 1);
    });
    return () => ctrl.abort();
  }, [signature, essai]);

  const evenements = useMemo(() => evenementsAVenir(titres, lireCache()), [titres, version]); // eslint-disable-line react-hooks/exhaustive-deps
  return { evenements, etat, reessayer: () => setEssai(n => n + 1) };
}

/** Événements connus sans réseau, pour programmer les notifications. */
export async function evenementsPourNotifications(listes, entrees, signal) {
  const titres = titresDuCalendrier(listes, entrees);
  await chargerCalendrier(titres, signal);
  return evenementsAVenir(titres, lireCache());
}

// ─── Libellés ─────────────────────────────────────────────────────────────────

const GENRES = { cinema: "Au cinéma", numerique: "En numérique", sortie: "Sortie" };

export function libelleEvenement(e) {
  if (e.genre !== "episode") return GENRES[e.genre];
  return `S${e.saison} E${e.episode}${e.nom && !/^(épisode|episode) \d+$/i.test(e.nom) ? ` · ${e.nom}` : ""}`;
}

export function libelleJour(jour, aujourdhui = jourLocal()) {
  const [a, m, j] = jour.split("-").map(Number);
  const demain = (([x, y, z]) => jourLocal(new Date(x, y - 1, z + 1)))(aujourdhui.split("-").map(Number));
  if (jour === aujourdhui) return "Aujourd'hui";
  if (jour === demain) return "Demain";
  const memeAnnee = a === Number(aujourdhui.slice(0, 4));
  const t = new Date(a, m - 1, j).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(memeAnnee ? {} : { year: "numeric" }) });
  return t[0].toUpperCase() + t.slice(1);
}

/** Regroupe les épisodes d'une même série sortis le même jour (saison mise en ligne d'un coup). */
export function grouperParJour(evenements) {
  const jours = new Map();
  for (const e of evenements) {
    if (!jours.has(e.date)) jours.set(e.date, new Map());
    const cle = `${e.cle}|${e.genre}|${e.saison ?? ""}`;
    const lignes = jours.get(e.date);
    if (!lignes.has(cle)) lignes.set(cle, []);
    lignes.get(cle).push(e);
  }
  return [...jours].map(([date, lignes]) => ({
    date,
    lignes: [...lignes.values()].map(l => ({
      ...l[0],
      texte: l.length === 1 ? libelleEvenement(l[0]) : `S${l[0].saison} E${l[0].episode} à E${l[l.length - 1].episode} · ${l.length} épisodes`,
    })),
  }));
}
