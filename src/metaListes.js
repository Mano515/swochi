/* ══════════════════════════════════════════════════
   Filtres de « Mes listes ».

   Les listes ne contiennent ni plateformes, ni réalisateurs, ni durée
   (document Firestore limité à 1 Mo). Ces infos viennent de TMDB, un appel
   par titre, seulement quand on ouvre les filtres, puis restent en cache
   sur l'appareil. Les plateformes changent : on les revérifie chaque semaine.
══════════════════════════════════════════════════ */

import { useEffect, useMemo, useRef, useState } from "react";
import { ANNEE_MAX, ANNEE_MIN, DUREE_MAX, PLATEFORMES, cleMedia, typeDe } from "./filtres";

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
const CLE_CACHE = "swochi_meta_listes_v2";
const FRAICHEUR_MS = 7 * 24 * 60 * 60 * 1000;
const PARALLELE = 5;
const IDS_PLATEFORMES = new Set(PLATEFORMES.map(p => p.id));

export const FILTRES_LISTE_DEFAUT = {
  plateformes: [], realisateurs: [], genres: [],
  annees: [ANNEE_MIN, ANNEE_MAX], noteMin: 0, duree: [0, DUREE_MAX], avis: [],
};

const plageActive = (v, defaut) => v[0] !== defaut[0] || v[1] !== defaut[1];

export function nbFiltresListe(f) {
  const d = FILTRES_LISTE_DEFAUT;
  return f.plateformes.length + f.realisateurs.length + f.genres.length + f.avis.length
    + (plageActive(f.annees, d.annees) ? 1 : 0)
    + (f.noteMin > 0 ? 1 : 0)
    + (plageActive(f.duree, d.duree) ? 1 : 0);
}

/** Ces critères ont besoin des infos TMDB ; les autres sont déjà dans la liste. */
export function filtreSurMeta(f) {
  return f.plateformes.length > 0 || f.realisateurs.length > 0 || plageActive(f.duree, FILTRES_LISTE_DEFAUT.duree);
}

export function genresDe(film, meta) {
  return film.genre_ids?.length ? film.genre_ids : meta?.g || [];
}

/** « OU » à l'intérieur d'un critère, « ET » entre les critères. */
export function correspondListe(film, meta, f) {
  if (f.plateformes.length && !f.plateformes.some(id => meta?.p.includes(id))) return false;
  if (f.realisateurs.length && !f.realisateurs.some(n => meta?.r.includes(n))) return false;
  if (f.genres.length) {
    const g = genresDe(film, meta);
    if (!f.genres.some(id => g.includes(id))) return false;
  }
  if (f.avis.length && !f.avis.includes(film.avis)) return false;
  if (f.noteMin > 0 && !(film.vote_average >= f.noteMin)) return false;
  if (plageActive(f.annees, FILTRES_LISTE_DEFAUT.annees)) {
    const annee = Number((film.release_date || "").slice(0, 4));
    // Borne basse au minimum = « avant », borne haute au maximum = « et après »
    if (!annee || (f.annees[0] > ANNEE_MIN && annee < f.annees[0]) || (f.annees[1] < ANNEE_MAX && annee > f.annees[1])) return false;
  }
  if (plageActive(f.duree, FILTRES_LISTE_DEFAUT.duree)) {
    if (typeDe(film) === "tv" || !meta?.d) return false;
    if (meta.d < f.duree[0] || (f.duree[1] < DUREE_MAX && meta.d > f.duree[1])) return false;
  }
  return true;
}

// Un seul comparateur : localeCompare(…, "fr") en recrée un à chaque appel, très lent sur mille noms.
const ordreAlpha = new Intl.Collator("fr").compare;

/** [valeur, nombre] du plus fréquent au moins fréquent. */
export function compter(films, valeursDe) {
  const n = new Map();
  for (const f of films) for (const v of new Set(valeursDe(f))) n.set(v, (n.get(v) || 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1] || ordreAlpha(String(a[0]), String(b[0])));
}

