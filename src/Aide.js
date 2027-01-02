/* « Comment ça marche », replié, dans Profil. */

import { estNatif } from "./native";

const SUJETS = [
  ["Découvrir des titres", "Glisse la carte à droite pour À voir, à gauche pour ignorer, vers le haut pour Déjà vu. Les boutons font la même chose. Touche le bas de la carte pour tout savoir sur le titre."],
  ["Suivre une série", "Cherche-la avec la loupe et range-la dans En cours. Dans Suivi, coche chaque épisode vu. Dans la fiche, la coche à côté d'une saison la marque vue en entier."],
  ["Ranger plusieurs titres", "Dans Mes listes, touche Sélectionner, choisis les titres, puis la liste où les ranger."],
  ["Voir ce que tu peux regarder ce soir", "Indique tes abonnements dans les réglages ci-dessus, puis active-les dans les filtres."],
  ["Venir d'une autre application", "Dans Mes données, Importer reprend tes fichiers de TV Time, Trakt ou Letterboxd."],
];
const WIDGET = ["Cocher depuis l'écran d'accueil", "Ajoute le widget Swochi depuis Mes données : il montre tes prochains épisodes."];

export default function Aide() {
  return (
    <div className="donnees-bloc">
      <h3>Comment ça marche</h3>
      {[...SUJETS, ...(estNatif ? [WIDGET] : [])].map(([titre, texte]) => (
        <details key={titre}><summary>{titre}</summary><p>{texte}</p></details>
      ))}
    </div>
  );
}
