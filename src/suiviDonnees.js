/* ══════════════════════════════════════════════════
   Suivi personnel : épisodes vus et dates de visionnage.

   Une entrée par titre, rangée dans users/{uid}/suivi/{tv_ID | movie_ID},
   à part du document des listes (limité à 1 Mo, lisible par les amis).
     série : { id, type: "tv", vus: { "2": { "5": "2026-12-30" } }, maj }
     film  : { id, type: "movie", vuLe: "2026-12-30", maj }
   Une date vide ("") veut dire « vu, date inconnue ».

   Une copie locale fait foi tant que Firestore n'a pas confirmé
   (`attente: true`) : une coche hors ligne n'est jamais perdue.
══════════════════════════════════════════════════ */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { collection, doc, onSnapshot, setDoc, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { cleMedia, typeDe } from "./filtres";

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
const DUREE_CACHE_MS = 6 * 60 * 60 * 1000;

// ─── Dates ────────────────────────────────────────────────────────────────────

/** Jour local au format AAAA-MM-JJ (toISOString donnerait la veille après minuit). */
export function jourLocal(d = new Date()) {
  const deux = n => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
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

/** La version distante remplace la locale seulement si elle est plus récente. */
export function fusionnerDistant(local, distant) {
  const res = { ...local };
  let modifie = false;
  for (const [cle, d] of Object.entries(distant)) {
    if (res[cle] && res[cle].maj >= d.maj) continue;
    res[cle] = d;
    modifie = true;
  }
  return modifie ? res : local;
}

/** Reprend le suivi fait en invité sans rien effacer dans le compte. */
export function fusionnerInvite(compte, invite) {
  const res = { ...compte };
  for (const [cle, i] of Object.entries(invite)) {
    const c = res[cle];
    if (!c) { res[cle] = { ...i, attente: true }; continue; }
    const fusion = { ...c, maj: Math.max(c.maj, i.maj) + 1, attente: true };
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

const CLE_INVITE = "swochi_suivi_invite";
const cleLocale = uid => (uid ? `swochi_suivi_${uid}` : CLE_INVITE);

function lire(cle) {
  try {
    const v = JSON.parse(localStorage.getItem(cle) || "{}");
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function ecrire(cle, valeur) {
  try { localStorage.setItem(cle, JSON.stringify(valeur)); return true; } catch { return false; }
}

const versDoc = ({ attente, ...entree }) => entree;

export function useSuivi(uid, surErreur) {
  const [entrees, setEntrees] = useState({});
  const entreesRef  = useRef({});
  const uidRef      = useRef(uid);
  const erreurRef   = useRef(surErreur);
  const dejaSignale = useRef(false);
  erreurRef.current = surErreur;

  const appliquer = useCallback(suivantes => {
    if (suivantes === entreesRef.current) return;
    entreesRef.current = suivantes;
    ecrire(cleLocale(uidRef.current), suivantes);
    setEntrees(suivantes);
  }, []);

  const signaler = useCallback(e => {
    console.error("Synchro du suivi :", e);
    if (dejaSignale.current) return;
    dejaSignale.current = true;
    erreurRef.current?.();
  }, []);

  const pousser = useCallback((cle, entree) => {
    const pour = uidRef.current;
    if (!pour) return;
    setDoc(doc(db, "users", pour, "suivi", cle.replace(":", "_")), versDoc(entree))
      .then(() => {
        const actuelle = entreesRef.current[cle];
        if (uidRef.current !== pour || actuelle?.maj !== entree.maj) return;
        appliquer({ ...entreesRef.current, [cle]: versDoc(actuelle) });
      })
      .catch(signaler);
  }, [appliquer, signaler]);

  useEffect(() => {
    uidRef.current = uid;
    dejaSignale.current = false;
    const depart = lire(cleLocale(uid));
    const invite = uid ? lire(CLE_INVITE) : {};
    entreesRef.current = depart;
    setEntrees(depart);
    if (!uid) return undefined;

    // Premier instantané : le compte d'abord, puis le suivi invité par-dessus,
    // sinon une entrée invité récente masquerait les épisodes déjà en ligne.
    let premier = true;
    return onSnapshot(collection(db, "users", uid, "suivi"), { includeMetadataChanges: true }, snap => {
      // Sans réseau, le premier instantané est vide : attendre celui du serveur.
      if (premier && snap.metadata.fromCache) return;
      const distant = {};
      snap.forEach(d => { distant[d.id.replace("_", ":")] = d.data(); });
      let suivantes = fusionnerDistant(entreesRef.current, distant);
      if (premier && Object.keys(invite).length) {
        suivantes = fusionnerInvite(suivantes, invite);
        if (ecrire(cleLocale(uid), suivantes)) localStorage.removeItem(CLE_INVITE);
      }
      appliquer(suivantes);
      if (!premier) return;
      premier = false;
      for (const [cle, e] of Object.entries(suivantes)) if (e.attente) pousser(cle, e);
    }, signaler);
  }, [uid, appliquer, pousser, signaler]);

  const modifier = useCallback((film, transformer) => {
    const cle = cleMedia(film);
    const avant = entreesRef.current[cle];
    const base = avant || { id: film.id, type: typeDe(film) };
    const entree = { ...base, ...transformer(base), maj: Math.max(Date.now(), (avant?.maj || 0) + 1), attente: true };
    appliquer({ ...entreesRef.current, [cle]: entree });
    pousser(cle, entree);
  }, [appliquer, pousser]);

  /** Import : toutes les entrées d'un coup sur l'appareil, puis par lots vers le compte. */
  const importer = useCallback(async nouvelles => {
    const pour = uidRef.current;
    const cles = Object.keys(nouvelles);
    if (!cles.length) return;
    appliquer({ ...entreesRef.current, ...nouvelles });
    if (!pour) return;
    for (let i = 0; i < cles.length; i += 200) {
      const lot = writeBatch(db), partie = cles.slice(i, i + 200);
      for (const cle of partie) lot.set(doc(db, "users", pour, "suivi", cle.replace(":", "_")), versDoc(nouvelles[cle]));
      await lot.commit();
      if (uidRef.current !== pour) return;
      const suivantes = { ...entreesRef.current };
      for (const cle of partie) if (suivantes[cle]?.maj === nouvelles[cle].maj) suivantes[cle] = versDoc(suivantes[cle]);
      appliquer(suivantes);
    }
  }, [appliquer]);

  return useMemo(() => ({
    entrees,
    importer,
    marquer:   (serie, episodes, date) => modifier(serie, b => ({ vus: ajouterVus(b.vus, episodes, date) })),
    demarquer: (serie, episodes)       => modifier(serie, b => ({ vus: retirerVus(b.vus, episodes) })),
    daterEpisode: (serie, saison, episode, date) => modifier(serie, b => ({
      vus: { ...(b.vus || {}), [saison]: { ...(b.vus?.[saison] || {}), [episode]: date } },
    })),
    daterFilm: (film, date) => modifier(film, () => ({ vuLe: date })),
  }), [entrees, importer, modifier]);
}

export const SuiviContext = createContext(null);
export const useSuiviContexte = () => useContext(SuiviContext);
