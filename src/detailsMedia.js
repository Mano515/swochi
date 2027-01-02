/* Informations TMDB d'un film ou d'une série : un seul appel, mis en cache. */

import { cleMedia, normaliserMedia, typeDe } from "./filtres";

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
const cacheDetails = new Map();
const dateDetails = new Map();
const DUREE_CACHE_SERIE_MS = 6 * 60 * 60 * 1000; // une série en cours gagne des épisodes
const detailsEnCours = new Map();

const STATUTS_FR = {
  "Returning Series": "En cours",
  "Ended":            "Terminée",
  "Canceled":         "Annulée",
  "In Production":    "En production",
  "Planned":          "Annoncée",
};

function formatDuree(minutes) {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}

export function detailsDeRepli(film, synopsis) {
  return {
    estTv: typeDe(film) === "tv",
    synopsis: film.overview || synopsis,
    genres: null,
    duree: null,
    saisons: null,
    statut: null,
    note: film.vote_average > 0 ? film.vote_average.toFixed(1) : null,
    annee: film.release_date?.slice(0, 4) || null,
    direction: [],
    distribution: [],
    proches: [],
    trailerKey: null,
    plateformes: [],
    location: [],
  };
}

const AVEC_PUB = /\s+(?:standard\s+|basic\s+)?with ads$/i;

/** « Netflix » et « Netflix Standard with Ads » : une seule plateforme, offre avec pub en mention. */
export function regrouperPlateformes(offres = []) {
  const parNom = new Map();
  for (const p of offres) {
    if (!p?.provider_id) continue;
    const pub = AVEC_PUB.test(p.provider_name), nom = p.provider_name.replace(AVEC_PUB, "");
    const x = parNom.get(nom);
    if (!x) parNom.set(nom, { id: p.provider_id, nom, logo: p.logo_path, pub, sansPub: !pub });
    else {
      if (!pub && !x.sansPub) Object.assign(x, { id: p.provider_id, logo: p.logo_path });
      x.pub = x.pub || pub;
      x.sansPub = x.sansPub || !pub;
    }
  }
  return [...parNom.values()].map(({ sansPub, pub, ...p }) => ({ ...p, mention: !pub ? "" : sansPub ? "aussi avec pub" : "avec pub" }));
}

/** Sans doublon ni titre sans affiche. */
function affichables(titres) {
  const vus = new Set();
  return titres.filter(t => t?.poster_path && t.title && !vus.has(cleMedia(t)) && vus.add(cleMedia(t)));
}

async function lireTmdb(chemin) {
  const r = await fetch(`https://api.themoviedb.org/3/${chemin}${chemin.includes("?") ? "&" : "?"}api_key=${TMDB_KEY}&language=fr-FR`);
  if (!r.ok) throw new Error(`TMDB ${r.status}`);
  return r.json();
}

const EMISSIONS = new Set([10763, 10764, 10767]); // journal, téléréalité, plateau : pas des rôles

/** Une personne et ses titres, du plus connu au moins connu. */
export async function chargerPersonne(id) {
  const p = await lireTmdb(`person/${id}?append_to_response=combined_credits`);
  const ranger = liste => affichables([...(liste || [])]
    .sort((a, b) => (b.vote_count || 0) - (a.vote_count || 0))
    .map(t => normaliserMedia(t, t.media_type)));
  const realisation = ranger(p.combined_credits?.crew?.filter(c => c.job === "Director" || c.job === "Creator"));
  const roles = ranger(p.combined_credits?.cast?.filter(c => !(c.genre_ids || []).some(g => EMISSIONS.has(g))));
  return {
    nom: p.name, photo: p.profile_path, bio: p.biography || "", naissance: p.birthday, deces: p.deathday, lieu: p.place_of_birth,
    realisation, roles,
    metier: realisation.length && (p.known_for_department === "Directing" || !roles.length) ? "realisation" : "roles",
  };
}

/** Les films d'une saga, dans l'ordre de sortie. */
export async function chargerSaga(id) {
  const d = await lireTmdb(`collection/${id}`);
  return affichables((d.parts || []).map(t => normaliserMedia(t, "movie")))
    .sort((a, b) => (a.release_date || "9").localeCompare(b.release_date || "9"));
}

/** Titre complet à partir d'une adresse (/film/27205). */
export const chargerTitre = async ({ id, mediaType }) => normaliserMedia(await lireTmdb(`${mediaType}/${id}`), mediaType);

