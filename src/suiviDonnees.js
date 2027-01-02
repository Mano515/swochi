/* ══════════════════════════════════════════════════
   Suivi personnel : épisodes vus et dates de visionnage.

   Une entrée par titre, rangée dans users/{uid}/suivi/{tv_ID | movie_ID},
   à part du document des listes (limité à 1 Mo, lisible par les amis).
     série : { id, type: "tv", vus: { "2": { "5": "2026-12-30" } }, maj }
     film  : { id, type: "movie", vuLe: "2026-12-30", maj }
   Une date vide ("") veut dire « vu, date inconnue ».

   En option :
     notes   : { "2": { "s": "aime", "5": "adore" } }   avis par épisode, « s » pour la saison
     revus   : { "2": { "5": ["2026-12-31"] } }         visionnages suivants d'un épisode
     revusLe : ["2026-12-31"]                           visionnages suivants d'un film
     etat    : "pause" | "abandon"                      série En cours mise de côté ; cocher un épisode l'efface
     memo    : "texte"                                  note privée sur le titre
   Ils restent si on décoche un épisode, mais ne comptent plus.

   La copie locale et l'envoi vers Firestore sont dans synchro.js.
══════════════════════════════════════════════════ */

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { cleMedia, typeDe } from "./filtres";
import { fusionnerDistant, useSynchro } from "./synchro";

export { fusionnerDistant };

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
export const MEMO_MAX = 1000;
const DUREE_CACHE_MS = 6 * 60 * 60 * 1000;

// ─── Dates ────────────────────────────────────────────────────────────────────

/** Jour local au format AAAA-MM-JJ (toISOString donnerait la veille après minuit). */
export function jourLocal(d = new Date()) {
  const deux = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
}

/** Le jour d'aujourd'hui, qui change tout seul après minuit ou au retour dans l'application. */
export function useJour() {
  const [jour, setJour] = useState(jourLocal());
  useEffect(() => {
    const verifier = () => setJour(jourLocal());
    const minuteur = setInterval(verifier, 60000);
    document.addEventListener("visibilitychange", verifier);
    return () => { clearInterval(minuteur); document.removeEventListener("visibilitychange", verifier); };
  }, []);
  return jour;
}

export function formaterJour(jour) {
  if (!jour) return "";
  const [a, m, j] = jour.split("-").map(Number);
  return new Date(a, m - 1, j).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
}

// ─── Épisodes ─────────────────────────────────────────────────────────────────

export function estVu(vus, saison, episode) {
  return vus?.[saison]?.[episode] !== undefined;
}

export function nbVusSaison(vus, saison) {
  return Object.keys(vus?.[saison] || {}).length;
}

/** Ajoute des épisodes sans toucher à la date de ceux qui sont déjà vus. */
export function ajouterVus(vus, episodes, date) {
  const res = { ...(vus || {}) };
  for (const { saison, episode } of episodes) {
    if (estVu(res, saison, episode)) continue;
    res[saison] = { ...(res[saison] || {}), [episode]: date };
  }
  return res;
}

export function retirerVus(vus, episodes) {
  const res = { ...(vus || {}) };
  for (const { saison, episode } of episodes) {
    if (!estVu(res, saison, episode)) continue;
    const reste = { ...res[saison] };
    delete reste[episode];
    if (Object.keys(reste).length) res[saison] = reste;
    else delete res[saison];
  }
  return res;
}

/** Épisode le plus avancé déjà vu, hors épisodes spéciaux (saison 0). */
export function plusAvance(vus) {
  let max = null;
  for (const [s, eps] of Object.entries(vus || {})) {
    const saison = Number(s);
    if (saison === 0) continue;
    for (const e of Object.keys(eps)) {
      const episode = Number(e);
      if (!max || saison > max.saison || (saison === max.saison && episode > max.episode)) max = { saison, episode };
    }
  }
  return max;
}

