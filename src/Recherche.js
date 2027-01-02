import { useState, useEffect, useRef } from "react";
import { IconeCroix, IconeCoeur, IconeOeil, IconePlay, IconeRecherche } from "./Icones";
import { motion } from "framer-motion";
import { cleMedia, normaliserMedia, typeDe } from "./filtres";
import FicheFilm from "./FicheFilm";
import { vibrer } from "./native";

const KEY = process.env.REACT_APP_TMDB_KEY;

const FILTRES_RECHERCHE = [
  { key: "all",   label: "Tous"   },
  { key: "movie", label: "Films"  },
  { key: "tv",    label: "Séries" },
];

/* ── Badge liste ── */
function ListeBadge({ liste }) {
  const config = {
    aVoir:        { label: "À voir",   color: "var(--green-txt)", bg: "rgba(34,197,94,0.12)" },
    enCours:      { label: "En cours", color: "var(--amber-txt)", bg: "rgba(245,158,11,0.14)" },
    pasInteresse: { label: "Ignoré",   color: "var(--red-txt)",   bg: "rgba(239,68,68,0.12)" },
    dejavu:       { label: "Déjà vu",  color: "var(--blue-txt)",  bg: "rgb(var(--accent-rvb) / 0.12)" },
  }[liste];
  if (!config) return null;
  return (
    <span style={{
      display: "inline-block", fontSize: "var(--t-xs)", fontWeight: "700",
      color: config.color, background: config.bg,
      borderRadius: "var(--r-pill)", padding: "4px 11px",
    }}>{config.label}</span>
  );
}

/* ── Ligne résultat ── */
function LigneFilm({ film, listes, onAVoir, onEnCours, onPasInteresse, onDejaVu, onOuvrirDetail }) {
  const cm = cleMedia(film);
  const estSerie = typeDe(film) === "tv";
  const dansList = (listes.aVoir || []).some(f => cleMedia(f) === cm)        ? "aVoir"
                 : (listes.enCours || []).some(f => cleMedia(f) === cm)      ? "enCours"
                 : (listes.pasInteresse || []).some(f => cleMedia(f) === cm) ? "pasInteresse"
                 : (listes.dejavu || []).some(f => cleMedia(f) === cm)       ? "dejavu"
                 : null;

  const details = [film.release_date?.slice(0, 4), film.vote_average > 0 && `★ ${film.vote_average.toFixed(1)}`].filter(Boolean).join(" · ");
  const gestes = [
    { cle: "non",  nom: `Ignorer ${film.title}`, Icone: IconeCroix, faire: onPasInteresse },
    { cle: "vu",   nom: `Marquer ${film.title} comme déjà vu`, Icone: IconeOeil, faire: onDejaVu },
    estSerie && onEnCours && { cle: "cours", nom: `Ajouter ${film.title} en cours`, Icone: IconePlay, faire: onEnCours },
    { cle: "oui",  nom: `Ajouter ${film.title} à voir`, Icone: IconeCoeur, faire: onAVoir },
  ].filter(Boolean);

  return (
    <li className="resultat">
      <button type="button" className="resultat-ouvrir" aria-label={`Ouvrir ${film.title}${details ? `, ${details}` : ""}`} onClick={() => onOuvrirDetail(film)}>
        {film.poster_path
          ? <img src={`https://image.tmdb.org/t/p/w92${film.poster_path}`} alt="" loading="lazy" decoding="async" />
          : <span className="resultat-sans-affiche">{estSerie ? "📺" : "🎬"}</span>}
        <span className="resultat-texte">
          <strong>{film.title}</strong>
          <small><span className={`resultat-type${estSerie ? " resultat-type--serie" : ""}`}>{estSerie ? "Série" : "Film"}</span> {details}</small>
          {dansList && <span><ListeBadge liste={dansList} /></span>}
        </span>
      </button>
      {!dansList && (
        <div className="resultat-gestes">
          {gestes.map(({ cle, nom, Icone, faire }) => (
            <button key={cle} type="button" className={`geste geste--${cle}`} aria-label={nom} onClick={() => { vibrer("leger"); faire(film); }}><Icone taille={19} /></button>
          ))}
        </div>
      )}
    </li>
  );
}

