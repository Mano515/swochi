/* Suppression définitive du compte : données d'abord, compte ensuite. */

import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import {
  EmailAuthProvider, GoogleAuthProvider, deleteUser, reauthenticateWithCredential, reauthenticateWithPopup,
} from "firebase/auth";
import { collection, deleteDoc, doc, getDocsFromServer, query, where, writeBatch } from "firebase/firestore";
import { auth, db } from "./firebase";
import { refBlocs, refSauvegarde } from "./blocsListes";
import { estNatif } from "./native";

export const connexionParMotDePasse = user => Boolean(user?.providerData?.some(p => p.providerId === "password"));

/** Firebase exige une connexion récente ; c'est aussi la confirmation de l'identité. */
async function confirmerIdentite(user, motDePasse) {
  if (connexionParMotDePasse(user)) {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, motDePasse));
  } else if (estNatif) {
    const { credential } = await FirebaseAuthentication.signInWithGoogle();
    if (!credential?.idToken) throw new Error("aucun jeton reçu");
    await reauthenticateWithCredential(user, GoogleAuthProvider.credential(credential.idToken));
  } else {
    await reauthenticateWithPopup(user, new GoogleAuthProvider());
  }
}

async function supprimerTout(refs) {
  for (let i = 0; i < refs.length; i += 400) {
    const lot = writeBatch(db);
    refs.slice(i, i + 400).forEach(r => lot.delete(r));
    await lot.commit();
  }
}

export async function supprimerDonnees(uid, username) {
  const demandes = collection(db, "friendRequests");
  const [envoyees, recues, suivi, perso, titres] = await Promise.all([
    getDocsFromServer(query(demandes, where("fromUid", "==", uid))),
    getDocsFromServer(query(demandes, where("toUid", "==", uid))),
    getDocsFromServer(collection(db, "users", uid, "suivi")),
    getDocsFromServer(collection(db, "users", uid, "listesPerso")),
    // Refusé tant que les règles ne connaissent pas ces blocs : il n'y en a alors aucun.
    getDocsFromServer(refBlocs(uid)).catch(e => { if (e?.code === "permission-denied") return { docs: [] }; throw e; }),
  ]);
  await deleteDoc(doc(db, "partage", uid)); // plus personne ne lit la liste pendant la suite
  await supprimerTout([...envoyees.docs, ...recues.docs, ...suivi.docs, ...perso.docs, ...titres.docs].map(d => d.ref));
  if (titres.docs.length) await deleteDoc(refSauvegarde(uid));
  await supprimerTout([doc(db, "users", uid), ...(username ? [doc(db, "usernames", username)] : [])]);
}

export async function supprimerCompte(username, motDePasse) {
  const user = auth.currentUser;
  const { uid } = user;
  await confirmerIdentite(user, motDePasse);
  await supprimerDonnees(uid, username);
  await deleteUser(user);
  try {
    for (const cle of Object.keys(localStorage)) if (cle.startsWith("swochi_") && cle.endsWith(uid)) localStorage.removeItem(cle);
  } catch { /* stockage indisponible */ }
  if (estNatif) await FirebaseAuthentication.signOut().catch(() => {});
}