async function telechargerDetails(film) {
  const mediaType = typeDe(film);
  const res = await fetch(
    `https://api.themoviedb.org/3/${mediaType}/${film.id}?api_key=${TMDB_KEY}&language=fr-FR&append_to_response=credits,videos,watch/providers,recommendations`
  );
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  const d = await res.json();

  const estTv = mediaType === "tv";
  const personnes = liste => {
    const vus = new Set();
    return (liste || []).filter(p => p?.name && !vus.has(p.name) && vus.add(p.name))
      .map(p => ({ id: p.id, nom: p.name, role: p.character || "", photo: p.profile_path || null }));
  };

  const choisirVideo = liste =>
    liste?.find(v => v.type === "Trailer" && v.site === "YouTube")?.key ||
    liste?.find(v => v.type === "Teaser" && v.site === "YouTube")?.key ||
    liste?.find(v => v.site === "YouTube")?.key ||
    null;

  let trailerKey = choisirVideo(d.videos?.results);
  let synopsisAnglais = null;
  if (!trailerKey || !d.overview) {
    try {
      const enRes = await fetch(
        `https://api.themoviedb.org/3/${mediaType}/${film.id}?api_key=${TMDB_KEY}&language=en-US&append_to_response=videos`
      );
      if (enRes.ok) {
        const en = await enRes.json();
        trailerKey = trailerKey || choisirVideo(en.videos?.results);
        if (!d.overview) synopsisAnglais = en.overview || null;
      }
    } catch {
      // Pas bloquant : ni bande-annonce ni synopsis anglais
    }
  }

  const fr = d["watch/providers"]?.results?.FR || {};
  const plateformes = regrouperPlateformes(fr.flatrate);

  const location = regrouperPlateformes([...(fr.rent || []), ...(fr.buy || [])]);

  const debutAnnee = (estTv ? d.first_air_date : d.release_date)?.slice(0, 4) || null;
  const finAnnee = estTv && d.status === "Ended" ? d.last_air_date?.slice(0, 4) : null;
  const anneeLabel = debutAnnee && finAnnee && finAnnee !== debutAnnee
    ? `${debutAnnee}-${finAnnee}`
    : debutAnnee;

  const epDuree = estTv && Array.isArray(d.episode_run_time) && d.episode_run_time[0]
    ? `~${d.episode_run_time[0]}min/ép.`
    : null;
  const saisonsLabel = estTv && d.number_of_seasons
    ? `${d.number_of_seasons} saison${d.number_of_seasons > 1 ? "s" : ""}${d.number_of_episodes ? ` · ${d.number_of_episodes} ép.` : ""}`
    : null;

  return {
    estTv,
    titre: d.title || d.name || film.title,
    titreOriginal: [d.original_title, d.original_name].find(t => t && t !== (d.title || d.name)) || null,
    synopsis: d.overview || synopsisAnglais || "Aucun synopsis disponible.",
    synopsisAnglais: Boolean(synopsisAnglais),
    genres: d.genres?.map(g => g.name).join(", ") || null,
    duree: estTv ? epDuree : formatDuree(d.runtime),
    saisons: saisonsLabel,
    statut: estTv ? (STATUTS_FR[d.status] || null) : null,
    note: d.vote_average > 0 ? d.vote_average.toFixed(1) : null,
    annee: anneeLabel,
    direction: personnes(estTv ? d.created_by : d.credits?.crew?.filter(p => p.job === "Director")),
    distribution: personnes(d.credits?.cast).slice(0, 15),
    saga: d.belongs_to_collection ? { id: d.belongs_to_collection.id, nom: d.belongs_to_collection.name } : null,
    proches: affichables((d.recommendations?.results || []).map(r => normaliserMedia(r, mediaType))).slice(0, 15),
    trailerKey,
    plateformes,
    location,
    lienRegarder: /^https:\/\//.test(fr.link || "") ? fr.link : null,
    saisonsListe: estTv
      ? (d.seasons || [])
          .map(s => ({
            numero: s.season_number,
            nom: s.season_number === 0 ? "Épisodes spéciaux" : s.name || `Saison ${s.season_number}`,
            nbEpisodes: s.episode_count || 0,
          }))
          .sort((a, b) => (a.numero || Infinity) - (b.numero || Infinity)) // spéciaux en dernier
      : [],
    dernierDiffuse: d.last_episode_to_air
      ? { saison: d.last_episode_to_air.season_number, episode: d.last_episode_to_air.episode_number }
      : null,
    finie: d.status === "Ended" || d.status === "Canceled",
  };
}

/** Détails TMDB d'un film ou d'une série, mis en cache et dédupliqués en vol. */
export async function chargerDetailsMedia(film) {
  const cle = cleMedia(film);
  const perime = typeDe(film) === "tv" && Date.now() - (dateDetails.get(cle) || 0) > DUREE_CACHE_SERIE_MS;
  if (cacheDetails.has(cle) && !perime) return cacheDetails.get(cle);
  if (!TMDB_KEY) return detailsDeRepli(film, "Aucun synopsis disponible.");
  if (detailsEnCours.has(cle)) return detailsEnCours.get(cle);
  const promesse = telechargerDetails(film)
    .then(d => { cacheDetails.set(cle, d); dateDetails.set(cle, Date.now()); return d; })
    .finally(() => detailsEnCours.delete(cle));
  detailsEnCours.set(cle, promesse);
  return promesse;
}

export function lireDetailsCache(film) {
  if (!film?.id) return null;
  return cacheDetails.get(cleMedia(film)) || null;
}

export function prechargerDetailsMedia(film) {
  if (!film?.id) return;
  chargerDetailsMedia(film).catch(() => {});
}
