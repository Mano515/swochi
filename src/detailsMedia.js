/* Informations TMDB d'un film ou d'une série : un seul appel, mis en cache. */

import { cleMedia, typeDe } from "./filtres";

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
    realisateur: null,
    acteurs: null,
    trailerKey: null,
    plateformes: [],
    aLocationOuAchat: false,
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

async function telechargerDetails(film) {
  const mediaType = typeDe(film);
  const res = await fetch(
    `https://api.themoviedb.org/3/${mediaType}/${film.id}?api_key=${TMDB_KEY}&language=fr-FR&append_to_response=credits,videos,watch/providers`
  );
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  const d = await res.json();

  const estTv = mediaType === "tv";
  const createurs = estTv
    ? (d.created_by || []).map(c => c.name).filter(Boolean).join(", ") || null
    : d.credits?.crew?.find(p => p.job === "Director")?.name || null;
  const actors = d.credits?.cast?.slice(0, 5).map(a => a.name).join(", ") || null;

  const choisirVideo = liste =>
    liste?.find(v => v.type === "Trailer" && v.site === "YouTube")?.key ||
    liste?.find(v => v.type === "Teaser" && v.site === "YouTube")?.key ||
    liste?.find(v => v.site === "YouTube")?.key ||
    null;

  let trailerKey = choisirVideo(d.videos?.results);
  if (!trailerKey) {
    try {
      const enRes = await fetch(
        `https://api.themoviedb.org/3/${mediaType}/${film.id}/videos?api_key=${TMDB_KEY}&language=en-US`
      );
      if (enRes.ok) trailerKey = choisirVideo((await enRes.json()).results);
    } catch {
      // Pas bloquant si la bande-annonce EN échoue
    }
  }

  const fr = d["watch/providers"]?.results?.FR || {};
  const plateformes = regrouperPlateformes(fr.flatrate);

  const aLocationOuAchat = Boolean((fr.rent && fr.rent.length) || (fr.buy && fr.buy.length));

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
    synopsis: d.overview || "Aucun synopsis disponible.",
    genres: d.genres?.map(g => g.name).join(", ") || null,
    duree: estTv ? epDuree : formatDuree(d.runtime),
    saisons: saisonsLabel,
    statut: estTv ? (STATUTS_FR[d.status] || null) : null,
    note: d.vote_average > 0 ? d.vote_average.toFixed(1) : null,
    annee: anneeLabel,
    realisateur: createurs,
    acteurs: actors,
    trailerKey,
    plateformes,
    aLocationOuAchat,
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
