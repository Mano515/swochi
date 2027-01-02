/* ══════════════════════════════════════════════════
   Modèle des filtres de découverte (Films & Séries)
   État, persistance, construction des requêtes TMDB.
   L'interface vit dans PanneauFiltres.js.
══════════════════════════════════════════════════ */

import palmares from "./data/palmares.json";

const TMDB = "https://api.themoviedb.org/3";

export const ANNEE_MIN = 1920;
export const ANNEE_MAX = new Date().getFullYear();

/* Sentinelle haute de la durée (films) : au-delà, on ne borne plus. */
export const DUREE_MAX = 240;

export const NOTE_MAX = 9;

export function typeDe(item) {
  return item?.mediaType === "tv" ? "tv" : "movie";
}

export function cleMedia(item) {
  return `${typeDe(item)}:${item?.id}`;
}

/** Normalise un résultat TMDB (/discover/movie, /discover/tv, /search/multi...)
    vers un format unique { id, mediaType, title, poster_path, release_date, ... }. */
export function normaliserMedia(raw, mediaTypeParDefaut = "movie") {
  if (!raw) return null;
  const mediaType = raw.media_type === "tv" || raw.mediaType === "tv" || mediaTypeParDefaut === "tv"
    ? "tv"
    : "movie";
  return {
    ...raw,
    id: raw.id,
    mediaType,
    title: raw.title || raw.name || "",
    poster_path: raw.poster_path || null,
    release_date: raw.release_date || raw.first_air_date || "",
    vote_average: raw.vote_average || 0,
    genre_ids: Array.isArray(raw.genre_ids) ? raw.genre_ids : (raw.genres || []).map(g => g.id),
  };
}

/* ── Tris ───────────────────────────────────────── */
// Ne stocke que les champs utiles à MesFilms, Match et Profil (sans synopsis :
// FicheFilm le charge à la demande) pour rester largement sous la limite 1 Mo Firestore.
// mediaType n'est stocké que pour les séries ("tv") afin d'économiser de l'espace et rester rétrocompatible.
export function compacterFilm(f, avecGenres = true) {
  const out = {
    id: f.id,
    title: f.title || f.name || "",
    poster_path: f.poster_path || null,
    release_date: (f.release_date || f.first_air_date || "").slice(0, 4),
    vote_average: f.vote_average ? Math.round(f.vote_average * 10) / 10 : 0,
  };
  if (typeDe(f) === "tv") {
    out.mediaType = "tv";
  }
  if (avecGenres && Array.isArray(f.genre_ids) && f.genre_ids.length) {
    out.genre_ids = f.genre_ids;
  }
  if (f.avis) {
    out.avis = f.avis;
  }
  return out;
}

export const TRIS = [
  { valeur: "popularity.desc",           label: "Populaires"  },
  { valeur: "vote_average.desc",         label: "Mieux notés" },
  { valeur: "primary_release_date.desc", label: "Récents"     },
  { valeur: "revenue.desc",              label: "Gros succès" },
];

export const TRIS_TV = [
  { valeur: "popularity.desc",     label: "Populaires"    },
  { valeur: "vote_average.desc",   label: "Mieux notées"  },
  { valeur: "first_air_date.desc", label: "Récentes"      },
];

export function trisPour(mediaType) {
  return mediaType === "tv" ? TRIS_TV : TRIS;
}

/* ── Statuts des séries (codes TMDB with_status) ── */
export const STATUTS_TV = [
  { valeur: "",  label: "Toutes"    },
  { valeur: "3", label: "Terminées" },
  { valeur: "0", label: "En cours"  },
];

export const PRIX = [
  { valeur: "oscars", label: "Oscar du meilleur film", court: "Oscars",     nb: palmares.oscars.length },
  { valeur: "cannes", label: "Palme d'or",             court: "Palme d'or", nb: palmares.cannes.length },
];

/* ── Plateformes de streaming (France, abonnement uniquement) ── */
export const PLATEFORMES = [
  { id: 8,    nom: "Netflix",     logo: "/rK1KljqmbvO9HQa1PBFLILWah72.png" },
  { id: 119,  nom: "Prime Video", logo: "/gMZdpavHmxFNnLpMHwVxfqeux2g.png" },
  { id: 337,  nom: "Disney+",     logo: "/5eZ872CghnHFLB1j8grszbrx0dx.png" },
  { id: 381,  nom: "Canal+",      logo: "/gliWKhLJVdm7QwL1braBCRko5dx.png" },
  { id: 1899, nom: "HBO Max",     logo: "/skypuy7SXuugIQeYg0IglmzoKaS.png" },
  { id: 531,  nom: "Paramount+",  logo: "/pkx3klJlwW5JdtaulvDx6hDNtch.png" },
  { id: 350,  nom: "Apple TV+",   logo: "/9icYBfYFcwgCbky5VdGUIKJ4C5i.png" },
  { id: 283,  nom: "Crunchyroll", logo: "/uFL3c4Cq8M6WoLymlC5Y8bmGytV.png" },
];

