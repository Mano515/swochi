/* Une adresse par écran, sur le web seulement : /suivi, /listes, /film/27205, /ajouter/pseudo.
   Le bouton retour du navigateur ferme d'abord ce qui est ouvert, puis change d'écran. */

import { useEffect, useRef } from "react";
import { estNatif } from "./native";

const ECRANS = { suivi: "suivi", decouvrir: "swipe", amis: "match", listes: "mesfilms", profil: "profil" };
const CHEMINS = Object.fromEntries(Object.entries(ECRANS).map(([chemin, ecran]) => [ecran, `/${chemin}`]));

/** « /serie/1396-breaking-bad » → { titre: { id: 1396, mediaType: "tv" } } */
export function lireAdresse(chemin) {
  const [quoi, valeur = ""] = (chemin || "").split("/").filter(Boolean);
  const id = parseInt(valeur, 10);
  if ((quoi === "film" || quoi === "serie") && id > 0) return { titre: { id, mediaType: quoi === "serie" ? "tv" : "movie" } };
  if (quoi === "ajouter") {
    let pseudo = "";
    try { pseudo = decodeURIComponent(valeur).replace(/^@/, "").toLowerCase(); } catch { /* adresse abîmée */ }
    return /^[a-z0-9_]{1,40}$/.test(pseudo) ? { onglet: "match", pseudo } : { onglet: "match" };
  }
  if (quoi === "rechercher") return { recherche: true };
  return Object.hasOwn(ECRANS, quoi) ? { onglet: ECRANS[quoi] } : {};
}

export const adresseTitre = film => `/${film.mediaType === "tv" ? "serie" : "film"}/${film.id}`;

/** `fermer` rend vrai s'il a fermé quelque chose ; `aller(onglet)` change d'écran. */
export function useAdresses({ onglet, titreOuvert, fermer, aller }) {
  const gestes = useRef({});
  gestes.current = { onglet, fermer, aller };

  useEffect(() => {
    if (estNatif || titreOuvert) return;
    const ici = lireAdresse(window.location.pathname);
    if (!ici.pseudo && !ici.titre && (ici.onglet || "swipe") === onglet) return;
    // Sans geste de la personne (ouverture sur Suivi), pas d'étape de plus dans l'historique.
    const sansGeste = ici.titre || ici.pseudo || !navigator.userActivation?.hasBeenActive;
    window.history[sansGeste ? "replaceState" : "pushState"]({}, "", CHEMINS[onglet]);
  }, [onglet, titreOuvert]);

  useEffect(() => {
    if (estNatif) return undefined;
    // Une étape d'avance au premier geste : le retour ferme une fiche au lieu de quitter le site.
    const poserGarde = () => {
      window.removeEventListener("click", poserGarde);
      window.history.pushState({}, "", window.location.href);
    };
    const surRetour = () => {
      const { onglet: actuel, fermer: f, aller: a } = gestes.current;
      const vise = lireAdresse(window.location.pathname).onglet || "swipe";
      if (f()) window.history.pushState({}, "", CHEMINS[actuel]);
      else if (vise !== actuel) a(vise);
      else window.history.back();
    };
    window.addEventListener("click", poserGarde);
    window.addEventListener("popstate", surRetour);
    return () => { window.removeEventListener("click", poserGarde); window.removeEventListener("popstate", surRetour); };
  }, []);
}
