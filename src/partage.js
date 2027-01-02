/* ══════════════════════════════════════════════════
   Ce qui est privé, ce qui est partagé, ce qui attend le réseau.

   users/{uid}     privé : e-mail, pseudo, toutes les listes, uids des amis
   partage/{uid}   { aVoir } : lisible par les seuls uids de users/{uid}.amis
   usernames/{p}   { uid }   : pour retrouver quelqu'un par son pseudo exact

   Les amis sont inscrits par le propriétaire lui-même, une fois la demande acceptée
   d'un côté ou de l'autre.
══════════════════════════════════════════════════ */

import { collection, doc, getDoc, getDocsFromServer, query, setDoc, updateDoc, where, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { cleMedia } from "./filtres";

const LISTES = ["aVoir", "enCours", "dejavu", "pasInteresse"];

// ─── Modifications en attente de réseau ───────────────────────────────────────

function placements(listes) {
  const m = new Map();
  for (const liste of LISTES) for (const film of listes[liste] || []) m.set(cleMedia(film), { liste, film });
  return m;
}

/** Ce qui sépare deux états des listes, titre par titre. `liste: null` = retiré. */
export function differences(avant, apres) {
  const a = placements(avant), b = placements(apres), ops = [];
  for (const [cle, { liste, film }] of b) {
    const x = a.get(cle);
    if (!x || x.liste !== liste || x.film.avis !== film.avis) ops.push({ cle, liste, film });
  }
  for (const cle of a.keys()) if (!b.has(cle)) ops.push({ cle, liste: null });
  return ops;
}

/** Rejoue des modifications sur les listes du compte, sans écraser le reste. */
export function rejouer(listes, ops) {
  if (!ops.length) return listes;
  const touches = new Set(ops.map(o => o.cle));
  const res = Object.fromEntries(LISTES.map(l => [l, (listes[l] || []).filter(f => !touches.has(cleMedia(f)))]));
  for (const { liste, film } of ops) if (liste && res[liste]) res[liste].push(film);
  return res;
}

const cleAttente = uid => `swochi_listes_attente_${uid}`;

export function lireAttente(uid) {
  try {
    const v = JSON.parse(localStorage.getItem(cleAttente(uid)) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function ecrireAttente(uid, ops) {
  try {
    if (ops.length) localStorage.setItem(cleAttente(uid), JSON.stringify(ops));
    else localStorage.removeItem(cleAttente(uid));
  } catch { /* stockage plein : l'écriture en ligne reste tentée */ }
}

// ─── Copie locale du compte ───────────────────────────────────────────────────
// Dernier état confirmé par le serveur, pour ouvrir l'app sans réseau. Les
// modifications en attente n'y sont pas : elles se rejouent par-dessus.

const PREFIXE_COPIE = "swochi_compte_";

export function lireCopie(uid) {
  try {
    const v = JSON.parse(localStorage.getItem(PREFIXE_COPIE + uid) || "null");
    return v?.username && v.listes ? v : null;
  } catch {
    return null;
  }
}

export function ecrireCopie(uid, username, listes) {
  try { localStorage.setItem(PREFIXE_COPIE + uid, JSON.stringify({ username, listes })); }
  catch { /* stockage plein : l'ancienne copie reste valable */ }
}

/** Hors connexion, rien d'un compte ne reste sur l'appareil : listes, suivi, listes perso.
    `garderAttente` épargne ce qui n'a pas encore été envoyé. */
export function effacerCopies(garderAttente = false) {
  try {
    for (const cle of Object.keys(localStorage)) {
      if (cle.startsWith(PREFIXE_COPIE)) localStorage.removeItem(cle);
      else if (/^swochi_(listes_attente|suivi|listesPerso)_/.test(cle) && !cle.endsWith("_invite")) {
        const nonEnvoye = cle.startsWith("swochi_listes_attente_") || /"attente":true/.test(localStorage.getItem(cle));
        if (!garderAttente || !nonEnvoye) localStorage.removeItem(cle);
      } else if (!garderAttente && /^swochi_(meta_listes_|calendrier_|saisons_|recherches$)/.test(cle)) localStorage.removeItem(cle); // caches tirés des listes
    }
  } catch { /* stockage indisponible */ }
}

// Un seul document pour les amis : au-delà, seuls les ajouts les plus récents sont partagés.
const MAX_PARTAGE = 3000;
export const pourPartage = aVoir => aVoir.slice(-MAX_PARTAGE);

// ─── Écritures ────────────────────────────────────────────────────────────────

/** Aligne la liste des personnes autorisées à lire mon partage.
    Toujours depuis le serveur : hors ligne, getDocs rend une liste vide sans
    erreur, et tous les amis perdraient l'accès au retour du réseau. */
export async function majAmis(uid, connus = null) {
  const demandes = collection(db, "friendRequests");
  const [envoyees, recues] = await Promise.all([
    getDocsFromServer(query(demandes, where("fromUid", "==", uid))),
    getDocsFromServer(query(demandes, where("toUid", "==", uid), where("status", "==", "accepted"))),
  ]);
  const amis = [...new Set([
    ...envoyees.docs.filter(d => d.data().status === "accepted").map(d => d.data().toUid),
    ...recues.docs.map(d => d.data().fromUid),
  ])].sort();
  if (connus && JSON.stringify([...connus].sort()) === JSON.stringify(amis)) return;
  await updateDoc(doc(db, "users", uid), { amis });
}

/** Met fin à l'amitié dans les deux sens. L'autre personne perd aussitôt
    l'accès à ma liste ; je perds l'accès à la sienne à sa prochaine ouverture. */
export async function retirerAmi(uid, amiUid) {
  const demandes = collection(db, "friendRequests");
  const [envoyees, recues] = await Promise.all([
    getDocsFromServer(query(demandes, where("fromUid", "==", uid))),
    getDocsFromServer(query(demandes, where("toUid", "==", uid))),
  ]);
  const lot = writeBatch(db);
  for (const d of envoyees.docs) if (d.data().toUid === amiUid) lot.delete(d.ref);
  for (const d of recues.docs) if (d.data().fromUid === amiUid) lot.delete(d.ref);
  await lot.commit();
  await majAmis(uid);
}

/** Comptes créés avant la séparation : pseudo réservé, partage créé, amis inscrits. */
export async function preparerPartage(uid, username, aVoir) {
  const pseudo = doc(db, "usernames", username);
  if (!(await getDoc(pseudo)).exists()) await setDoc(pseudo, { uid });
  await setDoc(doc(db, "partage", uid), { aVoir: pourPartage(aVoir) });
  await majAmis(uid); // en dernier : `amis` marque la préparation comme terminée
}

// ─── Lectures ─────────────────────────────────────────────────────────────────

export async function uidDuPseudo(pseudo) {
  const snap = await getDoc(doc(db, "usernames", pseudo));
  return snap.exists() ? snap.data().uid : null;
}

/** Liste « À voir » d'un ami, ou null s'il n'a pas encore ouvert la version avec partage. */
export async function lirePartage(uid) {
  try {
    const snap = await getDoc(doc(db, "partage", uid));
    return snap.exists() ? snap.data().aVoir || [] : null;
  } catch (e) {
    if (e?.code === "permission-denied") return null;
    throw e;
  }
}
