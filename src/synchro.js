/* ══════════════════════════════════════════════════
   Synchro d'une sous-collection privée users/{uid}/{collection},
   commune au suivi et aux listes perso.

   Une entrée modifiée ici porte `attente: true` et `origine`, la version du
   serveur dont elle est partie. Si un autre appareil a changé la même entrée,
   les deux séries de gestes sont réunies : deux épisodes cochés chacun de son
   côté restent cochés, un épisode décoché le reste.
══════════════════════════════════════════════════ */

import { useCallback, useEffect, useRef, useState } from "react";
import { collection, doc, onSnapshot, runTransaction, writeBatch } from "firebase/firestore";
import { db } from "./firebase";
import { cleMedia } from "./filtres";
import { creerReprise } from "./reprise";

const estObjet = v => v !== null && typeof v === "object" && !Array.isArray(v);
const egal = (a, b) => {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => egal(x, b[i]));
  if (!estObjet(a) || !estObjet(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => egal(a[k], b[k]));
};
const cleElement = x => (estObjet(x) ? cleMedia(x) : String(x));

/** Réunit ce qui a changé ici et ailleurs depuis `origine`. Même point changé des deux côtés : ici l'emporte. */
export function reunir(origine, ici, ailleurs) {
  if (egal(ici, origine)) return ailleurs;
  if (egal(ailleurs, origine)) return ici;
  if (ici === undefined || ailleurs === undefined) {
    // Vidé d'un côté, complété de l'autre (dernier épisode d'une saison décoché) : on regarde dedans.
    if (!estObjet(origine) || !(estObjet(ici) || estObjet(ailleurs))) return ici;
    const reste = reunir(origine, ici || {}, ailleurs || {});
    return Object.keys(reste).length ? reste : undefined;
  }
  if (estObjet(ici) && estObjet(ailleurs)) {
    const res = {};
    for (const k of new Set([...Object.keys(ailleurs), ...Object.keys(ici)])) {
      const v = reunir(origine?.[k], ici[k], ailleurs[k]);
      if (v !== undefined) res[k] = v;
    }
    return res;
  }
  if (Array.isArray(ici) && Array.isArray(ailleurs)) {
    const avant = new Set((origine || []).map(cleElement)), gardes = new Set(ici.map(cleElement));
    const deja = new Set(ailleurs.map(cleElement));
    return [
      ...ailleurs.filter(x => gardes.has(cleElement(x)) || !avant.has(cleElement(x))),
      ...ici.filter(x => !avant.has(cleElement(x)) && !deja.has(cleElement(x))),
    ];
  }
  return ici;
}

const versDoc = ({ attente, origine, ...entree }) => entree;
const contenu = entree => { if (!entree) return undefined; const { maj, ...reste } = versDoc(entree); return reste; };

/** Gestes de `locale` reportés sur `distante` ; `maj` avance toujours. */
function reporter(origine, locale, distante) {
  return { ...reunir(contenu(origine), contenu(locale), contenu(distante)), maj: Math.max(locale.maj, distante.maj + 1) };
}

