/* Les quatre listes de titres : forme, clés, compactage, fusion. */

import { cleMedia, compacterFilm } from "./filtres";

export const LISTES_VIDES = { aVoir: [], enCours: [], pasInteresse: [], dejavu: [] };

export function normaliserListes(l) {
  return {
    aVoir:        l?.aVoir || [],
    enCours:      l?.enCours || [],
    pasInteresse: l?.pasInteresse || [],
    dejavu:       l?.dejavu || [],
  };
}

export function clesSwipesDe(l) {
  const n = normaliserListes(l);
  return [...n.aVoir, ...n.enCours, ...n.pasInteresse, ...n.dejavu].map(cleMedia);
}

export function compacterListes(l) {
  const n = normaliserListes(l);
  return {
    aVoir:        n.aVoir.map(f => compacterFilm(f, true)),
    enCours:      n.enCours.map(f => compacterFilm(f, true)),
    dejavu:       n.dejavu.map(f => compacterFilm(f, true)),
    pasInteresse: n.pasInteresse.map(f => compacterFilm(f, false)),
  };
}

// Fusionne des listes invité dans un compte existant sans créer de doublons.
export function fusionnerListes(base, invite) {
  const b = normaliserListes(base);
  if (!invite) return { listes: b, modifie: false };
  const deja = new Set(clesSwipesDe(b));
  let modifie = false;
  const resultat = {
    aVoir: [...b.aVoir],
    enCours: [...b.enCours],
    pasInteresse: [...b.pasInteresse],
    dejavu: [...b.dejavu],
  };
  for (const cle of ["aVoir", "enCours", "pasInteresse", "dejavu"]) {
    for (const f of invite[cle] || []) {
      if (!f) continue;
      const cm = cleMedia(f);
      if (deja.has(cm)) continue;
      deja.add(cm);
      resultat[cle].push(compacterFilm(f, cle !== "pasInteresse"));
      modifie = true;
    }
  }
  return { listes: resultat, modifie };
}

export const LISTE_DU_SWIPE = { right: "aVoir", left: "pasInteresse", up: "dejavu" };

/** Range un titre dans `vers`, ou le retire partout (`null`) : il n'est que dans une liste à la fois. */
export function placer(listes, film, vers) {
  const cle = cleMedia(film), res = {};
  for (const [liste, films] of Object.entries(listes)) {
    const reste = films.some(f => cleMedia(f) === cle) ? films.filter(f => cleMedia(f) !== cle) : films;
    res[liste] = liste === vers ? [...reste, film] : reste;
  }
  return res;
}
