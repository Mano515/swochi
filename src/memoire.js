/* Ce qu'on retrouve en revenant sur un écran : choix en cours et défilement.
   En mémoire seulement : tout repart de zéro au prochain lancement. */

import { useCallback, useLayoutEffect, useRef, useState } from "react";

const memoire = new Map();
export const oublierMemoire = () => memoire.clear();

/** Comme useState, mais la valeur survit au démontage de l'écran. */
export function useMemoire(cle, defaut) {
  const [valeur, setValeur] = useState(() => (memoire.has(cle) ? memoire.get(cle) : defaut));
  const poser = useCallback(v => setValeur(avant => {
    const suivante = typeof v === "function" ? v(avant) : v;
    memoire.set(cle, suivante);
    return suivante;
  }), [cle]);
  return [valeur, poser];
}

/** Élément qui défile autour de `el` : #root sur téléphone, <main> sur ordinateur. */
export function defileurDe(el) {
  for (let e = el; e; e = e.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight) return e;
  }
  return document.getElementById("root");
}

/** Retient le défilement de chaque écran ; rend la fonction à appeler avant d'en changer. */
export function useDefilement(ecran) {
  const ecranRef = useRef(ecran);
  const contenu = () => document.querySelector(".app-shell main");

  useLayoutEffect(() => {
    ecranRef.current = ecran;
    const vise = memoire.get(`defilement ${ecran}`) || 0;
    const fin = Date.now() + 1200; // le temps que le contenu reprenne sa hauteur
    let image = null;
    const arreter = () => { cancelAnimationFrame(image); image = null; };
    const placer = () => {
      const d = defileurDe(contenu());
      if (!d) return;
      d.scrollTop = vise;
      if (vise && Math.abs(d.scrollTop - vise) > 2 && Date.now() < fin) image = requestAnimationFrame(placer);
    };
    placer();
    window.addEventListener("touchstart", arreter, { passive: true });
    window.addEventListener("wheel", arreter, { passive: true });
    return () => {
      arreter();
      window.removeEventListener("touchstart", arreter);
      window.removeEventListener("wheel", arreter);
    };
  }, [ecran]);

  return useCallback(() => {
    const d = defileurDe(contenu());
    if (d) memoire.set(`defilement ${ecranRef.current}`, d.scrollTop);
  }, []);
}

export function remonter() {
  defileurDe(document.querySelector(".app-shell main"))?.scrollTo({ top: 0, behavior: "smooth" });
}
