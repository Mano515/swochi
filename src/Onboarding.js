/* Premier lancement : à quoi sert Swochi, puis par où commencer. */

import { useEffect, useState } from "react";
import Logo from "./Logo";
import { cleMedia, normaliserMedia } from "./filtres";
import { IconeCoche, IconeCoeur, IconeOeil, IconePlay, IconeRecherche } from "./Icones";

const KEY = process.env.REACT_APP_TMDB_KEY;

const PROMESSES = [
  { Icone: IconePlay,  titre: "Reprends au bon épisode",   texte: "Coche ce que tu regardes, Swochi retient où tu en es." },
  { Icone: IconeOeil,  titre: "Garde la trace de tout",    texte: "Dates, avis, temps passé et prochaines sorties." },
  { Icone: IconeCoeur, titre: "Trouve quoi regarder",      texte: "Swipe des idées, puis compare avec tes amis." },
];

async function chercherSeries(texte, signal) {
  const base = `api_key=${KEY}&language=fr-FR`;
  const urls = texte
    ? [`search/tv?${base}&query=${encodeURIComponent(texte)}`]
    : [`trending/tv/week?${base}`, `discover/tv?${base}&sort_by=vote_count.desc&with_original_language=en|fr|es|ko|ja`];
  const pages = await Promise.all(urls.map(u => fetch(`https://api.themoviedb.org/3/${u}`, { signal }).then(r => { if (!r.ok) throw new Error(`TMDB ${r.status}`); return r.json(); })));
  // Une série du moment, une série connue, et ainsi de suite.
  const res = new Map();
  for (let i = 0; i < 20; i++) for (const p of pages) {
    const s = p.results?.[i];
    if (s?.poster_path) { const n = normaliserMedia(s, "tv"); res.set(cleMedia(n), n); }
  }
  return [...res.values()];
}

function ChoixSeries({ onValider, onRetour }) {
  const [texte, setTexte] = useState("");
  const [series, setSeries] = useState([]);
  const [choisies, setChoisies] = useState(new Map());
  const [etat, setEtat] = useState("chargement");
  const [essai, setEssai] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      setEtat("chargement");
      chercherSeries(texte.trim(), ctrl.signal)
        .then(r => { setSeries(r); setEtat("pret"); })
        .catch(() => { if (!ctrl.signal.aborted) setEtat("erreur"); });
    }, texte ? 320 : 0);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [texte, essai]);

  const basculer = s => setChoisies(prev => {
    const m = new Map(prev), cle = cleMedia(s);
    if (m.has(cle)) m.delete(cle); else m.set(cle, s);
    return m;
  });
  // Une série choisie reste visible quand on cherche la suivante.
  const affichees = texte.trim() ? series : [...choisies.values(), ...series.filter(s => !choisies.has(cleMedia(s)))];

  return (
    <div className="accueil-choix">
      <h2>Quelles séries regardes-tu ?</h2>
      <div className="accueil-recherche">
        <IconeRecherche taille={18} />
        <input type="search" value={texte} onChange={e => setTexte(e.target.value)} placeholder="Chercher une série" aria-label="Chercher une série" />
      </div>
      <div className="accueil-grille" aria-busy={etat === "chargement"}>
        {affichees.map(s => {
          const choisie = choisies.has(cleMedia(s));
          return (
            <button key={cleMedia(s)} type="button" aria-pressed={choisie} aria-label={s.title} onClick={() => basculer(s)}>
              <img src={`https://image.tmdb.org/t/p/w185${s.poster_path}`} alt="" loading="lazy" decoding="async" />
              {choisie && <span className="accueil-coche"><IconeCoche taille={18} /></span>}
              <small>{s.title}</small>
            </button>
          );
        })}
        {etat === "pret" && affichees.length === 0 && <p>Aucune série trouvée.</p>}
        {etat === "erreur" && <p role="alert">Séries indisponibles. <button type="button" className="suivi-btn" onClick={() => setEssai(n => n + 1)}>Réessayer</button></p>}
      </div>
      <div className="accueil-pied">
        <button type="button" className="suivi-btn" onClick={onRetour}>Retour</button>
        <button type="button" className="suivi-btn suivi-btn--plein" disabled={!choisies.size} onClick={() => onValider([...choisies.values()])}>
          {choisies.size ? `Suivre ${choisies.size} série${choisies.size > 1 ? "s" : ""}` : "Choisis une série"}
        </button>
      </div>
    </div>
  );
}

/** onTerminer("suivi" | "import" | "decouvrir" | "connexion", seriesChoisies) */
export default function Onboarding({ onTerminer, connecte = false }) {
  const [etape, setEtape] = useState("bienvenue");

  function finir(vers, series = []) {
    try { localStorage.setItem("swochi_onboarded", "1"); } catch { /* stockage indisponible */ }
    onTerminer(vers, series);
  }

  return (
    <div role="dialog" aria-modal="true" aria-label="Bienvenue sur Swochi" className="accueil">
      {etape === "series" ? (
        <ChoixSeries onRetour={() => setEtape("bienvenue")} onValider={series => finir("suivi", series)} />
      ) : (
        <div className="accueil-corps">
          <Logo hauteur={44} />
          <h1>Tes séries et tes films, au même endroit</h1>
          <ul>
            {PROMESSES.map(p => (
              <li key={p.titre}><span><p.Icone taille={22} /></span><p><strong>{p.titre}</strong>{p.texte}</p></li>
            ))}
          </ul>
          <h2>Par où tu commences ?</h2>
          <button type="button" className="suivi-btn suivi-btn--plein" onClick={() => setEtape("series")}>Choisir les séries que je regarde</button>
          <button type="button" className="suivi-btn" onClick={() => finir("import")}>Importer de TV Time, Trakt ou Letterboxd</button>
          <button type="button" className="suivi-btn" onClick={() => finir("decouvrir")}>Découvrir des films</button>
          {!connecte && <button type="button" className="accueil-lien" onClick={() => finir("connexion")}>J'ai déjà un compte</button>}
        </div>
      )}
    </div>
  );
}