const REGION_VISIONNAGE = "FR";

export const PAYS = [
  { code: "FR", nom: "France",           drapeau: "🇫🇷" },
  { code: "US", nom: "États-Unis",       drapeau: "🇺🇸" },
  { code: "GB", nom: "Royaume-Uni",      drapeau: "🇬🇧" },
  { code: "JP", nom: "Japon",            drapeau: "🇯🇵" },
  { code: "KR", nom: "Corée du Sud",     drapeau: "🇰🇷" },
  { code: "IT", nom: "Italie",           drapeau: "🇮🇹" },
  { code: "ES", nom: "Espagne",          drapeau: "🇪🇸" },
  { code: "DE", nom: "Allemagne",        drapeau: "🇩🇪" },
  { code: "IN", nom: "Inde",             drapeau: "🇮🇳" },
  { code: "CN", nom: "Chine",            drapeau: "🇨🇳" },
  { code: "HK", nom: "Hong Kong",        drapeau: "🇭🇰" },
  { code: "TW", nom: "Taïwan",           drapeau: "🇹🇼" },
  { code: "CA", nom: "Canada",           drapeau: "🇨🇦" },
  { code: "BE", nom: "Belgique",         drapeau: "🇧🇪" },
  { code: "CH", nom: "Suisse",           drapeau: "🇨🇭" },
  { code: "AU", nom: "Australie",        drapeau: "🇦🇺" },
  { code: "NZ", nom: "Nouvelle-Zélande", drapeau: "🇳🇿" },
  { code: "IE", nom: "Irlande",          drapeau: "🇮🇪" },
  { code: "SE", nom: "Suède",            drapeau: "🇸🇪" },
  { code: "DK", nom: "Danemark",         drapeau: "🇩🇰" },
  { code: "NO", nom: "Norvège",          drapeau: "🇳🇴" },
  { code: "FI", nom: "Finlande",         drapeau: "🇫🇮" },
  { code: "IS", nom: "Islande",          drapeau: "🇮🇸" },
  { code: "NL", nom: "Pays-Bas",         drapeau: "🇳🇱" },
  { code: "PL", nom: "Pologne",          drapeau: "🇵🇱" },
  { code: "CZ", nom: "Tchéquie",         drapeau: "🇨🇿" },
  { code: "HU", nom: "Hongrie",          drapeau: "🇭🇺" },
  { code: "RO", nom: "Roumanie",         drapeau: "🇷🇴" },
  { code: "RU", nom: "Russie",           drapeau: "🇷🇺" },
  { code: "UA", nom: "Ukraine",          drapeau: "🇺🇦" },
  { code: "GR", nom: "Grèce",            drapeau: "🇬🇷" },
  { code: "PT", nom: "Portugal",         drapeau: "🇵🇹" },
  { code: "AT", nom: "Autriche",         drapeau: "🇦🇹" },
  { code: "TR", nom: "Turquie",          drapeau: "🇹🇷" },
  { code: "IR", nom: "Iran",             drapeau: "🇮🇷" },
  { code: "IL", nom: "Israël",           drapeau: "🇮🇱" },
  { code: "EG", nom: "Égypte",           drapeau: "🇪🇬" },
  { code: "MA", nom: "Maroc",            drapeau: "🇲🇦" },
  { code: "DZ", nom: "Algérie",          drapeau: "🇩🇿" },
  { code: "SN", nom: "Sénégal",          drapeau: "🇸🇳" },
  { code: "ZA", nom: "Afrique du Sud",   drapeau: "🇿🇦" },
  { code: "BR", nom: "Brésil",           drapeau: "🇧🇷" },
  { code: "AR", nom: "Argentine",        drapeau: "🇦🇷" },
  { code: "MX", nom: "Mexique",          drapeau: "🇲🇽" },
  { code: "CL", nom: "Chili",            drapeau: "🇨🇱" },
  { code: "CO", nom: "Colombie",         drapeau: "🇨🇴" },
  { code: "TH", nom: "Thaïlande",        drapeau: "🇹🇭" },
  { code: "VN", nom: "Vietnam",          drapeau: "🇻🇳" },
  { code: "ID", nom: "Indonésie",        drapeau: "🇮🇩" },
  { code: "PH", nom: "Philippines",      drapeau: "🇵🇭" },
];

export const FILTRES_DEFAUT = {
  genres:      [],
  tousGenres:  false,                // vrai : tous les genres choisis, sinon au moins un
  sansGenres:  [],                   // genres masqués
  prix:        [],                   // films uniquement : "oscars" | "cannes"
  annees:      [ANNEE_MIN, ANNEE_MAX],
  noteMin:     0,
  duree:       [0, DUREE_MAX],       // films uniquement
  statutTv:    "",                   // séries uniquement : "" | "3" | "0"
  pays:        [],
  plateformes: [],
  tri:         "popularity.desc",
};

