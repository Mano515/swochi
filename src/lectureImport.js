/* ══════════════════════════════════════════════════
   Lecture des exports : TV Time, Trakt, Letterboxd, Swochi.

   Le type d'un fichier se reconnaît à ses colonnes, pas à son nom : les
   trois services ont changé leurs noms de fichiers plusieurs fois.
   Aucun appel réseau ici. Tout sort dans un format commun :
     film  : { type: "movie", titre, annee, ids, vu, date, aVoir, note }
     série : { type: "tv", titre, annee, ids, episodes: [{ saison, episode, date }], aVoir, note }
   Les notes sont ramenées sur 10.
══════════════════════════════════════════════════ */

import { jourLocal } from "./suiviDonnees";

// ─── Outils ───────────────────────────────────────────────────────────────────

/** CSV standard : guillemets, virgules et retours à la ligne dans les champs. */
export function lireCsv(texte) {
  const lignes = [];
  let champ = "", ligne = [], cite = false;
  const t = texte.replace(/^\uFEFF/, "");
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (cite) {
      if (c === '"' && t[i + 1] === '"') { champ += '"'; i++; }
      else if (c === '"') cite = false;
      else champ += c;
    } else if (c === '"') cite = true;
    else if (c === ",") { ligne.push(champ); champ = ""; }
    else if (c === "\n") { ligne.push(champ.replace(/\r$/, "")); lignes.push(ligne); ligne = []; champ = ""; }
    else champ += c;
  }
  if (champ || ligne.length) { ligne.push(champ.replace(/\r$/, "")); lignes.push(ligne); }
  const [entetes = [], ...corps] = lignes;
  const noms = entetes.map(e => e.trim());
  return {
    entetes: noms,
    lignes: corps.filter(l => l.some(Boolean)).map(l => Object.fromEntries(noms.map((n, i) => [n, l[i] ?? ""]))),
  };
}

/** Jour local. Les services exportent en UTC, avec ou sans « Z ». Date absente ou fantaisiste : "". */
export function jourDe(valeur) {
  const v = String(valeur || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return plausible(v);
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(v)) return "";
  const iso = v.replace(" ", "T");
  const d = new Date(/(Z|[+-]\d{2}:?\d{2})$/.test(iso) ? iso : `${iso}Z`);
  return isNaN(d) ? "" : plausible(jourLocal(d));
}
const plausible = j => (j >= "1950-01-01" && j <= jourLocal() ? j : "");

const entier = v => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : null; };
const vrai = v => v === true || v === "true" || v === "1";
const imdb = v => (/^tt\d+$/.test(v || "") ? v : undefined);
const nettoyerIds = i => Object.fromEntries(Object.entries({
  tmdb: entier(i?.tmdb) || undefined, imdb: imdb(i?.imdb), tvdb: entier(i?.tvdb) || undefined,
}).filter(([, v]) => v));

const film  = o => ({ type: "movie", annee: null, ids: {}, vu: false, date: "", aVoir: false, note: null, ...o });
const serie = o => ({ type: "tv", annee: null, ids: {}, episodes: [], aVoir: false, note: null, ...o });

// ─── Fichiers CSV ─────────────────────────────────────────────────────────────

function letterboxd(lignes, entetes, nom) {
  const base = { "watchlist": "aVoir", "diary": "vu", "watched": "vu", "ratings": "vu" };
  const genre = Object.keys(base).find(k => nom.includes(k)) || (entetes.includes("Watched Date") ? "diary" : null);
  if (!genre) return [];
  return lignes.filter(l => l.Name).map(l => film({
    titre: l.Name, annee: entier(l.Year),
    [base[genre]]: true,
    // La colonne Date est le jour de saisie, seule « Watched Date » est le jour du visionnage.
    date: genre === "diary" ? jourDe(l["Watched Date"]) : "",
    note: l.Rating ? parseFloat(l.Rating) * 2 : null,
  }));
}

function tvTimeSuivi(lignes) { // tracking-prod-records-v2.csv (demande RGPD)
  return lignes.filter(l => l.s_id).map(l => {
    const base = { titre: l.series_name, ids: nettoyerIds({ tvdb: l.s_id }) };
    if (/^(re)?watch-episode/.test(l.key)) {
      const saison = entier(l.season_number || l.s_no), episode = entier(l.episode_number || l.ep_no);
      return saison === null || !episode ? null : serie({ ...base, episodes: [{ saison, episode, date: jourDe(l.created_at) }] });
    }
    return /^user-series/.test(l.key) && vrai(l.is_for_later) ? serie({ ...base, aVoir: true }) : null;
  }).filter(Boolean);
}

