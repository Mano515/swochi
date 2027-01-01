/* ══════════════════════════════════════════════════
   Synchro d'une sous-collection privée users/{uid}/{collection},
   commune au suivi et aux listes perso.

   Une copie locale fait foi tant que Firestore n'a pas confirmé
   (`attente: true`) : une modification hors ligne n'est jamais perdue.
══════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from "react";
import { collection, doc, onSnapshot, setDoc, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { creerReprise } from "./reprise";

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

const cleLocale = (nom, uid) => `swochi_${nom}_${uid || "invite"}`;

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

/** `nom` : collection Firestore et clé locale. `fusionnerInvite(compte, invite)` reprend ce qui a été fait sans compte. */
export function useSynchro(nom, uid, fusionnerInvite, surErreur) {
  const [entrees, setEntrees] = useState({});
  const entreesRef  = useRef({});
  const uidRef      = useRef(uid);
  const erreurRef   = useRef(surErreur);
  const dejaSignale = useRef(false);
  erreurRef.current = surErreur;

  const appliquer = useCallback(suivantes => {
    if (suivantes === entreesRef.current) return;
    entreesRef.current = suivantes;
    ecrire(cleLocale(nom, uidRef.current), suivantes);
    setEntrees(suivantes);
  }, [nom]);

  const nbAttente = useCallback(() => Object.values(entreesRef.current).filter(e => e.attente).length, []);

  const repriseRef = useRef(null);
  if (!repriseRef.current) repriseRef.current = creerReprise(() => renvoyerRef.current());
  const renvoyerRef = useRef(() => {});

  const signaler = useCallback(e => {
    console.error(`Synchro ${nom} :`, e);
    if (uidRef.current) repriseRef.current.echec();
    if (dejaSignale.current) return;
    dejaSignale.current = true;
    erreurRef.current?.();
  }, [nom]);

  const pousser = useCallback((cle, entree) => {
    const pour = uidRef.current;
    if (!pour) return;
    setDoc(doc(db, "users", pour, nom, cle.replace(":", "_")), versDoc(entree))
      .then(() => {
        const actuelle = entreesRef.current[cle];
        if (uidRef.current !== pour || actuelle?.maj !== entree.maj) return;
        appliquer({ ...entreesRef.current, [cle]: versDoc(actuelle) });
        if (!nbAttente()) { repriseRef.current.fini(); dejaSignale.current = false; }
      })
      .catch(signaler);
  }, [appliquer, signaler, nbAttente, nom]);

  const renvoyer = useCallback(() => {
    if (!uidRef.current) return;
    for (const [cle, e] of Object.entries(entreesRef.current)) if (e.attente) pousser(cle, e);
  }, [pousser]);
  renvoyerRef.current = renvoyer;

  useEffect(() => {
    uidRef.current = uid;
    dejaSignale.current = false;
    const depart = lire(cleLocale(nom, uid));
    const invite = uid ? lire(cleLocale(nom)) : {};
    entreesRef.current = depart;
    setEntrees(depart);
    if (!uid) return undefined;

    // Premier instantané : le compte d'abord, puis le suivi invité par-dessus,
    // sinon une entrée invité récente masquerait les épisodes déjà en ligne.
    let premier = true;
    const reprise = repriseRef.current;
    const desabonner = onSnapshot(collection(db, "users", uid, nom), { includeMetadataChanges: true }, snap => {
      // Sans réseau, le premier instantané est vide : attendre celui du serveur.
      if (premier && snap.metadata.fromCache) return;
      const distant = {};
      snap.forEach(d => { distant[d.id.replace("_", ":")] = d.data(); });
      let suivantes = fusionnerDistant(entreesRef.current, distant);
      if (premier && Object.keys(invite).length) {
        suivantes = fusionnerInvite(suivantes, invite);
        if (ecrire(cleLocale(nom, uid), suivantes)) localStorage.removeItem(cleLocale(nom));
      }
      appliquer(suivantes);
      if (!premier) return;
      premier = false;
      for (const [cle, e] of Object.entries(suivantes)) if (e.attente) pousser(cle, e);
    }, signaler);
    return () => { desabonner(); reprise.fini(); };
  }, [uid, nom, fusionnerInvite, appliquer, pousser, signaler]);

  const modifier = useCallback((cle, neuve, transformer) => {
    const avant = entreesRef.current[cle];
    const base = avant || neuve;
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
      for (const cle of partie) lot.set(doc(db, "users", pour, nom, cle.replace(":", "_")), versDoc(nouvelles[cle]));
      await lot.commit();
      if (uidRef.current !== pour) return;
      const suivantes = { ...entreesRef.current };
      for (const cle of partie) if (suivantes[cle]?.maj === nouvelles[cle].maj) suivantes[cle] = versDoc(suivantes[cle]);
      appliquer(suivantes);
    }
  }, [appliquer, nom]);

  return {
    entrees, modifier, importer, renvoyer,
    /** Modifications pas encore confirmées par le serveur (aucune sans compte). */
    nbAttente: useCallback(() => (uidRef.current ? nbAttente() : 0), [nbAttente]),
  };
}