// Recherches récentes : sur cet appareil, effacées à la déconnexion.
const CLE_RECENTES = "swochi_recherches";
const lireRecentes = () => { try { return JSON.parse(localStorage.getItem(CLE_RECENTES)) || []; } catch { return []; } };
function noterRecente(texte) {
  const t = texte.trim();
  if (t.length < 2) return;
  const suite = [t, ...lireRecentes().filter(x => x.toLowerCase() !== t.toLowerCase())].slice(0, 8);
  try { localStorage.setItem(CLE_RECENTES, JSON.stringify(suite)); } catch { /* plein : sans importance */ }
}

let tendances = null; // une seule lecture par ouverture de l'application
const chargerTendances = () => (tendances ||= fetch(`https://api.themoviedb.org/3/trending/all/week?api_key=${KEY}&language=fr-FR`)
  .then(r => { if (!r.ok) throw new Error(`TMDB ${r.status}`); return r.json(); })
  .then(d => (d.results || []).filter(x => x.media_type !== "person" && x.poster_path).map(x => normaliserMedia(x, x.media_type)))
  .catch(() => { tendances = null; return []; }));

/* ── Composant principal Recherche ── */
export default function Recherche({ onFermer, listes, onAVoir, onEnCours, onPasInteresse, onDejaVu, retourEnfantRef }) {
  const [query, setQuery]             = useState("");
  const [filtreType, setFiltreType]   = useState("all");
  const [resultats, setResultats]     = useState([]);
  const [loading, setLoading]         = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [filmDetail, setFilmDetail]   = useState(null);
  const [erreur, setErreur]           = useState(null);  // null | "reseau" | "service" | "suite"
  const [suite, setSuite]             = useState(null);  // numéro de la prochaine page
  const [essai, setEssai]             = useState(0);
  const [essaiSuite, setEssaiSuite]   = useState(0);
  const [recentes, setRecentes]       = useState(lireRecentes);
  const [enVue, setEnVue]             = useState([]);
  const finRef   = useRef(null);
  const inputRef = useRef(null);
  const timer    = useRef(null);

  useEffect(() => { setTimeout(() => inputRef.current?.focus(), 50); }, []);

  useEffect(() => {
    let parti = false;
    chargerTendances().then(l => { if (!parti) setEnVue(l); });
    return () => { parti = true; };
  }, []);

  // Échap ferme la fiche d'abord (elle s'en charge), la recherche ensuite.
  useEffect(() => {
    if (filmDetail) return undefined;
    const surTouche = e => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", surTouche);
    return () => window.removeEventListener("keydown", surTouche);
  }, [filmDetail, onFermer]);

  const ouvrir = f => { if (query) noterRecente(query); setFilmDetail(f); };
  const ligne = film => (
    <LigneFilm key={cleMedia(film)} film={film} listes={listes} onAVoir={retenir(onAVoir)} onEnCours={onEnCours && retenir(onEnCours)}
      onPasInteresse={retenir(onPasInteresse)} onDejaVu={retenir(onDejaVu)} onOuvrirDetail={ouvrir} />
  );
  function retenir(faire) { return f => { if (query) noterRecente(query); faire(f); }; }

  // Sans affiche : gardés, mais après les autres.
  async function chercher(page, signal) {
    const endpoint = filtreType === "all" ? "search/multi" : `search/${filtreType}`;
    const r = await fetch(`https://api.themoviedb.org/3/${endpoint}?api_key=${KEY}&language=fr-FR&query=${encodeURIComponent(query.trim())}&page=${page}`, { signal });
    if (!r.ok) throw new Error(`TMDB ${r.status}`);
    const data = await r.json();
    const items = (data.results ?? [])
      .filter(x => filtreType !== "all" || x.media_type === "movie" || x.media_type === "tv")
      .map(x => normaliserMedia(x, filtreType === "all" ? x.media_type : filtreType));
    return {
      items: [...items.filter(f => f.poster_path), ...items.filter(f => !f.poster_path)],
      total: data.total_pages || 1,
    };
  }

  useEffect(() => {
    clearTimeout(timer.current);
    setErreur(null);
    setSuite(null);
    if (!query.trim()) { setResultats([]); setHasSearched(false); setLoading(false); return undefined; }
    const ctrl = new AbortController();
    timer.current = setTimeout(async () => {
      setLoading(true);
      setHasSearched(true);
      try {
        const { items, total } = await chercher(1, ctrl.signal);
        setResultats(items);
        setSuite(total > 1 ? 2 : null);
      } catch (e) {
        if (ctrl.signal.aborted) return;
        setResultats([]);
        setErreur(navigator.onLine === false ? "reseau" : "service");
      }
      setLoading(false);
    }, 320);
    return () => { clearTimeout(timer.current); ctrl.abort(); };
  }, [query, filtreType, essai]); // eslint-disable-line react-hooks/exhaustive-deps

  // Page suivante quand le bas de la liste approche.
  useEffect(() => {
    if (!suite || loading || !finRef.current || !window.IntersectionObserver) return undefined;
    const ctrl = new AbortController();
    const obs = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting) return;
      obs.disconnect();
      try {
        const { items, total } = await chercher(suite, ctrl.signal);
        setResultats(avant => {
          const connus = new Set(avant.map(cleMedia));
          return [...avant, ...items.filter(f => !connus.has(cleMedia(f)))];
        });
        setSuite(suite < total ? suite + 1 : null);
      } catch { if (!ctrl.signal.aborted) setErreur("suite"); }
    }, { rootMargin: "400px" });
    obs.observe(finRef.current);
    return () => { obs.disconnect(); ctrl.abort(); };
  }, [suite, loading, essaiSuite]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.15 }}
      style={{
        position: "fixed", inset: 0, zIndex: 800,
        background: "rgba(0,0,0,0.5)",
        backdropFilter: "blur(4px)",
        display: "flex", alignItems: "flex-start", justifyContent: "center",
        padding: "0",
      }}
      onClick={onFermer}
    >
      <motion.div
        initial={{ opacity: 0, y: -8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -8 }}
        transition={{ duration: 0.18 }}
        onClick={e => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Recherche"
        style={{
          width: "100%",
          maxWidth: "600px",
          height: "100%",
          maxHeight: "100%",
          background: "var(--bg)",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 8px 40px rgba(0,0,0,0.4)",
        }}
      >
        {/* Barre de recherche + filtre Tous / Films / Séries */}
        <div style={{
          padding: "calc(var(--s-3) + env(safe-area-inset-top)) var(--gutter) var(--s-3)",
          borderBottom: "1px solid var(--border)",
          flexShrink: 0,
          display: "flex", flexDirection: "column", gap: "10px",
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <div style={{
              flex: 1, minWidth: 0,
              display: "flex", alignItems: "center", gap: "10px",
              background: "var(--surface-2)",
              border: "1.5px solid var(--border-2)",
              borderRadius: "var(--r-md)",
              padding: "0 14px",
              transition: "border-color 0.2s",
            }}>
              <span style={{ color: "var(--text-3)", display: "flex", flexShrink: 0 }}><IconeRecherche taille={18} /></span>
              <input
                ref={inputRef}
                type="search"
                enterKeyHint="search"
                aria-label="Chercher un film ou une série"
                placeholder="Film, série…"
                value={query}
                onChange={e => setQuery(e.target.value)}
                style={{
                  flex: 1, minWidth: 0, border: "none", background: "none", outline: "none",
                  color: "var(--text)", fontSize: "var(--t-md)", padding: "13px 0",
                }}
              />
              {query && (
                <button onClick={() => setQuery("")} style={{ background: "var(--surface-3)", border: "none", color: "var(--text-2)", width: "36px", height: "36px", borderRadius: "50%", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }} aria-label="Effacer la recherche"><IconeCroix taille={12} /></button>
              )}
            </div>
            <button
              onClick={onFermer}
              style={{ background: "none", border: "none", color: "var(--accent-txt)", fontSize: "var(--t-md)", fontWeight: "600", cursor: "pointer", padding: "0 4px", minHeight: "var(--touch)", flexShrink: 0, whiteSpace: "nowrap" }}
            >Annuler</button>
          </div>

          <div role="group" aria-label="Filtrer par type" className="puces" style={{ margin: 0 }}>
            {FILTRES_RECHERCHE.map(opt => (
              <button key={opt.key} type="button" className="puce puce--pleine" aria-pressed={filtreType === opt.key} onClick={() => setFiltreType(opt.key)}>{opt.label}</button>
            ))}
          </div>
        </div>

        {/* Corps */}
        <div style={{
          flex: 1, overflowY: "auto", WebkitOverflowScrolling: "touch",
          paddingBottom: "calc(var(--s-5) + env(safe-area-inset-bottom))",
        }}>
          {!query && (
            <div className="recherche-accueil">
              {recentes.length > 0 && (
                <section aria-label="Recherches récentes">
                  <div className="recherche-tete">
                    <h2 className="suivi-titre">Récentes</h2>
                    <button type="button" className="accueil-lien" onClick={() => { localStorage.removeItem(CLE_RECENTES); setRecentes([]); }}>Effacer</button>
                  </div>
                  <div className="puces">
                    {recentes.map(r => <button key={r} type="button" className="puce" onClick={() => setQuery(r)}>{r}</button>)}
                  </div>
                </section>
              )}
              {enVue.length > 0 && <h2 className="suivi-titre">En ce moment</h2>}
              <ul className="resultats">{enVue.map(ligne)}</ul>
            </div>
          )}

          {loading && (
            <div style={{ display: "flex", justifyContent: "center", padding: "48px 0" }}>
              <div style={{ width: "28px", height: "28px", border: "3px solid var(--border-2)", borderTopColor: "var(--accent)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
            </div>
          )}

          {!loading && (erreur === "reseau" || erreur === "service") && (
            <div role="alert" className="recherche-erreur">
              <p>{erreur === "reseau" ? "Pas de connexion Internet" : "La recherche ne répond pas"}</p>
              <button type="button" className="suivi-btn" onClick={() => setEssai(n => n + 1)}>Réessayer</button>
            </div>
          )}

          {!loading && !erreur && hasSearched && resultats.length === 0 && (
            <div style={{ textAlign: "center", padding: "64px 32px" }}>
              <p style={{ fontSize: "var(--t-3xl)", margin: "0 0 12px" }}>🤷</p>
              <p style={{ margin: "0 0 6px", fontSize: "var(--t-md)", fontWeight: "600", color: "var(--text)" }}>Aucun résultat</p>
              <p style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text-3)" }}>Vérifie l'orthographe ou essaie un autre titre.</p>
            </div>
          )}

          {!loading && resultats.length > 0 && (
            <div style={{ padding: "0 16px" }}>
              <p style={{ margin: "12px 0 4px", fontSize: "var(--t-xs)", color: "var(--text-3)", fontWeight: "600", letterSpacing: "0.5px" }}>
                {resultats.length}{suite ? " premiers résultats" : ` résultat${resultats.length > 1 ? "s" : ""}`}
              </p>
              <ul className="resultats">{resultats.map(ligne)}</ul>
              {suite && <div ref={finRef} className="recherche-erreur">
                {erreur === "suite" && <button type="button" className="suivi-btn" onClick={() => { setErreur(null); setEssaiSuite(n => n + 1); }}>Charger la suite</button>}
              </div>}
            </div>
          )}
        </div>
      </motion.div>

      <FicheFilm
        film={filmDetail}
        suiviEpisodes
        onClose={() => setFilmDetail(null)}
        retourEnfantRef={retourEnfantRef}
        zIndex={1200}
      />
    </motion.div>
  );
}
