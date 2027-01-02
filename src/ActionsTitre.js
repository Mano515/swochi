/* Dans une fiche : avis, date, liste du titre. Les mêmes gestes depuis tous les écrans. */

import { createContext, useContext } from "react";
import { ChoixAvis } from "./avis";
import { cleMedia, typeDe } from "./filtres";
import { IconeCoeur, IconeCorbeille, IconeCroix, IconeOeil, IconePlay } from "./Icones";
import { vibrer } from "./native";
import { ChampDate, Revisionnages } from "./SuiviEpisodes";
import { jourLocal, useSuiviContexte } from "./suiviDonnees";

export const LISTES_TITRES = [
  { key: "aVoir",        label: "À voir",   Icone: IconeCoeur, couleur: "var(--green-txt)" },
  { key: "enCours",      label: "En cours", Icone: IconePlay,  couleur: "var(--amber-txt)" },
  { key: "dejavu",       label: "Déjà vu",  Icone: IconeOeil,  couleur: "var(--blue-txt)"  },
  { key: "pasInteresse", label: "Ignorés",  Icone: IconeCroix, couleur: "var(--red-txt)"   },
];

/** { listes, deplacer(film, de, vers), supprimer(film, de), noter(cle, avis) } */
export const ActionsTitresContext = createContext(null);

const situer = (listes, film) => LISTES_TITRES.map(l => l.key)
  .find(k => (listes?.[k] || []).some(f => cleMedia(f) === cleMedia(film))) || null;

/** Sans `listeActuelle`, la liste du titre est cherchée dans celles du compte. */
export default function ActionsTitre({ film: recu, listeActuelle, onDeplacer, onSupprimer, onNoter, onFermer }) {
  const suivi = useSuiviContexte();
  const ctx = useContext(ActionsTitresContext);
  const ou = listeActuelle === undefined ? situer(ctx?.listes, recu) : listeActuelle;
  // Le titre reçu peut venir de TMDB ou d'un ami : l'avis est sur celui du compte.
  const film = (ou && ctx?.listes[ou]?.find(f => cleMedia(f) === cleMedia(recu))) || recu;
  const deplacer = onDeplacer || ctx?.deplacer, supprimer = onSupprimer || ctx?.supprimer, noter = onNoter || ctx?.noter;
  const { vuLe, revusLe } = suivi?.entrees[cleMedia(film)] || {};
  const actuelle = LISTES_TITRES.find(l => l.key === ou);

  return (
    <div className="actions-titre">
      {(ou === "dejavu" || ou === "enCours") && noter && (
        <div>
          <p className="suivi-etiquette">TON AVIS</p>
          <ChoixAvis valeur={film.avis} etiquette={`Ton avis sur ${film.title}`} onChange={avis => noter(cleMedia(film), avis)} />
        </div>
      )}

      {/* Date de visionnage d'un film (celles d'une série se règlent par épisode) */}
      {suivi && ou === "dejavu" && typeDe(film) === "movie" && (
        <div className="actions-date">
          <span style={{ fontWeight: "700" }}>Vu le</span>
          <ChampDate valeur={vuLe} etiquette={`Date de visionnage de ${film.title}`} onChange={d => suivi.daterFilm(film, d)} />
          {!vuLe && (
            <button type="button" className="suivi-btn" onClick={() => { vibrer("leger"); suivi.daterFilm(film, jourLocal()); }}>Aujourd'hui</button>
          )}
          {vuLe && <Revisionnages dates={revusLe} vuLe={vuLe} quoi={film.title} onChange={d => suivi.changerRevusFilm(film, d)} />}
        </div>
      )}

      <div>
        <p className="suivi-etiquette">
          {actuelle ? <>DANS <span style={{ color: actuelle.couleur }}>{actuelle.label.toUpperCase()}</span>, DÉPLACER VERS</> : "RANGER DANS"}
        </p>
        <div className="actions-listes" style={{ gridTemplateColumns: `repeat(${ou ? 3 : 4}, 1fr)` }}>
          {LISTES_TITRES.filter(l => l.key !== ou).map(l => (
            <button key={l.key} type="button" onClick={() => { vibrer("leger"); deplacer(film, ou, l.key); onFermer?.(); }}>
              <span style={{ color: l.couleur, display: "inline-flex" }}><l.Icone taille={18} /></span>
              <span>{l.label}</span>
            </button>
          ))}
        </div>
      </div>

      {ou && (
        <button type="button" className="suivi-btn actions-retirer" onClick={() => { supprimer(film, ou); onFermer?.(); }}>
          <IconeCorbeille taille={16} /> Retirer de mes listes
        </button>
      )}
    </div>
  );
}