// ─── Lecture de l'état ────────────────────────────────────────────────────────

/** Nombre de critères réellement posés (alimente le badge du bouton). */
export function nbFiltresActifs(f, mediaType = "movie") {
  let n = f.genres.length + f.sansGenres.length + f.pays.length + f.plateformes.length;
  if (mediaType === "movie") {
    n += f.prix.length;
    if (f.duree[0] > 0 || f.duree[1] < DUREE_MAX) n += 1;
  } else {
    if (f.statutTv) n += 1;
  }
  if (f.annees[0] > ANNEE_MIN || f.annees[1] < ANNEE_MAX) n += 1;
  if (f.noteMin > 0) n += 1;
  if (f.tri !== FILTRES_DEFAUT.tri) n += 1;
  return n;
}

export function aucunFiltre(f, mediaType = "movie") { return nbFiltresActifs(f, mediaType) === 0; }
export function aDesPrix(f, mediaType = "movie")    { return mediaType === "movie" && f.prix.length > 0; }
export function memesFiltres(a, b)                  { return JSON.stringify(a) === JSON.stringify(b); }

// ─── Persistance ──────────────────────────────────────────────────────────────

function cleStockage(mediaType) {
  return mediaType === "tv" ? "swochi_filtres_tv" : "swochi_filtres";
}

export function lireFiltres(mediaType = "movie") {
  try {
    const brut = JSON.parse(localStorage.getItem(cleStockage(mediaType)) || "null");
    if (!brut) return FILTRES_DEFAUT;
    const trisValides = trisPour(mediaType).map(t => t.valeur);
    return {
      ...FILTRES_DEFAUT,
      ...brut,
      annees:      Array.isArray(brut.annees)      ? brut.annees                 : FILTRES_DEFAUT.annees,
      duree:       Array.isArray(brut.duree)       ? brut.duree                  : FILTRES_DEFAUT.duree,
      genres:      Array.isArray(brut.genres)      ? brut.genres.map(String)     : [],
      tousGenres:  brut.tousGenres === true,
      sansGenres:  Array.isArray(brut.sansGenres)  ? brut.sansGenres.map(String) : [],
      pays:        Array.isArray(brut.pays)        ? brut.pays                   : [],
      prix:        Array.isArray(brut.prix)        ? brut.prix                   : [],
      plateformes: Array.isArray(brut.plateformes) ? brut.plateformes.map(String) : [],
      statutTv:    typeof brut.statutTv === "string" ? brut.statutTv             : "",
      tri:         trisValides.includes(brut.tri)  ? brut.tri                    : FILTRES_DEFAUT.tri,
    };
  } catch {
    return FILTRES_DEFAUT;
  }
}

export function ecrireFiltres(f, mediaType = "movie") {
  try { localStorage.setItem(cleStockage(mediaType), JSON.stringify(f)); } catch { /* quota plein */ }
}

// ─── Requêtes TMDB ────────────────────────────────────────────────────────────

/** Jour local : toISOString donnerait la veille entre minuit et 2 h. */
function aujourdhui() {
  const d = new Date(), deux = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}

/** Texte comparable : sans accents, majuscules ni ponctuation. */
export const simplifier = t => (t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/&/g, "and").replace(/[^\p{L}\p{N}]+/gu, "");

/** Traduit les filtres en paramètres /discover/movie ou /discover/tv. */
export function paramsDiscover(f, page, cle, mediaType = "movie") {
  const estTv = mediaType === "tv";
  const trisValides = trisPour(mediaType).map(t => t.valeur);
  const sortBy = trisValides.includes(f.tri) ? f.tri : FILTRES_DEFAUT.tri;

  const p = new URLSearchParams({
    api_key: cle,
    language: "fr-FR",
    include_adult: "false",
    sort_by: sortBy,
    page: String(page),
  });

  // Plancher de votes adapté : les séries ont globalement moins de votes sur TMDB que les blockbusters.
  const plancher = estTv
    ? (sortBy === "vote_average.desc" ? 300 : (f.noteMin > 0 ? 150 : 50))
    : (sortBy === "vote_average.desc" ? 500 : (f.noteMin > 0 ? 300 : 100));
  p.set("vote_count.gte", String(plancher));

  if (f.genres.length) p.set("with_genres", f.genres.join(f.tousGenres ? "," : "|"));
  if (f.sansGenres.length) p.set("without_genres", f.sansGenres.join(","));
  if (f.pays.length)   p.set("with_origin_country", f.pays.join("|"));
  if (f.noteMin > 0)   p.set("vote_average.gte", String(f.noteMin));

  if (f.plateformes.length) {
    p.set("with_watch_providers", f.plateformes.join("|"));
    p.set("with_watch_monetization_types", "flatrate");
    p.set("watch_region", REGION_VISIONNAGE);
  }

  const champDate = estTv ? "first_air_date" : "primary_release_date";
  if (f.annees[0] > ANNEE_MIN) p.set(`${champDate}.gte`, `${f.annees[0]}-01-01`);
  p.set(`${champDate}.lte`, f.annees[1] >= ANNEE_MAX ? aujourdhui() : `${f.annees[1]}-12-31`);

  if (estTv) {
    if (f.statutTv) p.set("with_status", f.statutTv);
  } else {
    if (f.duree[0] > 0)         p.set("with_runtime.gte", String(f.duree[0]));
    if (f.duree[1] < DUREE_MAX) p.set("with_runtime.lte", String(f.duree[1]));
  }

  return p;
}

