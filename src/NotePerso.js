/* Note privée sur un titre rangé dans une liste : gardée avec le suivi, jamais partagée. */

import { useEffect, useRef, useState } from "react";
import { MEMO_MAX } from "./suiviDonnees";

export default function NotePerso({ film, suivi }) {
  const gardee = suivi.entrees[`${film.mediaType === "tv" ? "tv" : "movie"}:${film.id}`]?.memo || "";
  const [texte, setTexte] = useState(gardee);
  const [ouverte, setOuverte] = useState(Boolean(gardee));
  const actuel = useRef();
  actuel.current = () => { if (texte.trim() !== gardee) suivi.ecrireMemo(film, texte); };
  useEffect(() => () => actuel.current(), []); // fiche fermée sans quitter le champ

  if (!ouverte) return <button type="button" className="suivi-btn note-perso" onClick={() => setOuverte(true)}>Ajouter une note</button>;
  return (
    <label className="note-perso">
      <span>Ma note, visible par toi seul</span>
      <textarea rows={3} maxLength={MEMO_MAX} value={texte} autoFocus={!gardee} onChange={e => setTexte(e.target.value)} onBlur={() => actuel.current()} />
    </label>
  );
}