export function estDiffuse(ep, dernier, aujourdhui = jourLocal()) {
  if (ep.date) return ep.date <= aujourdhui;
  if (!dernier) return false;
  return ep.saison < dernier.saison || (ep.saison === dernier.saison && ep.episode <= dernier.episode);
}

const cacheSaisons = new Map();

/** Épisodes d'une saison. TMDB numérote parfois en continu (One Piece S3
    commence à 78) : on utilise ses numéros, jamais un compteur de 1 à N. */
export function chargerSaison(idSerie, saison) {
  const cle = `${idSerie}:${saison}`;
  const enCache = cacheSaisons.get(cle);
  if (enCache && Date.now() - enCache.t < DUREE_CACHE_MS) return enCache.promesse;
  const promesse = fetch(`https://api.themoviedb.org/3/tv/${idSerie}/season/${saison}?api_key=${TMDB_KEY}&language=fr-FR`)
    .then(r => { if (!r.ok) throw new Error(`TMDB ${r.status}`); return r.json(); })
    .then(d => (d.episodes || []).map(e => ({
      saison,
      episode: e.episode_number,
      nom: e.name || `Épisode ${e.episode_number}`,
      date: e.air_date || null,
    })));
  promesse.catch(() => cacheSaisons.delete(cle));
  cacheSaisons.set(cle, { t: Date.now(), promesse });
  return promesse;
}

/**
 * Où reprendre une série : le premier épisode non vu APRÈS le plus avancé
 * (on peut commencer à suivre une série à la saison 3).
 * Rend { statut: "a_regarder" | "a_jour" | "terminee", episode, vusSaison, totalSaison }.
 */
export async function etatSerie(idSerie, details, vus, charger = chargerSaison, aujourdhui = jourLocal()) {
  // Détails de repli (sans clé ni réseau) : on ne sait rien de la série.
  if (!details.saisonsListe) throw new Error("Saisons inconnues");
  const saisons = details.saisonsListe.filter(s => s.numero > 0 && s.nbEpisodes > 0);
  const avance = plusAvance(vus);
  for (const s of saisons) {
    if (avance && s.numero < avance.saison) continue;
    const episodes = await charger(idSerie, s.numero);
    const suivant = episodes.find(e =>
      !estVu(vus, e.saison, e.episode)
      && (!avance || e.saison > avance.saison || e.episode > avance.episode));
    if (!suivant) continue;
    return {
      statut: estDiffuse(suivant, details.dernierDiffuse, aujourdhui) ? "a_regarder" : "a_jour",
      episode: suivant,
      vusSaison: episodes.filter(e => estVu(vus, e.saison, e.episode)).length,
      totalSaison: episodes.length,
    };
  }
  const finie = details.finie && saisons.length > 0;
  return { statut: finie ? "terminee" : "a_jour", episode: null, vusSaison: 0, totalSaison: 0 };
}

// ─── Fusion et stockage ───────────────────────────────────────────────────────

// ─── Avis et revisionnages ────────────────────────────────────────────────────

const unir = (a, b) => [...new Set([...(a || []), ...(b || [])])].sort();

/** Pose `valeur` dans carte[saison][episode] ; une valeur vide retire la case. */
export function poser(carte, saison, episode, valeur) {
  const { [episode]: _, ...s } = carte?.[saison] || {};
  const { [saison]: __, ...res } = carte || {};
  const vide = !valeur || valeur.length === 0;
  if (!vide) s[episode] = valeur;
  return Object.keys(s).length ? { ...res, [saison]: s } : res;
}