function tvTimeFilms(lignes) { // tracking-prod-records.csv (demande RGPD)
  return lignes.filter(l => l.entity_type === "movie" && l.movie_name && /^(re)?watch$|^towatch$/.test(l.type)).map(l =>
    film({ titre: l.movie_name, ...(l.type === "towatch" ? { aVoir: true } : { vu: true, date: jourDe(l.created_at) }) }));
}

const tvTimeEpisodes = lignes => lignes.filter(l => vrai(l.is_watched) && entier(l.episode)).map(l => serie({
  titre: l.title, ids: nettoyerIds({ tvdb: l.series_tvdb_id, imdb: l.series_imdb_id }),
  episodes: [{ saison: entier(l.season) ?? 1, episode: entier(l.episode), date: jourDe(l.watched_at) }],
}));

const tvTimeFilmsRecents = lignes => lignes.filter(l => l.title).map(l => film({
  titre: l.title, annee: entier(l.year), ids: nettoyerIds({ imdb: l.imdb_id }),
  ...(vrai(l.is_watched) ? { vu: true, date: jourDe(l.watched_at) } : { aVoir: true }),
}));

const tvTimeSeries = lignes => lignes.filter(l => l.title && l.status === "not_started_yet").map(l =>
  serie({ titre: l.title, ids: nettoyerIds({ tvdb: l.tvdb_id, imdb: l.imdb_id }), aVoir: true }));

function lireFichierCsv(nom, texte) {
  const { entetes, lignes } = lireCsv(texte);
  const a = (...cols) => cols.every(c => entetes.includes(c));
  if (a("Letterboxd URI", "Name"))                        return { source: "Letterboxd", titres: letterboxd(lignes, entetes, nom) };
  if (a("key", "s_id"))                                   return { source: "TV Time", titres: tvTimeSuivi(lignes) };
  if (a("entity_type", "movie_name", "type"))             return { source: "TV Time", titres: tvTimeFilms(lignes) };
  if (a("series_tvdb_id", "season", "episode"))           return { source: "TV Time", titres: tvTimeEpisodes(lignes) };
  if (a("title", "is_watched", "watched_at", "tvdb_id"))  return { source: "TV Time", titres: tvTimeFilmsRecents(lignes) };
  if (a("title", "status", "tvdb_id"))                    return { source: "TV Time", titres: tvTimeSeries(lignes) };
  return null;
}

// ─── Fichiers JSON ────────────────────────────────────────────────────────────

function trakt(e, nom) {
  const aVoir = nom.includes("watchlist") || Boolean(!e.watched_at && !e.last_watched_at && !e.rated_at && e.listed_at);
  const note = e.rating || null;
  const de = o => ({ titre: o.title, annee: entier(o.year), ids: nettoyerIds(o.ids) });
  if (e.movie) return film({ ...de(e.movie), aVoir, vu: !aVoir, date: jourDe(e.watched_at || e.last_watched_at), note });
  if (!e.show) return null;
  if (aVoir) return serie({ ...de(e.show), aVoir });
  if (e.episode?.number) {
    if (!e.watched_at) return null; // note d'un épisode seul : rien à cocher
    return serie({ ...de(e.show), episodes: [{ saison: e.episode.season ?? 1, episode: e.episode.number, date: jourDe(e.watched_at) }] });
  }
  if (e.season && !e.seasons) return null;
  const episodes = (e.seasons || []).flatMap(s => (s.episodes || []).map(x => ({ saison: s.number, episode: x.number, date: jourDe(x.last_watched_at || x.watched_at) })));
  return episodes.length || note ? serie({ ...de(e.show), episodes, note }) : null;
}

function tvTimeJson(e) {
  const base = { titre: e.title, annee: entier(e.year), ids: nettoyerIds(e.id) };
  if (e.seasons) {
    const episodes = e.seasons.flatMap(s => (s.episodes || []).filter(x => x.is_watched).map(x => ({ saison: s.number, episode: x.number, date: jourDe(x.watched_at) })));
    return serie({ ...base, episodes, aVoir: !episodes.length && e.status === "not_started_yet" });
  }
  delete base.ids.tvdb; // identifiant de film TheTVDB : inconnu de TMDB
  return film({ ...base, ...(e.is_watched ? { vu: true, date: jourDe(e.watched_at) } : { aVoir: true }) });
}

