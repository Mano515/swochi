/* Feuille de filtres de « Mes listes ». Effet immédiat : la liste est déjà
   sur l'appareil, le nombre de titres restants suit chaque appui. */

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { IconeCroix, IconeRecherche } from "./Icones";
import { vibrer } from "./native";
import { Curseur, CurseurDouble, Pastille, PastilleAbonnements, RACCOURCIS_ANNEES, Section, formaterDuree } from "./PanneauFiltres";
import { ANNEE_MAX, ANNEE_MIN, DUREE_MAX, NOTE_MAX, PLATEFORMES, cleMedia } from "./filtres";
import { FILTRES_LISTE_DEFAUT, compter, genresDe, nbFiltresListe } from "./metaListes";

const NB_NOMS = 12;
const simplifier = s => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export default function PanneauFiltresListe({
  films, metas, etat, onReessayer, filtres, onChange, nbResultats, genres, avisOptions, avecSeries, onFermer, retourEnfantRef,
}) {
  const [nom, setNom] = useState("");
  const nbActifs = nbFiltresListe(filtres);

  useEffect(() => {
    const retour = () => { onFermer(); return true; };
    if (retourEnfantRef) retourEnfantRef.current = retour;
    const onTouche = e => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", onTouche);
    return () => {
      window.removeEventListener("keydown", onTouche);
      if (retourEnfantRef?.current === retour) retourEnfantRef.current = null;
    };
  }, [onFermer, retourEnfantRef]);

  const { parPlateforme, parNom, parGenre } = useMemo(() => ({
    parPlateforme: new Map(compter(films, f => metas[cleMedia(f)]?.p || [])),
    parNom: compter(films, f => metas[cleMedia(f)]?.r || []),
    parGenre: new Map(compter(films, f => genresDe(f, metas[cleMedia(f)]))),
  }), [films, metas]);

  const cherche = simplifier(nom.trim());
  const choisis = filtres.realisateurs;
  const noms = [
    ...choisis.map(n => [n, parNom.find(x => x[0] === n)?.[1] || 0]),
    ...parNom.filter(([n]) => !choisis.includes(n) && simplifier(n).includes(cherche)).slice(0, NB_NOMS),
  ];

  const poser = (champ, valeur) => onChange({ ...filtres, [champ]: valeur });
  const basculer = (champ, v) => {
    vibrer("leger");
    poser(champ, filtres[champ].includes(v) ? filtres[champ].filter(x => x !== v) : [...filtres[champ], v]);
  };

  return createPortal(
    <div className="feuille-fond" onClick={onFermer} role="presentation">
      <div className="feuille" role="dialog" aria-modal="true" aria-label="Filtrer la liste" onClick={e => e.stopPropagation()}>
        <div className="feuille-tete">
          <div className="feuille-poignee" aria-hidden="true" />
          <div className="feuille-titre-ligne">
            <h2 className="feuille-titre">
              Filtrer la liste
              {nbActifs > 0 && <span className="feuille-compteur">{nbActifs}</span>}
            </h2>
            <button className="feuille-fermer" onClick={onFermer} aria-label="Fermer les filtres"><IconeCroix taille={18} /></button>
          </div>
        </div>

        <div className="feuille-corps">
          <EtatMeta etat={etat} onReessayer={onReessayer} />

          <Section titre="Plateformes" aide="Inclus dans l'abonnement, en France." compte={filtres.plateformes.length}>
            <div className="pastilles">
              <PastilleAbonnements choisies={filtres.plateformes} onChange={ids => poser("plateformes", ids)} />
              {PLATEFORMES.map(pf => (
                <Pastille key={pf.id} actif={filtres.plateformes.includes(pf.id)} onClick={() => basculer("plateformes", pf.id)}>
                  <img src={`https://image.tmdb.org/t/p/w45${pf.logo}`} alt="" aria-hidden="true" className="pastille-logo" />
                  {pf.nom} <span className="pastille-nb">{parPlateforme.get(pf.id) || 0}</span>
                </Pastille>
              ))}
            </div>
          </Section>

          <Section titre={avecSeries ? "Réalisateurs et créateurs" : "Réalisateurs"} compte={choisis.length}>
            <label className="filtre-nom">
              <IconeRecherche taille={16} />
              <input type="text" placeholder="Chercher un nom…" aria-label="Chercher un réalisateur" value={nom} onChange={e => setNom(e.target.value)} />
            </label>
            <div className="pastilles">
              {noms.map(([n, nb]) => (
                <Pastille key={n} actif={choisis.includes(n)} onClick={() => basculer("realisateurs", n)}>
                  {n} <span className="pastille-nb">{nb}</span>
                </Pastille>
              ))}
            </div>
            {cherche && noms.length === choisis.length && (
              <p className="feuille-note">{etat.enCours ? "Pas encore trouvé, la lecture continue." : "Aucun nom ne correspond dans cette liste."}</p>
            )}
          </Section>

          <Section titre="Genres" compte={filtres.genres.length}>
            <div className="pastilles">
              {genres.filter(g => parGenre.has(g.id) || filtres.genres.includes(g.id)).map(g => (
                <Pastille key={g.id} actif={filtres.genres.includes(g.id)} onClick={() => basculer("genres", g.id)}>
                  {g.name} <span className="pastille-nb">{parGenre.get(g.id) || 0}</span>
                </Pastille>
              ))}
            </div>
          </Section>

          {avisOptions && (
            <Section titre="Ton avis" compte={filtres.avis.length}>
              <div className="pastilles">
                {avisOptions.map(a => (
                  <Pastille key={a.key} actif={filtres.avis.includes(a.key)} onClick={() => basculer("avis", a.key)}>
                    <span aria-hidden="true">{a.emoji}</span> {a.label}
                  </Pastille>
                ))}
              </div>
            </Section>
          )}

          <Section titre="Année" valeur={filtres.annees[0] === ANNEE_MIN && filtres.annees[1] === ANNEE_MAX ? "Toutes" : `${filtres.annees[0]} - ${filtres.annees[1]}`}>
            <CurseurDouble min={ANNEE_MIN} max={ANNEE_MAX} pas={1} valeurs={filtres.annees} onChange={v => poser("annees", v)} libelle="Année" format={String} />
            <div className="pastilles" style={{ marginTop: "var(--s-3)" }}>
              {RACCOURCIS_ANNEES.map(r => (
                <Pastille key={r.label} petite actif={filtres.annees[0] === r.plage[0] && filtres.annees[1] === r.plage[1]}
                  onClick={() => { vibrer("leger"); poser("annees", r.plage); }}>{r.label}</Pastille>
              ))}
            </div>
          </Section>

          <Section titre="Note minimale" valeur={filtres.noteMin === 0 ? "Toutes" : `★ ${filtres.noteMin.toFixed(1)} et plus`}>
            <Curseur min={0} max={NOTE_MAX} pas={0.5} valeur={filtres.noteMin} onChange={v => poser("noteMin", v)} libelle="Note minimale" />
          </Section>

          <Section titre="Durée" aide={avecSeries ? "Films uniquement." : null}
            valeur={filtres.duree[0] === 0 && filtres.duree[1] === DUREE_MAX ? "Toutes" : `${formaterDuree(filtres.duree[0])} - ${formaterDuree(filtres.duree[1])}`}>
            <CurseurDouble min={0} max={DUREE_MAX} pas={10} valeurs={filtres.duree} onChange={v => poser("duree", v)} libelle="Durée" format={formaterDuree} />
          </Section>
          <div style={{ height: "var(--s-4)" }} />
        </div>

        <div className="feuille-pied">
          <button className="feuille-reset" disabled={nbActifs === 0} onClick={() => { vibrer("leger"); onChange(FILTRES_LISTE_DEFAUT); }}>Tout effacer</button>
          <button className="feuille-valider" onClick={onFermer}>
            {nbResultats === 0 ? "Aucun titre" : `Voir ${nbResultats.toLocaleString("fr-FR")} titre${nbResultats > 1 ? "s" : ""}`}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Avancement de la lecture des plateformes et réalisateurs. */
export function EtatMeta({ etat, onReessayer }) {
  if (etat.enCours) return (
    <div role="status" className="filtre-etat">
      <span>Lecture des plateformes et réalisateurs : {etat.fait} sur {etat.total}</span>
      <span className="suivi-jauge" aria-hidden="true"><span style={{ width: `${(etat.fait / etat.total) * 100}%` }} /></span>
    </div>
  );
  if (etat.echecs > 0) return (
    <div role="status" className="filtre-etat">
      <span>{etat.echecs} titre{etat.echecs > 1 ? "s" : ""} sans plateforme ni réalisateur : connexion interrompue.</span>
      <button type="button" className="suivi-btn" onClick={onReessayer}>Réessayer</button>
    </div>
  );
  return null;
}