/** Avis et revisionnages de deux entrées du même titre : ceux de `a` l'emportent, les dates s'ajoutent. */
export function fusionnerExtras(a, b) {
  const res = {};
  const saisons = (x, y) => new Set([...Object.keys(x || {}), ...Object.keys(y || {})]);
  if (a.notes || b.notes) {
    res.notes = {};
    for (const s of saisons(a.notes, b.notes)) res.notes[s] = { ...b.notes?.[s], ...a.notes?.[s] };
  }
  if (a.revus || b.revus) {
    res.revus = {};
    for (const s of saisons(a.revus, b.revus)) {
      res.revus[s] = {};
      for (const e of saisons(a.revus?.[s], b.revus?.[s])) res.revus[s][e] = unir(a.revus?.[s]?.[e], b.revus?.[s]?.[e]);
    }
  }
  if (a.etat || b.etat) res.etat = a.etat ?? b.etat;
  if (a.memo || b.memo) res.memo = a.memo || b.memo;
  if (a.revusLe || b.revusLe) res.revusLe = unir(a.revusLe, b.revusLe);
  return res;
}

/** Reprend le suivi fait en invité sans rien effacer dans le compte. */
export function fusionnerInvite(compte, invite) {
  const res = { ...compte };
  for (const [cle, i] of Object.entries(invite)) {
    const c = res[cle];
    if (!c) { res[cle] = { ...i, attente: true }; continue; }
    const fusion = { ...c, ...fusionnerExtras(c, i), maj: Math.max(c.maj, i.maj) + 1, attente: true };
    if (i.type === "tv") {
      fusion.vus = c.vus || {};
      for (const [s, eps] of Object.entries(i.vus || {})) {
        for (const [e, date] of Object.entries(eps)) {
          fusion.vus = ajouterVus(fusion.vus, [{ saison: s, episode: e }], date);
        }
      }
    } else if (!c.vuLe && i.vuLe) {
      fusion.vuLe = i.vuLe;
    }
    res[cle] = fusion;
  }
  return res;
}

export function useSuivi(uid, surErreur) {
  const { entrees, modifier: modifierCle, importer, renvoyer, nbAttente } = useSynchro("suivi", uid, fusionnerInvite, surErreur);
  const modifier = useCallback((film, transformer) =>
    modifierCle(cleMedia(film), { id: film.id, type: typeDe(film) }, transformer), [modifierCle]);

  return useMemo(() => ({
    entrees,
    importer,
    renvoyer,
    nbAttente,
    marquer:   (serie, episodes, date) => modifier(serie, b => ({ vus: ajouterVus(b.vus, episodes, date), ...(b.etat ? { etat: "" } : {}) })),
    demarquer: (serie, episodes)       => modifier(serie, b => ({ vus: retirerVus(b.vus, episodes) })),
    daterEpisode: (serie, saison, episode, date) => modifier(serie, b => ({
      vus: { ...(b.vus || {}), [saison]: { ...(b.vus?.[saison] || {}), [episode]: date } },
    })),
    ecrireMemo: (film, texte) => modifier(film, () => ({ memo: texte.trim().slice(0, MEMO_MAX) })),
    changerEtat: (serie, etat) => modifier(serie, () => ({ etat })),
    daterFilm: (film, date) => modifier(film, () => ({ vuLe: date })),
    noter: (serie, saison, episode, avis) => modifier(serie, b => ({ notes: poser(b.notes, saison, episode, avis) })),
    /** Remplace les dates des visionnages suivants (épisode ou film). */
    changerRevus: (serie, saison, episode, dates) => modifier(serie, b => ({ revus: poser(b.revus, saison, episode, unir(dates)) })),
    changerRevusFilm: (film, dates) => modifier(film, () => ({ revusLe: unir(dates) })),
    // Un épisode vu pour la première fois ce jour-là n'est pas compté deux fois.
    revoirSaison: (serie, saison, date) => modifier(serie, b => ({
      revus: Object.entries(b.vus?.[saison] || {}).filter(([, vuLe]) => vuLe !== date)
        .reduce((r, [e]) => poser(r, saison, e, unir(r?.[saison]?.[e], [date])), b.revus || {}),
    })),
  }), [entrees, importer, modifier, renvoyer, nbAttente]);
}

export const SuiviContext = createContext(null);
export const useSuiviContexte = () => useContext(SuiviContext);
