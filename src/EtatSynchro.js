import { useEffect, useState } from "react";

const changements = n => `${n} changement${n > 1 ? "s" : ""}`;

/** Ligne du Profil : ce qui est enregistré dans le compte, ce qui attend encore. */
export default function EtatSynchro({ enAttente, onRenvoyer }) {
  const [enLigne, setEnLigne] = useState(navigator.onLine !== false);
  useEffect(() => {
    const maj = () => setEnLigne(navigator.onLine !== false);
    window.addEventListener("online", maj);
    window.addEventListener("offline", maj);
    return () => { window.removeEventListener("online", maj); window.removeEventListener("offline", maj); };
  }, []);

  const texte = enAttente ? `${enLigne ? "" : "Hors ligne. "}${changements(enAttente)} en attente`
              : enLigne ? "Tout est enregistré" : "Hors ligne";
  return (
    <div className="etat-synchro">
      <span role="status">{texte}</span>
      {enAttente > 0 && enLigne && <button type="button" className="suivi-btn" onClick={onRenvoyer}>Réessayer</button>}
    </div>
  );
}

/** Déconnexion demandée alors que des changements n'ont pas pu partir. */
export function AvertissementSortie({ etat, nb, onRester, onQuitter }) {
  return (
    <div className="sortie-fond">
      <div role="alertdialog" aria-modal="true" aria-labelledby="sortie-titre" className="sortie">
        {etat === "envoi" ? (
          <h2 id="sortie-titre">Enregistrement en cours…</h2>
        ) : (
          <>
            <h2 id="sortie-titre">{changements(nb)} pas encore enregistré{nb > 1 ? "s" : ""}</h2>
            <p>L'envoi n'a pas abouti. Reste connecté : il reprendra tout seul dès que possible.</p>
            <button type="button" autoFocus className="sortie-btn sortie-btn--plein" onClick={onRester}>Rester connecté</button>
            <button type="button" className="sortie-btn" onClick={onQuitter}>Me déconnecter et {nb > 1 ? "les" : "le"} perdre</button>
          </>
        )}
      </div>
    </div>
  );
}
