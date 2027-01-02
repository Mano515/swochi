/* ══════════════════════════════════════════════════
   Où sont rangées les listes d'un compte.

   Format 1 : tout dans users/{uid}.listes. Simple, lu par toutes les versions,
   mais un document Firestore s'arrête à 1 Mio (environ 5 000 titres).
   Format 2 : 16 blocs, users/{uid}/titres/{0..15}. Un geste ne touche que le
   bloc de son titre.

   Le passage de 1 à 2 se fait tout seul, dans l'envoi qui dépasse SEUIL_OCTETS.
   L'ancien champ est alors copié dans users/{uid}/sauvegarde/listes puis retiré.
   Une version plus ancienne qui l'écrirait encore n'y mettrait que ses ajouts :
   ils sont repris, puis le champ est vidé (voir listesSynchro.js).
══════════════════════════════════════════════════ */

import { collection, doc, getDocsFromServer } from "firebase/firestore";
import { db } from "./firebase";
import { cleMedia } from "./filtres";
import { normaliserListes } from "./listes";

export const NB_BLOCS = 16;
export const SEUIL_OCTETS = 600000;

const NOMS = ["aVoir", "enCours", "dejavu", "pasInteresse"];

export const refBlocs = uid => collection(db, "users", uid, "titres");
export const refBloc = (uid, bloc) => doc(db, "users", uid, "titres", bloc);
export const refSauvegarde = uid => doc(db, "users", uid, "sauvegarde", "listes");
export const blocDe = cle => String((Number(cle.split(":")[1]) || 0) % NB_BLOCS);

/** Trop gros pour rester dans un seul document ? */
export const tropGros = listes => JSON.stringify(listes).length > SEUIL_OCTETS;

/** `l` : liste. `n` : rang, pour retrouver l'ordre d'ajout entre les blocs. */
export function enBlocs(listes) {
  const blocs = Object.fromEntries(Array.from({ length: NB_BLOCS }, (_, i) => [String(i), []]));
  let n = 0;
  for (const l of NOMS) for (const film of listes[l] || []) blocs[blocDe(cleMedia(film))].push({ ...film, l, n: n++ });
  return blocs;
}

export function depuisBlocs(blocs) {
  const res = normaliserListes(null);
  for (const { l, n, ...film } of blocs.flat().sort((a, b) => (a.n || 0) - (b.n || 0))) if (res[l]) res[l].push(film);
  return res;
}

/** Gestes `ops` appliqués à un bloc. Les nouveaux venus passent en dernier. */
export function rejouerBloc(films, ops, maintenant = Date.now()) {
  const touches = new Set(ops.map(o => o.cle));
  return [
    ...films.filter(f => !touches.has(cleMedia(f))),
    ...ops.filter(o => o.liste).map((o, i) => ({ ...o.film, l: o.liste, n: maintenant + i })),
  ];
}

/** Listes d'un compte dont on vient de lire la fiche `donnees`. */
export async function lireListes(uid, donnees) {
  if (donnees?.format !== 2) return normaliserListes(donnees?.listes);
  const snap = await getDocsFromServer(refBlocs(uid));
  if (snap.size < NB_BLOCS) throw new Error("listes incomplètes");
  return depuisBlocs(snap.docs.map(d => d.data().films || []));
}
