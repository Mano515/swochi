/* Règles Firestore, contre l'émulateur local (jamais la production).
   firebase emulators:exec --only firestore --project demo-swochi "node tests-regles/regles.test.mjs"
   API REST (lite) : mêmes règles, refus sans nouvelles tentatives.
   Sur un Windows en français, lancer Java avec JAVA_TOOL_OPTIONS=-Duser.language=en,
   sinon l'émulateur répond "Internal Server Error" à la place d'un refus. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { initializeApp } from "firebase/app";
import {
  addDoc, collection, connectFirestoreEmulator, deleteDoc, doc, getDoc, getDocs, getFirestore, query,
  runTransaction, serverTimestamp, setDoc, setLogLevel, terminate, updateDoc, where, writeBatch,
} from "firebase/firestore/lite";

const [hote, port] = (process.env.FIRESTORE_EMULATOR_HOST || "").split(":");
if (!port) throw new Error("À lancer dans l'émulateur uniquement");

setLogLevel("silent"); // les refus attendus rempliraient la console
const ouverts = [];
function client(uid) {
  const db = getFirestore(initializeApp({ projectId: "demo-swochi", apiKey: "x" }, uid || "anonyme"));
  connectFirestoreEmulator(db, hote, Number(port), uid ? { mockUserToken: { sub: uid } } : {});
  ouverts.push(db);
  return db;
}
after(() => Promise.all(ouverts.map(terminate)));
const alice = client("alice"), bob = client("bob"), eve = client("eve"), anonyme = client(null);
const refuse = p => assert.rejects(p, e => e.code === "permission-denied");
const film = { id: 1, title: "Film" };

before(async () => {
  for (const [db, uid] of [[alice, "alice"], [bob, "bob"], [eve, "eve"]]) {
    await runTransaction(db, async tx => {
      const pseudo = doc(db, "usernames", uid);
      if ((await tx.get(pseudo)).exists()) throw new Error("pris");
      tx.set(pseudo, { uid });
      tx.set(doc(db, "users", uid), { email: `${uid}@exemple.test`, username: uid, listes: { aVoir: [film] }, amis: [] });
      tx.set(doc(db, "partage", uid), { aVoir: [film] });
    });
  }
});

test("la fiche privée n'est lisible que par son propriétaire", async () => {
  assert.equal((await getDoc(doc(alice, "users/alice"))).data().email, "alice@exemple.test");
  for (const db of [bob, eve, anonyme]) await refuse(getDoc(doc(db, "users/alice")));
  await refuse(getDocs(collection(eve, "users")));
  await refuse(getDocs(query(collection(eve, "users"), where("username", "==", "alice"))));
  await refuse(updateDoc(doc(eve, "users/alice"), { amis: ["eve"] }));
});

test("le suivi reste privé", async () => {
  await setDoc(doc(alice, "users/alice/suivi/tv_1"), { id: 1 });
  assert.equal((await getDocs(collection(alice, "users/alice/suivi"))).size, 1);
  await refuse(getDocs(collection(bob, "users/alice/suivi")));
  await refuse(setDoc(doc(bob, "users/alice/suivi/tv_2"), { id: 2 }));
});

test("les blocs de titres et leur sauvegarde restent privés", async () => {
  for (const chemin of ["titres/3", "sauvegarde/listes"]) {
    await setDoc(doc(alice, `users/alice/${chemin}`), { films: [film] });
    assert.ok((await getDoc(doc(alice, `users/alice/${chemin}`))).exists());
    for (const db of [bob, anonyme]) {
      await refuse(getDoc(doc(db, `users/alice/${chemin}`)));
      await refuse(setDoc(doc(db, `users/alice/${chemin}`), { films: [] }));
    }
  }
});

test("un pseudo exact se trouve, la liste des inscrits non", async () => {
  assert.equal((await getDoc(doc(eve, "usernames/alice"))).data().uid, "alice");
  await refuse(getDocs(collection(eve, "usernames")));
  await refuse(getDoc(doc(anonyme, "usernames/alice")));
  await refuse(setDoc(doc(eve, "usernames/alice"), { uid: "eve" }));
  await refuse(setDoc(doc(eve, "usernames/autre"), { uid: "alice" }));
});

test("le partage s'ouvre aux amis inscrits par le propriétaire, et à eux seuls", async () => {
  for (const db of [bob, eve, anonyme]) await refuse(getDoc(doc(db, "partage/alice")));
  const demande = await addDoc(collection(alice, "friendRequests"),
    { fromUid: "alice", fromUsername: "alice", toUid: "bob", toUsername: "bob", status: "pending" });
  await updateDoc(doc(alice, "users/alice"), { amis: ["bob"] });
  await updateDoc(doc(bob, "friendRequests", demande.id), { status: "accepted" });
  await updateDoc(doc(bob, "users/bob"), { amis: ["alice"] });
  assert.equal((await getDoc(doc(bob, "partage/alice"))).data().aVoir.length, 1);
  assert.equal((await getDoc(doc(alice, "partage/bob"))).data().aVoir.length, 1);
  await refuse(getDoc(doc(eve, "partage/alice")));
  await refuse(getDocs(collection(bob, "partage")));
  await refuse(setDoc(doc(bob, "partage/alice"), { aVoir: [] }));
  await updateDoc(doc(alice, "users/alice"), { amis: [] });
  await refuse(getDoc(doc(bob, "partage/alice")));
});

test("une demande acceptée ouvre la liste de son auteur, une demande fabriquée non", async () => {
  const demande = (de, vers) => ({ fromUid: de, fromUsername: de, toUid: vers, toUsername: vers, status: "pending" });
  const vraie = doc(alice, "friendRequests/alice_bob");
  await setDoc(vraie, demande("alice", "bob"));
  await refuse(getDoc(doc(bob, "partage/alice"))); // pas encore acceptée
  await updateDoc(doc(bob, "friendRequests/alice_bob"), { status: "accepted" });
  assert.equal((await getDoc(doc(bob, "partage/alice"))).exists(), true);
  await deleteDoc(vraie);
  await refuse(getDoc(doc(bob, "partage/alice")));

  // Eve prend l'identifiant « alice_eve » pour une demande d'elle à Bob, que Bob accepte.
  await setDoc(doc(eve, "friendRequests/alice_eve"), demande("eve", "bob"));
  await updateDoc(doc(bob, "friendRequests/alice_eve"), { status: "accepted" });
  await refuse(getDoc(doc(eve, "partage/alice")));
  await deleteDoc(doc(eve, "friendRequests/alice_eve"));
});

test("un compte d'avant la séparation se prépare tout seul", async () => {
  const ancien = client("ancien");
  await setDoc(doc(ancien, "users/ancien"), { username: "ancien", listes: { aVoir: [] } });
  await refuse(getDoc(doc(bob, "partage/ancien")));   // ni partage, ni champ amis
  assert.equal((await getDoc(doc(ancien, "usernames/ancien"))).exists(), false);
  await setDoc(doc(ancien, "usernames/ancien"), { uid: "ancien" });
  await setDoc(doc(ancien, "partage/ancien"), { aVoir: [film] });
  await refuse(getDoc(doc(bob, "partage/ancien")));   // partage sans champ amis
  const lot = writeBatch(ancien);
  lot.update(doc(ancien, "users/ancien"), { listes: { aVoir: [] } });
  lot.set(doc(ancien, "partage/ancien"), { aVoir: [] });
  await lot.commit();
});

test("supprimer son compte efface tout ce qui lui appartient, et rien d'autre", async () => {
  const zoe = client("zoe");
  await setDoc(doc(zoe, "usernames/zoe"), { uid: "zoe" });
  await setDoc(doc(zoe, "users/zoe"), { username: "zoe", amis: [] });
  await setDoc(doc(zoe, "partage/zoe"), { aVoir: [] });
  await setDoc(doc(zoe, "users/zoe/suivi/tv_1"), { id: 1 });
  for (const chemin of ["usernames/zoe", "users/zoe", "partage/zoe", "users/zoe/suivi/tv_1"]) await refuse(deleteDoc(doc(eve, chemin)));
  for (const chemin of ["partage/zoe", "users/zoe/suivi/tv_1", "users/zoe", "usernames/zoe"]) await deleteDoc(doc(zoe, chemin));
  assert.equal((await getDoc(doc(eve, "usernames/zoe"))).exists(), false);
});

test("les demandes d'amis ne se falsifient pas", async () => {
  const base = { fromUid: "eve", fromUsername: "eve", toUid: "bob", toUsername: "bob", status: "pending" };
  await refuse(addDoc(collection(eve, "friendRequests"), { ...base, status: "accepted" }));
  await refuse(addDoc(collection(eve, "friendRequests"), { ...base, fromUid: "alice" }));
  await refuse(addDoc(collection(eve, "friendRequests"), { ...base, fromUsername: "alice" })); // pseudo d'un autre
  await refuse(addDoc(collection(eve, "friendRequests"), { ...base, toUsername: "alice" }));
  const d = await addDoc(collection(eve, "friendRequests"), base);
  await refuse(updateDoc(doc(bob, "friendRequests", d.id), { status: "accepted", fromUsername: "alice" }));
  await refuse(updateDoc(doc(eve, "friendRequests", d.id), { status: "accepted" }));
  await refuse(getDoc(doc(alice, "friendRequests", d.id)));
  await deleteDoc(doc(bob, "friendRequests", d.id));
  await getDocs(query(collection(bob, "friendRequests"), where("toUid", "==", "bob"), where("status", "==", "accepted")));
});

test("un signalement s'envoie connecté, sans identité, et ne se relit pas", async () => {
  const s = { message: "Bug", version: "1.3 web", appareil: "x", erreurs: "", le: serverTimestamp() };
  await addDoc(collection(eve, "signalements"), s);
  await refuse(addDoc(collection(anonyme, "signalements"), s));
  await refuse(addDoc(collection(eve, "signalements"), { ...s, uid: "eve" }));
  await refuse(addDoc(collection(eve, "signalements"), { ...s, message: "x".repeat(2001) }));
  await refuse(getDocs(collection(eve, "signalements")));
});

test("les listes personnelles restent privées", async () => {
  await setDoc(doc(alice, "users/alice/listesPerso/l1"), { nom: "Noël", titres: [film] });
  assert.equal((await getDocs(collection(alice, "users/alice/listesPerso"))).size, 1);
  await refuse(getDoc(doc(bob, "users/alice/listesPerso/l1")));
  await refuse(setDoc(doc(bob, "users/alice/listesPerso/l1"), { nom: "x" }));
});
