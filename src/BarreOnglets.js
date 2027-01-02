/* Navigation du téléphone, en bas de l'écran. Sur ordinateur, la colonne de gauche la remplace. */

import { useEffect, useRef, useState } from "react";
import { ICONES_NAV } from "./Icones";

/** Clavier ouvert : la fenêtre de l'application rétrécit nettement alors qu'un champ est actif. */
function useClavier() {
  const [ouvert, setOuvert] = useState(false);
  const pleine = useRef({ l: 0, h: 0 });
  useEffect(() => {
    const mesurer = () => {
      const l = window.innerWidth, h = window.visualViewport?.height || window.innerHeight;
      if (pleine.current.l !== l) pleine.current = { l, h };
      pleine.current.h = Math.max(pleine.current.h, h);
      const champ = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || "");
      setOuvert(champ && h < pleine.current.h - 150);
    };
    mesurer();
    window.addEventListener("resize", mesurer);
    window.visualViewport?.addEventListener("resize", mesurer);
    return () => {
      window.removeEventListener("resize", mesurer);
      window.visualViewport?.removeEventListener("resize", mesurer);
    };
  }, []);
  return ouvert;
}

export default function BarreOnglets({ onglets, actif, onChoisir, nbDemandes = 0 }) {
  const clavier = useClavier();
  if (clavier) return null;
  return (
    <nav className="barre-onglets" aria-label="Navigation principale">
      {onglets.map(({ key, label }) => {
        const Icone = ICONES_NAV[key];
        return (
          <button key={key} type="button" aria-current={actif === key ? "page" : undefined} onClick={() => onChoisir(key)}>
            <span className="barre-icone"><Icone taille={22} />{key === "match" && nbDemandes > 0 && <span className="barre-pastille" aria-label={`${nbDemandes} en attente`}>{nbDemandes}</span>}</span>
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
