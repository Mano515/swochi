/* ══════════════════════════════════════════════════
   Synchro des listes d'un compte, que plusieurs appareils modifient (et que la
   version 1.4 réécrit en entier). Rangement des titres : blocsListes.js.

   `base`   : dernier état connu du serveur
   `listes` : ce que voit l'utilisateur = base + modifications pas encore envoyées
   Un envoi relit toujours le compte et n'y rejoue que ces modifications : ce
   qu'un autre appareil a changé entre-temps reste. Le rejouer deux fois ne
   change rien, un envoi dont la réponse s'est perdue peut donc repartir.
══════════════════════════════════════════════════ */

import { deleteField, doc, onSnapshot, runTransaction } from "firebase/firestore";
import { db } from "./firebase";
import { blocDe, depuisBlocs, enBlocs, NB_BLOCS, refBloc, refBlocs, refSauvegarde, rejouerBloc, tropGros } from "./blocsListes";
import { compacterListes, normaliserListes } from "./listes";
import { differences, ecrireAttente, ecrireCopie, pourPartage, rejouer } from "./partage";
import { creerReprise } from "./reprise";

const DUREE_MAX_MS = 45000; // au-delà, l'envoi est tenu pour perdu et recommence

const compacterOps = ops => ops.map(o => {
  if (!o.liste) return o;
  const [film] = compacterListes({ [o.liste]: [o.film] })[o.liste];
  return { ...o, film };
});

/** Relit le compte, y rejoue `ops`, écrit ; rend les listes obtenues.
    `connues` : dernier état connu ici, complété par l'écoute des blocs (format 2). */
function rejouerEnLigne(uid, ops, connues, blocsPermis, estPerime) {
  return runTransaction(db, async tx => {
    const ref = doc(db, "users", uid), partage = doc(db, "partage", uid);
    const snap = await tx.get(ref);
    if (estPerime()) throw new Error("envoi abandonné");
    if (!snap.exists()) throw new Error("compte introuvable");
    const donnees = snap.data();

    if (donnees.format === 2) {
      // Ce qu'une ancienne version a posé dans `listes` depuis : des ajouts à reprendre.
      const parCle = new Map(differences({}, normaliserListes(donnees.listes)).map(o => [o.cle, o]));
      for (const o of ops) parCle.set(o.cle, o);
      const toutes = compacterOps([...parCle.values()]);
      const noms = [...new Set(toutes.map(o => blocDe(o.cle)))];
      const [lu, ...blocs] = await Promise.all([tx.get(partage), ...noms.map(n => tx.get(refBloc(uid, n)))]);
      if (estPerime()) throw new Error("envoi abandonné");
      blocs.forEach((b, i) => {
        if (!b.exists()) throw new Error("bloc introuvable");
        tx.set(refBloc(uid, noms[i]), { films: rejouerBloc(b.data().films || [], toutes.filter(o => blocDe(o.cle) === noms[i])) });
      });
      if (donnees.listes) tx.update(ref, { listes: deleteField() });
      const avant = { aVoir: lu.exists() ? lu.data().aVoir || [] : connues.aVoir };
      const apres = rejouer(avant, toutes.map(o => (o.liste === "aVoir" ? o : { ...o, liste: null })));
      if (!lu.exists() || differences(avant, { aVoir: apres.aVoir }).length) tx.set(partage, { aVoir: pourPartage(apres.aVoir) });
      return compacterListes(rejouer(connues, toutes));
    }

    const avant = normaliserListes(donnees.listes);
    const apres = compacterListes(rejouer(avant, ops));
    if (blocsPermis && tropGros(apres)) {
      tx.set(refSauvegarde(uid), { listes: avant, le: Date.now() });
      for (const [n, films] of Object.entries(enBlocs(apres))) tx.set(refBloc(uid, n), { films });
      tx.update(ref, { format: 2, listes: deleteField() });
    } else {
      tx.update(ref, { listes: apres });
    }
    // Listes privées et copie partagée partent ensemble : jamais l'une sans l'autre.
    if (differences({ aVoir: avant.aVoir }, { aVoir: apres.aVoir }).length) tx.set(partage, { aVoir: pourPartage(apres.aVoir) });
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
  let desabonner = null, desabonnerBlocs = null;
  let blocsPermis = true;   // faux si les règles du serveur ne les connaissent pas encore
  let aReprendre = false;   // une ancienne version a écrit dans `listes` après le passage aux blocs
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

  function recevoir(recue) {
    if (envoi) envoi.recue = recue;
    else if (differences(confirmees, recue).length) rebaser(recue);
  }

  function ecouterBlocs() {
    desabonnerBlocs = onSnapshot(refBlocs(uid), { includeMetadataChanges: true }, snap => {
      if (arretee || snap.metadata.fromCache || snap.metadata.hasPendingWrites || snap.size < NB_BLOCS) return;
      recevoir(depuisBlocs(snap.docs.map(d => d.data().films || [])));
    }, e => console.error("Écoute des titres :", e));
  }

  async function envoyer() {
    if (arretee || !enLigne) return;
    if (envoi) { encore = true; return; }
    const aEnvoyer = attente();
    if (!aEnvoyer.length && !aReprendre) { reprise.fini(); return; }
    const ceci = envoi = { ops: aEnvoyer, recue: null };
    encore = false;
    let minuteur;
    try {
      const obtenues = await Promise.race([
        rejouerEnLigne(uid, aEnvoyer, confirmees, blocsPermis, () => arretee || envoi !== ceci),
        new Promise((_, rejeter) => { minuteur = setTimeout(() => rejeter(new Error("envoi trop long")), DUREE_MAX_MS); }),
      ]);
      if (arretee) return;
      envoi = null;
      aReprendre = false;
      signale = false;
      reprise.fini();
      rebaser(obtenues);
      // État reçu pendant l'envoi : postérieur seulement s'il contient déjà cet envoi.
      if (ceci.recue && rejouerSansEffet(ceci.recue, aEnvoyer)) rebaser(ceci.recue);
      envoyer();
    } catch (e) {
      if (arretee) return;
      envoi = null;
      if (e?.code === "permission-denied" && blocsPermis) { blocsPermis = false; envoyer(); return; }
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
      desabonnerBlocs?.();
      desabonnerBlocs = null;
      desabonner = onSnapshot(doc(db, "users", uid), { includeMetadataChanges: true }, snap => {
        if (arretee || snap.metadata.fromCache || snap.metadata.hasPendingWrites || !snap.exists()) return;
        const donnees = snap.data();
        if (donnees.format !== 2) { recevoir(normaliserListes(donnees.listes)); return; }
        if (!desabonnerBlocs) ecouterBlocs();
        if (donnees.listes) { aReprendre = true; envoyer(); }
      }, e => console.error("Écoute des listes :", e));
    },
    envoyer,
    arreter() {
      arretee = true;
      desabonner?.();
      desabonnerBlocs?.();
      reprise.fini();
    },
  };
}

const rejouerSansEffet = (listes, ops) => !differences(listes, rejouer(listes, ops)).length;
