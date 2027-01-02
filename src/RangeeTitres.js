/* Affiches à toucher, en rangée qui défile ou en grille, avec la liste où chacune est rangée. */

import { useContext, useMemo } from "react";
import { ActionsTitresContext, LISTES_TITRES } from "./ActionsTitre";
import { cleMedia, typeDe } from "./filtres";

export function RangeeTitres({ titres, onOuvrir, grille = false }) {
  const listes = useContext(ActionsTitresContext)?.listes;
  const rangement = useMemo(() => {
    const m = new Map();
    for (const l of LISTES_TITRES) for (const f of listes?.[l.key] || []) m.set(cleMedia(f), l);
    return m;
  }, [listes]);
  return (
    <ul className={grille ? "affiches affiches--grille" : "affiches"}>
      {titres.map(t => {
        const rang = rangement.get(cleMedia(t));
        return (
          <li key={cleMedia(t)}>
            <button type="button" onClick={() => onOuvrir(t)} aria-label={`Ouvrir ${t.title}${rang ? `, dans ${rang.label}` : ""}`}>
              {t.poster_path
                ? <img src={`https://image.tmdb.org/t/p/w185${t.poster_path}`} alt="" loading="lazy" decoding="async" />
                : <span className="affiche-vide">{typeDe(t) === "tv" ? "📺" : "🎬"}</span>}
              {rang && <span className="affiche-rang" style={{ color: rang.couleur }}><rang.Icone taille={14} /></span>}
              <span className="affiche-titre">{t.title}</span>
              {t.release_date && <small>{t.release_date.slice(0, 4)}</small>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