function lireFichierJson(nom, texte) {
  let v;
  try { v = JSON.parse(texte); } catch { return null; }
  if (v?.swochi && v.listes) return { source: "Swochi", sauvegarde: v };
  if (!Array.isArray(v) || !v.length || typeof v[0] !== "object") return null;
  if (v.some(e => e?.movie || e?.show)) return { source: "Trakt", titres: v.map(e => trakt(e, nom)).filter(Boolean) };
  if (v.some(e => e?.title && e.id && typeof e.id === "object" && ("is_watched" in e || e.seasons))) {
    return { source: "TV Time", titres: v.map(tvTimeJson).filter(t => t.type === "movie" || t.episodes.length || t.aVoir) };
  }
  return null;
}

// ─── Assemblage ───────────────────────────────────────────────────────────────

function cleTitre(t) {
  if (t.type === "tv" && t.ids.tvdb) return `tv:tvdb:${t.ids.tvdb}`; // deux séries peuvent porter le même titre
  return `${t.type}:${t.titre ? `${t.titre.trim().toLowerCase()}|${t.annee || ""}` : JSON.stringify(t.ids)}`;
}

/** Réunit les lignes d'un même titre : la date la plus ancienne connue est gardée par épisode. */
export function regrouper(titres) {
  const res = new Map();
  for (const t of titres) {
    const cle = cleTitre(t);
    const x = res.get(cle);
    if (!x) { res.set(cle, { ...t, dates: t.date ? [t.date] : [], episodes: t.episodes ? [...t.episodes] : undefined }); continue; }
    x.ids = { ...t.ids, ...x.ids };
    x.vu = x.vu || t.vu;
    x.aVoir = x.aVoir || t.aVoir;
    x.note = x.note ?? t.note;
    if (t.date) x.dates.push(t.date);
    if (t.episodes) x.episodes.push(...t.episodes);
  }
  // Premier visionnage dans `date`, les suivants dans `revus`.
  const ranger = (x, dates) => {
    const [premiere, ...suivantes] = [...new Set(dates)].sort();
    x.date = premiere || "";
    if (suivantes.length) x.revus = suivantes;
  };
  for (const x of res.values()) {
    ranger(x, x.dates);
    delete x.dates;
    if (!x.episodes) continue;
    const uniques = new Map();
    for (const e of x.episodes) {
      const k = `${e.saison}:${e.episode}`;
      if (!uniques.has(k)) uniques.set(k, { ...e, dates: [] });
      if (e.date) uniques.get(k).dates.push(e.date);
    }
    for (const e of uniques.values()) { ranger(e, e.dates); delete e.dates; }
    x.episodes = [...uniques.values()].sort((a, b) => a.saison - b.saison || a.episode - b.episode);
    if (x.episodes.length) x.aVoir = false;
  }
  for (const x of res.values()) if (x.vu) x.aVoir = false;
  return [...res.values()];
}

const DOSSIERS_IGNORES = /(^|\/)(deleted|orphaned|likes|lists|__MACOSX)\//i;

/** `fichiers` : [{ nom, texte }]. Rend { sources, titres, sauvegarde, reconnus }. */
export function lireFichiers(fichiers) {
  const sources = new Set(), titres = [];
  let sauvegarde = null, reconnus = 0;
  for (const { nom, texte } of fichiers) {
    if (DOSSIERS_IGNORES.test(nom)) continue;
    const court = nom.split("/").pop().toLowerCase();
    const r = court.endsWith(".json") ? lireFichierJson(court, texte) : lireFichierCsv(court, texte);
    if (!r) continue;
    reconnus++;
    sources.add(r.source);
    if (r.sauvegarde) sauvegarde = r.sauvegarde;
    else for (const t of r.titres) if (t.titre || Object.keys(t.ids).length) titres.push(t);
  }
  return { sources: [...sources], titres: regrouper(titres), sauvegarde, reconnus };
}

/** Déplie les zip choisis et décode les CSV et JSON utiles. */
export async function ouvrirFichiers(fichiers) {
  const res = [];
  for (const f of fichiers) {
    const octets = new Uint8Array(await f.arrayBuffer());
    if (octets[0] === 0x50 && octets[1] === 0x4b) {
      const { unzipSync, strFromU8 } = await import("fflate");
      const contenu = unzipSync(octets, { filter: x => /\.(csv|json)$/i.test(x.name) && x.originalSize < 80e6 });
      for (const [nom, u] of Object.entries(contenu)) res.push({ nom, texte: strFromU8(u) });
    } else if (/\.(csv|json|txt)$/i.test(f.name) || /csv|json|text/.test(f.type)) {
      res.push({ nom: f.name, texte: new TextDecoder().decode(octets) });
    }
  }
  return res;
}
