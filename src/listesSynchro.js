/* ══════════════════════════════════════════════════
   Synchro de users/{uid}.listes, champ unique que plusieurs appareils
   modifient (et que la version 1.4 réécrit en entier).

   `base`   : dernier état connu du serveur
   `listes` : ce que voit l'utilisateur = base + modifications pas encore envoyées
   Un envoi relit toujours le compte et n'y rejoue que ces modifications : ce
   qu'un autre appareil a changé entre-temps reste. Le rejouer deux fois ne
   change rien, un envoi dont la réponse s'est perdue peut donc repartir.
══════════════════════════════════════════════════ */

import { doc, onSnapshot, runTransaction } from "firebase/firestore";
import { db } from "./firebase";
import { compacterListes, normaliserListes } from "./listes";
import { differences, ecrireAttente, ecrireCopie, rejouer } from "./partage";
import { creerReprise } from "./reprise";

const DUREE_MAX_MS = 45000; // au-delà, l'envoi est tenu pour perdu et recommence

/** Relit le compte, y rejoue `ops`, écrit ; rend les listes obtenues. */
function rejouerEnLigne(uid, ops, estPerime) {
  return runTransaction(db, async tx => {
    const ref = doc(db, "users", uid);
    const snap = await tx.get(ref);
    if (estPerime()) throw new Error("envoi abandonné");
    if (!snap.exists()) throw new Error("compte introuvable");
    const avant = normaliserListes(snap.data().listes);
    const apres = compacterListes(rejouer(avant, ops));
    tx.update(ref, { listes: apres });
    // Listes privées et copie partagée partent ensemble : jamais l'une sans l'autre.
    if (differences({ aVoir: avant.aVoir }, { aVoir: apres.aVoir }).length) tx.set(doc(db, "partage", uid), { aVoir: apres.aVoir });
    return apres;
  });
}

/**
 * `ops` : modifications retrouvées sur l'appareil, pas encore envoyées.
 * `surDistant(listes)` : un autre appareil a changé quelque chose.
 * `surEchec()` : premier envoi raté d'une série. `surEtat(nb)` : modifications en attente.
 */
export function creerSynchroListes({ uid, username, base, ops = [], surDistant, surEchec, surEtat = () => {} }) {
  let confirmees = base;
  let listes = rejouer(base, ops);
  let enLigne = false;      // rien ne part tant que le compte n'a pas été joint
  let envoi = null;         // { ops, recue } pendant un envoi
  let encore = false;
  let arretee = false;
  let signale = false;
  let desabonner = null;
  const reprise = creerReprise(() => envoyer());

  const attente = () => differences(confirmees, listes);
  function noter() {
    const reste = attente();
    ecrireAttente(uid, reste);
    surEtat(reste.length);
  }

  // Nouvel état du serveur : les modifications pas encore envoyées repassent par-dessus.
  function rebaser(nouvelleBase) {
    const suivantes = rejouer(nouvelleBase, attente());
    const change = differences(listes, suivantes).length > 0;
    confirmees = nouvelleBase;
    if (change) listes = suivantes;
    ecrireCopie(uid, username, compacterListes(confirmees));
    noter();
    if (change) surDistant(listes);
  }

  async function envoyer() {
    if (arretee || !enLigne) return;
    if (envoi) { encore = true; return; }
    const aEnvoyer = attente();
    if (!aEnvoyer.length) { reprise.fini(); return; }
    const ceci = envoi = { ops: aEnvoyer, recue: null };
    encore = false;
    let minuteur;
    try {
      const obtenues = await Promise.race([
        rejouerEnLigne(uid, aEnvoyer, () => arretee || envoi !== ceci),
        new Promise((_, rejeter) => { minuteur = setTimeout(() => rejeter(new Error("envoi trop long")), DUREE_MAX_MS); }),
      ]);
      if (arretee) return;
      envoi = null;
      signale = false;
      reprise.fini();
      rebaser(obtenues);
      // État reçu pendant l'envoi : postérieur seulement s'il contient déjà cet envoi.
      if (ceci.recue && rejouerSansEffet(ceci.recue, aEnvoyer)) rebaser(ceci.recue);
      envoyer();
    } catch (e) {
      if (arretee) return;
      envoi = null;
      console.error("Envoi des listes :", e);
      if (!signale) { signale = true; surEchec?.(); }
      reprise.echec();
      if (encore) { encore = false; envoyer(); }
    } finally {
      clearTimeout(minuteur);
    }
  }

  return {
    listes: () => listes,
    nbAttente: () => attente().length,
    modifier(nouvelles) {
      listes = nouvelles;
      noter();
      envoyer();
    },
    /** Compte joint : part de son état réel, puis écoute les autres appareils. */
    joindre(baseServeur) {
      enLigne = true;
      rebaser(baseServeur);
      envoyer();
      desabonner?.();
      desabonner = onSnapshot(doc(db, "users", uid), { includeMetadataChanges: true }, snap => {
        if (arretee || snap.metadata.fromCache || snap.metadata.hasPendingWrites || !snap.exists()) return;
        const recue = normaliserListes(snap.data().listes);
        if (envoi) envoi.recue = recue;
        else if (differences(confirmees, recue).length) rebaser(recue);
      }, e => console.error("Écoute des listes :", e));
    },
    envoyer,
    arreter() {
      arretee = true;
      desabonner?.();
      reprise.fini();
    },
  };
}

const rejouerSansEffet = (listes, ops) => !differences(listes, rejouer(listes, ops)).length;
