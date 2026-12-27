/* ══════════════════════════════════════════════════
   Galerie d'images d'un film ou d'une série (TMDB)
   Charge les photos de scènes (backdrops) et affiches
   alternatives en cache pour la navigation tap
   gauche/droite sur la carte de découverte.
══════════════════════════════════════════════════ */

import { cleMedia, typeDe } from "./filtres";

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
const TMDB_IMG = "https://image.tmdb.org/t/p/w780";
const MAX_IMAGES = 5;

const cacheImages = new Map();
const enCours = new Map();

/** Images déjà disponibles immédiatement sur l'objet /discover (0 réseau). */
export function imagesInitiales(film) {
  if (!film) return [];
  const res = [];
  if (film.poster_path) {
    res.push({ path: film.poster_path, url: `${TMDB_IMG}${film.poster_path}`, type: "poster" });
  }
  if (film.backdrop_path && film.backdrop_path !== film.poster_path) {
    res.push({ path: film.backdrop_path, url: `${TMDB_IMG}${film.backdrop_path}`, type: "backdrop" });
  }
  return res;
}

/** Construit une galerie dédupliquée (affiche + scènes sans texte prioritaires + affiches alt). */
export function construireGalerie(film, data) {
  const res = [];
  const vus = new Set();
  const ajouter = (path, type) => {
    if (!path || vus.has(path) || res.length >= MAX_IMAGES) return;
    vus.add(path);
    res.push({ path, url: `${TMDB_IMG}${path}`, type });
  };

  if (film?.poster_path) ajouter(film.poster_path, "poster");

  // Backdrops (scènes réelles du film/série) : sans texte d'abord, puis par votes.
  const backdrops = [...(data?.backdrops || [])].sort((a, b) => {
    const aSansTexte = a.iso_639_1 === null ? 1 : 0;
    const bSansTexte = b.iso_639_1 === null ? 1 : 0;
    if (aSansTexte !== bSansTexte) return bSansTexte - aSansTexte;
    if ((b.vote_count || 0) !== (a.vote_count || 0)) return (b.vote_count || 0) - (a.vote_count || 0);
    return (b.vote_average || 0) - (a.vote_average || 0);
  });

  if (film?.backdrop_path) {
    // On garde le backdrop principal en premier s'il existe, puis les autres scènes.
    ajouter(film.backdrop_path, "backdrop");
  }
  for (const b of backdrops) {
    ajouter(b.file_path, "backdrop");
  }

  // S'il y a peu de scènes, on complète avec des affiches alternatives.
  if (res.length < 3) {
    const posters = [...(data?.posters || [])].sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0));
    for (const p of posters) {
      ajouter(p.file_path, "poster");
    }
  }

  return res;
}

function prechargerUrls(liste) {
  if (typeof Image === "undefined") return;
  for (const item of liste) {
    const img = new Image();
    img.src = item.url;
  }
}

export async function chargerImagesMedia(film) {
  if (!film?.id) return [];
  const cle = cleMedia(film);
  if (cacheImages.has(cle)) return cacheImages.get(cle);
  if (enCours.has(cle)) return enCours.get(cle);

  const initiales = imagesInitiales(film);
  if (!TMDB_KEY) {
    cacheImages.set(cle, initiales);
    return initiales;
  }

  const promesse = (async () => {
    try {
      const mt = typeDe(film);
      const res = await fetch(
        `https://api.themoviedb.org/3/${mt}/${film.id}/images?api_key=${TMDB_KEY}&include_image_language=fr,en,null`
      );
      if (!res.ok) throw new Error(`TMDB images ${res.status}`);
      const data = await res.json();
      const galerie = construireGalerie(film, data);
      cacheImages.set(cle, galerie);
      prechargerUrls(galerie.slice(1));
      return galerie;
    } catch {
      return initiales;
    } finally {
      enCours.delete(cle);
    }
  })();

  enCours.set(cle, promesse);
  return promesse;
}

export function prechargerImagesMedia(film) {
  if (!film?.id) return;
  chargerImagesMedia(film).catch(() => {});
}

export function lireImagesCache(film) {
  if (!film?.id) return null;
  return cacheImages.get(cleMedia(film)) || null;
}
