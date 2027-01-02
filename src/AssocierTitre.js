/* Titre d'un import que TMDB n'a pas reconnu : le chercher et l'associer à la main. */

import { useState } from "react";
import { normaliserMedia } from "./filtres";
import { resoudreTitre, tmdb } from "./importDonnees";

export default function AssocierTitre({ titre, onAssocie }) {
  const [texte, setTexte] = useState(titre.titre || "");
  const [resultats, setResultats] = useState(null);
  const [etat, setEtat] = useState("");

  async function chercher(e) {
    e.preventDefault();
    if (!texte.trim()) return;
    setEtat("Recherche…");
    try {
      const r = await tmdb(`search/${titre.type}`, `&language=fr-FR&query=${encodeURIComponent(texte.trim())}`);
      const liste = (r?.results || []).slice(0, 5).map(x => normaliserMedia(x, titre.type));
      setResultats(liste);
      setEtat(liste.length ? "" : "Aucun résultat.");
    } catch { setEtat("Recherche impossible. Vérifie ta connexion."); }
  }

  async function associer(film) {
    setEtat("Ajout…");
    try {
      const r = await resoudreTitre({ ...titre, ids: { ...titre.ids, tmdb: film.id } });
      if (r) onAssocie(r);
      else setEtat("Ce titre n'a pas pu être ajouté.");
    } catch { setEtat("Ajout impossible. Vérifie ta connexion."); }
  }

  return (
    <li>
      <p>{titre.titre || "Sans titre"}{titre.annee ? ` (${titre.annee})` : ""}</p>
      <form onSubmit={chercher}>
        <input type="search" value={texte} onChange={e => setTexte(e.target.value)} aria-label={`Chercher à la place de ${titre.titre || "ce titre"}`} />
        <button type="submit" className="suivi-btn">Chercher</button>
      </form>
      {resultats?.map(f => (
        <button key={f.id} type="button" className="suivi-btn" onClick={() => associer(f)}>{f.title}{f.release_date && ` (${f.release_date.slice(0, 4)})`}</button>
      ))}
      {etat && <p role="status">{etat}</p>}
    </li>
  );
}
