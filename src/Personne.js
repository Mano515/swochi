/* Une personne (acteur, réalisateur) : qui elle est, et ses titres. Affichée dans la fiche. */

import { useContext, useEffect, useState } from "react";
import { ActionsTitresContext } from "./ActionsTitre";
import { RangeeTitres } from "./RangeeTitres";
import { chargerPersonne } from "./detailsMedia";
import { formaterJour } from "./suiviDonnees";

const PAS = 24;

export default function Personne({ id, onOuvrir }) {
  const [p, setP] = useState(null);
  const [erreur, setErreur] = useState(false);
  const [essai, setEssai] = useState(0);
  const [entiere, setEntiere] = useState(false);
  const [metier, setMetier] = useState(null);
  const [nb, setNb] = useState(PAS);
  const listes = useContext(ActionsTitresContext)?.listes;

  useEffect(() => {
    let parti = false;
    setErreur(false);
    chargerPersonne(id).then(r => { if (!parti) { setP(r); setMetier(r.metier); } }, () => { if (!parti) setErreur(true); });
    return () => { parti = true; };
  }, [id, essai]);

  if (erreur) return (
    <div role="alert">
      <p style={{ margin: "0 0 12px", color: "var(--text)" }}>Impossible de charger cette page.</p>
      <button type="button" className="suivi-btn" onClick={() => setEssai(n => n + 1)}>Réessayer</button>
    </div>
  );
  if (!p) return <p role="status" style={{ margin: 0, color: "var(--text)" }}>Chargement…</p>;

  const titres = metier === "realisation" ? p.realisation : p.roles;
  const vus = (listes?.dejavu || []).map(f => `${f.mediaType || "movie"}:${f.id}`);
  const nbVus = titres.filter(t => vus.includes(`${t.mediaType}:${t.id}`)).length;

  return (
    <>
      <div className="personne-tete">
        {p.photo && <img src={`https://image.tmdb.org/t/p/w185${p.photo}`} alt="" decoding="async" />}
        <div>
          {p.naissance && <p>Naissance : {formaterJour(p.naissance)}{p.lieu && `, ${p.lieu}`}</p>}
          {p.deces && <p>Décès : {formaterJour(p.deces)}</p>}
          {nbVus > 0 && <p><strong>Tu as vu {nbVus} titre{nbVus > 1 ? "s" : ""} sur {titres.length}</strong></p>}
        </div>
      </div>
      {p.bio && (
        <>
          <p className={`personne-bio${entiere ? "" : " personne-bio--courte"}`}>{p.bio}</p>
          {p.bio.length > 220 && <button type="button" className="lien-action" onClick={() => setEntiere(e => !e)}>{entiere ? "Réduire" : "Lire la suite"}</button>}
        </>
      )}
      {p.realisation.length > 0 && p.roles.length > 0 && (
        <div role="group" aria-label="Filmographie" className="segments segments--discret">
          <button type="button" aria-pressed={metier === "realisation"} onClick={() => { setMetier("realisation"); setNb(PAS); }}>Réalisation</button>
          <button type="button" aria-pressed={metier === "roles"} onClick={() => { setMetier("roles"); setNb(PAS); }}>Rôles</button>
        </div>
      )}
      <RangeeTitres titres={titres.slice(0, nb)} onOuvrir={onOuvrir} grille />
      {titres.length > nb && <button type="button" className="suivi-btn" onClick={() => setNb(n => n + PAS)}>Voir plus</button>}
      {titres.length === 0 && <p style={{ margin: 0, color: "var(--text)" }}>Aucun titre connu.</p>}
    </>
  );
}