/** Accueille l'état du serveur sans perdre ce qui attend encore d'être envoyé. */
export function fusionnerDistant(local, distant) {
  const res = { ...local };
  let modifie = false;
  for (const [cle, d] of Object.entries(distant)) {
    const l = res[cle];
    if (l?.attente && l.origine) {
      if (l.origine.maj === d.maj) continue;
      res[cle] = { ...reporter(l.origine, l, d), attente: true, origine: d };
    } else if (l?.attente) {
      // Créée ici (ou notée par une version sans `origine`) : on ajoute, sans rien retirer.
      res[cle] = { ...reporter(undefined, l, d), attente: true, origine: d };
    } else if (l && l.maj >= d.maj) continue;
    else res[cle] = d;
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

  // Un envoi à la fois par entrée ; il relit le compte pour y réunir les gestes.
  const envoisRef = useRef(new Set());
  const pousser = useCallback(async cle => {
    const pour = uidRef.current, envois = envoisRef.current;
    if (!pour || envois.has(`${pour} ${cle}`)) return;
    envois.add(`${pour} ${cle}`);
    try {
      while (uidRef.current === pour && entreesRef.current[cle]?.attente) {
        const partie = entreesRef.current[cle];
        const ref = doc(db, "users", pour, nom, cle.replace(":", "_"));
        const ecrite = await runTransaction(db, async tx => {
          const snap = await tx.get(ref);
          const e = snap.exists() ? reporter(partie.origine, partie, snap.data()) : versDoc(partie);
          tx.set(ref, e);
          return e;
        });
        if (uidRef.current !== pour) return;
        const actuelle = entreesRef.current[cle];
        appliquer({ ...entreesRef.current, [cle]: egal(contenu(actuelle), contenu(partie)) || !actuelle
          ? ecrite
          : { ...reporter(partie, actuelle, ecrite), attente: true, origine: ecrite } });
      }
      if (!nbAttente()) { repriseRef.current.fini(); dejaSignale.current = false; }
    } catch (e) {
      if (uidRef.current === pour) signaler(e);
    } finally {
      envois.delete(`${pour} ${cle}`);
    }
  }, [appliquer, signaler, nbAttente, nom]);

  // Quatre envois de front au plus : un gros import interrompu en laisse des centaines.
  const renvoyer = useCallback(async () => {
    const pour = uidRef.current;
    if (!pour) return;
    const cles = Object.keys(entreesRef.current).filter(c => entreesRef.current[c].attente);
    const suivant = async () => { while (cles.length && uidRef.current === pour) await pousser(cles.shift()); };
    await Promise.all([1, 2, 3, 4].map(suivant));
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
      // Effacée du compte ailleurs : elle part d'ici aussi, sauf gestes pas encore envoyés.
      if (!snap.metadata.fromCache) {
        const effacees = premier
          ? Object.keys(suivantes).filter(c => !distant[c])
          : snap.docChanges().filter(c => c.type === "removed").map(c => c.doc.id.replace("_", ":"));
        const partantes = effacees.filter(c => suivantes[c] && !suivantes[c].attente);
        if (partantes.length) suivantes = Object.fromEntries(Object.entries(suivantes).filter(([c]) => !partantes.includes(c)));
      }
      if (premier && Object.keys(invite).length) {
        suivantes = fusionnerInvite(suivantes, invite);
        if (ecrire(cleLocale(nom, uid), suivantes)) localStorage.removeItem(cleLocale(nom));
      }
      appliquer(suivantes);
      if (!premier) return;
      premier = false;
      renvoyer();
    }, signaler);
    return () => { desabonner(); reprise.fini(); };
  }, [uid, nom, fusionnerInvite, appliquer, renvoyer, signaler]);

  const modifier = useCallback((cle, neuve, transformer) => {
    const avant = entreesRef.current[cle];
    const base = avant || neuve;
    const entree = { ...base, ...transformer(base), maj: Math.max(Date.now(), (avant?.maj || 0) + 1), attente: true };
    const origine = avant?.attente ? avant.origine : avant && versDoc(avant);
    if (origine) entree.origine = origine;
    appliquer({ ...entreesRef.current, [cle]: entree });
    pousser(cle);
  }, [appliquer, pousser]);

  /** Import : toutes les entrées d'un coup sur l'appareil, puis par lots vers le compte. */
  const importer = useCallback(async nouvelles => {
    const pour = uidRef.current;
    const cles = Object.keys(nouvelles);
    if (!cles.length) return;
    const avecOrigine = Object.fromEntries(Object.entries(nouvelles).map(([cle, e]) => {
      const avant = entreesRef.current[cle];
      return [cle, avant && !avant.attente ? { ...e, origine: versDoc(avant) } : e];
    }));
    appliquer({ ...entreesRef.current, ...avecOrigine });
    if (!pour) return;
    for (let i = 0; i < cles.length; i += 200) {
      const lot = writeBatch(db), partie = cles.slice(i, i + 200);
      for (const cle of partie) lot.set(doc(db, "users", pour, nom, cle.replace(":", "_")), versDoc(nouvelles[cle]));
      try {
        await lot.commit();
      } catch (e) { // gardé sur l'appareil : la reprise automatique l'enverra
        if (uidRef.current === pour) signaler(e);
        return;
      }
      if (uidRef.current !== pour) return;
      const suivantes = { ...entreesRef.current };
      for (const cle of partie) if (suivantes[cle]?.maj === nouvelles[cle].maj) suivantes[cle] = versDoc(suivantes[cle]);
      appliquer(suivantes);
    }
  }, [appliquer, signaler, nom]);

  return {
    entrees, modifier, importer, renvoyer,
    /** Modifications pas encore confirmées par le serveur (aucune sans compte). */
    nbAttente: useCallback(() => (uidRef.current ? nbAttente() : 0), [nbAttente]),
  };
}
