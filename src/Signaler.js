/* « Signaler un problème » : un message anonyme, envoyé seulement quand la personne le décide. */

import { useState } from "react";
import { addDoc, collection, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./firebase";
import { estNatif } from "./native";
import { VERSION } from "./version";

const PAGE_TICKETS = "https://github.com/Mano515/swochi/issues";
const erreurs = [];

/** Garde en mémoire les dernières erreurs, pour les joindre à un signalement. */
export function noterErreur(e) {
  const texte = String(e?.stack || e?.message || e || "").replace(/key=[\w-]+/g, "key=…").slice(0, 600);
  if (texte && erreurs[erreurs.length - 1] !== texte) erreurs.push(texte);
  if (erreurs.length > 3) erreurs.shift();
}

export function ecouterErreurs() {
  window.addEventListener("error", e => noterErreur(e.error || e.message));
  window.addEventListener("unhandledrejection", e => noterErreur(e.reason));
}

export default function Signaler({ ouvertDepart = false }) {
  const [ouvert, setOuvert] = useState(ouvertDepart);
  const [message, setMessage] = useState("");
  const [etat, setEtat] = useState("saisie"); // saisie | envoi | envoye | echec
  const connecte = Boolean(auth.currentUser);

  async function envoyer(e) {
    e.preventDefault();
    if (!message.trim()) return;
    setEtat("envoi");
    try {
      // Sans réseau, addDoc attendrait sans fin.
      await Promise.race([
        addDoc(collection(db, "signalements"), {
          message: message.trim().slice(0, 2000),
          version: `${VERSION} ${estNatif ? "Android" : "web"}`,
          appareil: navigator.userAgent.slice(0, 300),
          erreurs: erreurs.join("\n---\n").slice(0, 2000),
          le: serverTimestamp(),
        }),
        new Promise((_, non) => setTimeout(() => non(new Error("délai dépassé")), 12000)),
      ]);
      setMessage("");
      setEtat("envoye");
    } catch (err) {
      console.error("Signalement :", err);
      setEtat("echec");
    }
  }

  return (
    <div className="donnees-bloc">
      <h3>Signaler un problème</h3>
      {etat === "envoye" ? (
        <p role="status"><strong>Merci, c'est envoyé.</strong></p>
      ) : !connecte ? (
        <>
          <p>Un bug, une idée ? Écris-le sur la page publique du projet, ou connecte-toi pour l'envoyer d'ici.</p>
          <a className="donnees-lien" href={PAGE_TICKETS} target="_blank" rel="noreferrer">Ouvrir la page du projet</a>
        </>
      ) : !ouvert ? (
        <button type="button" className="suivi-btn" onClick={() => setOuvert(true)}>Signaler un problème…</button>
      ) : (
        <form onSubmit={envoyer}>
          <label>Que s'est-il passé ?
            <textarea required rows={4} maxLength={2000} value={message} onChange={e => setMessage(e.target.value)} />
          </label>
          <p>Le message part sans ton pseudo ni ton e-mail, avec la version de l'appli, le modèle de l'appareil et les dernières erreurs techniques.</p>
          {etat === "echec" && <p role="alert"><strong>L'envoi a échoué. Vérifie ta connexion et réessaie.</strong></p>}
          <div className="donnees-actions">
            <button type="submit" className="suivi-btn suivi-btn--plein" disabled={etat === "envoi"}>{etat === "envoi" ? "Envoi…" : "Envoyer"}</button>
            <button type="button" className="suivi-btn" onClick={() => { setOuvert(false); setEtat("saisie"); }}>Annuler</button>
          </div>
        </form>
      )}
    </div>
  );
}
