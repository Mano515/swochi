/* Séries rangées dans Déjà vu dont une nouvelle saison est sortie.
   Une question par série et par jour à TMDB ; réponses gardées sur l'appareil. */

import { useEffect, useMemo, useState } from "react";
import { creerFile } from "./file";
import { cleMedia } from "./filtres";
import { jourLocal, plusAvance } from "./suiviDonnees";

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
const CLE = "swochi_saisons_v1";
const enFile = creerFile(4);

const lire = () => { try { return JSON.parse(localStorage.getItem(CLE)) || {}; } catch { return {}; } };
const ecrire = v => { try { localStorage.setItem(CLE, JSON.stringify(v)); } catch { /* plein : redemandé demain */ } };

/** `memo` : { s: dernière saison diffusée, base: saison déjà connue ou écartée }. */
export function saisonNouvelle(vus, memo) {
  if (!memo?.s) return null;
  return memo.s > Math.max(plusAvance(vus)?.saison || 0, memo.base || 0) ? memo.s : null;
}

/** Sans épisode coché, la saison du premier relevé sert de départ : seules les suivantes sont nouvelles. */
export function noterReleve(memo, vus, saison, jour) {
  const base = memo?.base ?? (plusAvance(vus) ? undefined : saison);
  return { jour, s: saison, ...(base === undefined ? {} : { base }) };
}

async function derniereSaison(id) {
  const r = await fetch(`https://api.themoviedb.org/3/tv/${id}?api_key=${TMDB_KEY}&language=fr-FR`);
  if (!r.ok) throw new Error(`TMDB ${r.status}`);
  return (await r.json()).last_episode_to_air?.season_number || 0;
}

export function useNouvellesSaisons(series, entrees) {
  const [memos, setMemos] = useState(lire);
  const cles = series.map(cleMedia).join(",");

  useEffect(() => {
    let parti = false;
    const jour = jourLocal(), connus = lire();
    const aLire = series.filter(s => connus[cleMedia(s)]?.jour !== jour);
    Promise.all(aLire.map(s => enFile(async () => {
      if (parti) return;
      const cle = cleMedia(s);
      try {
        const saison = await derniereSaison(s.id);
        ecrire({ ...lire(), [cle]: noterReleve(lire()[cle], entrees[cle]?.vus, saison, jour) });
      } catch { /* hors ligne ou titre retiré : au prochain passage */ }
    }))).then(() => { if (!parti && aLire.length) setMemos(lire()); });
    return () => { parti = true; };
  }, [cles]); // eslint-disable-line react-hooks/exhaustive-deps

  const nouvelles = useMemo(() => series
    .map(serie => ({ serie, saison: saisonNouvelle(entrees[cleMedia(serie)]?.vus, memos[cleMedia(serie)]) }))
    .filter(x => x.saison), [cles, entrees, memos]); // eslint-disable-line react-hooks/exhaustive-deps

  function ecarter(serie) {
    const cle = cleMedia(serie), tous = lire();
    ecrire({ ...tous, [cle]: { ...tous[cle], base: tous[cle]?.s } });
    setMemos(lire());
  }
  return { nouvelles, ecarter };
}