export function urlDiscover(f, page, cle, mediaType = "movie") {
  const endpoint = mediaType === "tv" ? "tv" : "movie";
  return `${TMDB}/discover/${endpoint}?${paramsDiscover(f, page, cle, endpoint)}`;
}

/** Total d'œuvres correspondantes (alimente le compteur en pied de panneau). */
export async function compterResultats(f, cle, signal, mediaType = "movie") {
  const endpoint = mediaType === "tv" ? "tv" : "movie";
  const r = await fetch(`${TMDB}/discover/${endpoint}?${paramsDiscover(f, 1, cle, endpoint)}`, { signal });
  if (!r.ok) throw new Error(`TMDB ${r.status}`);
  const d = await r.json();
  return d.total_results ?? 0;
}

// ─── Films primés (mode films uniquement) ─────────────────────────────────────

const LOT_PRIX = 30;
const cacheFiches = new Map();

function rang(id) { return Math.imul(id, 2654435761) >>> 0; }

function vivier(f) {
  const ids = [];
  if (f.prix.includes("oscars")) ids.push(...palmares.oscars);
  if (f.prix.includes("cannes")) ids.push(...palmares.cannes);
  return [...new Set(ids)].sort((a, b) => rang(a) - rang(b));
}

export function tailleVivier(f) { return vivier(f).length; }

function normaliser(d) {
  return {
    id: d.id,
    mediaType: "movie",
    title: d.title,
    poster_path: d.poster_path,
    backdrop_path: d.backdrop_path,
    release_date: d.release_date,
    vote_average: d.vote_average,
    vote_count: d.vote_count,
    overview: d.overview,
    genre_ids: (d.genres || []).map(g => g.id),
    runtime: d.runtime,
    origin_country: d.origin_country || [],
    plateformes: (d["watch/providers"]?.results?.[REGION_VISIONNAGE]?.flatrate || []).map(p => p.provider_id),
  };
}

async function fiche(id, cle) {
  if (cacheFiches.has(id)) return cacheFiches.get(id);
  try {
    const d = await fetch(`${TMDB}/movie/${id}?api_key=${cle}&language=fr-FR&append_to_response=watch/providers`).then(r => (r.ok ? r.json() : null));
    if (!d) return null;
    const film = normaliser(d);
    cacheFiches.set(id, film);
    return film;
  } catch {
    return null;
  }
}

export function correspond(film, f) {
  const annee = film.release_date ? Number(film.release_date.slice(0, 4)) : null;
  if (annee && (annee < f.annees[0] || annee > f.annees[1])) return false;
  if (f.noteMin > 0 && (film.vote_average || 0) < f.noteMin) return false;
  if (f.duree[0] > 0 && (film.runtime || 0) < f.duree[0]) return false;
  if (f.duree[1] < DUREE_MAX && film.runtime > f.duree[1]) return false;
  const genres = (film.genre_ids || []).map(String);
  if (f.genres.length && !f.genres[f.tousGenres ? "every" : "some"](g => genres.includes(g))) return false;
  if (f.sansGenres.some(g => genres.includes(g))) return false;
  if (f.pays.length   && !(film.origin_country || []).some(c => f.pays.includes(c))) return false;
  if (f.plateformes.length && !(film.plateformes || []).some(p => f.plateformes.includes(String(p)))) return false;
  return true;
}

export async function chargerPrimes(f, page, cle, exclus) {
  const ordre  = vivier(f);
  const debut  = Math.max(0, (page - 1) * LOT_PRIX);
  const lot    = ordre.slice(debut, debut + LOT_PRIX);
  const vus    = new Set(exclus);
  const fiches = await Promise.all(lot.filter(id => !vus.has(`movie:${id}`)).map(id => fiche(id, cle)));
  return {
    films:  fiches.filter(x => x && correspond(x, f)),
    epuise: debut + LOT_PRIX >= ordre.length,
  };
}