/** p plateformes (abonnement, France) · r réalisateurs ou créateurs · d durée d'un film · e durée d'un épisode · g genres · t date de lecture */
export function extraireMeta(d, mediaType) {
  const noms = mediaType === "tv"
    ? (d.created_by || []).map(c => c.name)
    : (d.credits?.crew || []).filter(c => c.job === "Director").map(c => c.name);
  return {
    p: [...new Set((d["watch/providers"]?.results?.FR?.flatrate || []).map(x => x.provider_id))].filter(id => IDS_PLATEFORMES.has(id)),
    r: [...new Set(noms.filter(Boolean))].slice(0, 4),
    d: mediaType === "tv" ? 0 : d.runtime || 0,
    ...(mediaType === "tv" ? { e: d.episode_run_time?.[0] || d.last_episode_to_air?.runtime || 0 } : {}),
    g: (d.genres || []).map(g => g.id),
    t: Date.now(),
  };
}

let cache = null;
function lireCache() {
  if (cache) return cache;
  try { localStorage.removeItem("swochi_meta_listes_v1"); } catch { /* sans gravité */ }
  try { cache = JSON.parse(localStorage.getItem(CLE_CACHE)) || {}; } catch { cache = {}; }
  return cache;
}
function ecrireCache() {
  try { localStorage.setItem(CLE_CACHE, JSON.stringify(cache)); } catch { /* plein : le cache reste en mémoire */ }
}

async function telecharger(film, signal) {
  const type = typeDe(film);
  const url = `https://api.themoviedb.org/3/${type}/${film.id}?api_key=${TMDB_KEY}&language=fr-FR&append_to_response=${type === "tv" ? "" : "credits,"}watch/providers`;
  for (let essai = 0; ; essai++) {
    const r = await fetch(url, { signal });
    if (r.ok) return extraireMeta(await r.json(), type);
    if (r.status === 404) return { p: [], r: [], d: 0, g: [], t: Date.now() }; // titre retiré de TMDB
    if (r.status !== 429 || essai >= 3) throw new Error(`TMDB ${r.status}`);
    await new Promise(ok => setTimeout(ok, 1500 * (essai + 1)));
  }
}

/** Complète les infos des titres tant que `actif` est vrai. */
export function useMetaListes(films, actif) {
  const [metas, setMetas] = useState(() => ({ ...lireCache() }));
  const [etat, setEtat] = useState({ fait: 0, total: 0, echecs: 0, enCours: false });
  const [essai, setEssai] = useState(0);
  const filmsRef = useRef(films);
  filmsRef.current = films;
  const signature = useMemo(() => films.map(cleMedia).join(","), [films]);

  useEffect(() => {
    if (!actif) return undefined;
    const connus = lireCache();
    const aLire = filmsRef.current.filter(f => !(Date.now() - connus[cleMedia(f)]?.t < FRAICHEUR_MS));
    if (aLire.length === 0) { setEtat({ fait: 0, total: 0, echecs: 0, enCours: false }); return undefined; }

    const ctrl = new AbortController();
    const total = aLire.length;
    let suivant = 0, fait = 0, echecs = 0;
    const publier = enCours => { setMetas({ ...connus }); setEtat({ fait, total, echecs, enCours }); };
    const minuteur = setInterval(() => publier(true), 500); // pas un rendu par titre
    setEtat({ fait, total, echecs, enCours: true });

    async function ouvrier() {
      while (suivant < total && !ctrl.signal.aborted) {
        const film = aLire[suivant++];
        try {
          connus[cleMedia(film)] = await telecharger(film, ctrl.signal);
        } catch {
          if (ctrl.signal.aborted) return;
          echecs++;
        }
        fait++;
        if (fait % 100 === 0) ecrireCache();
      }
    }
    Promise.all(Array.from({ length: PARALLELE }, ouvrier)).then(() => {
      if (ctrl.signal.aborted) return;
      clearInterval(minuteur);
      ecrireCache();
      publier(false);
    });
    return () => { ctrl.abort(); clearInterval(minuteur); ecrireCache(); };
  }, [signature, actif, essai]);

  return { metas, etat, reessayer: () => setEssai(n => n + 1) };
}
