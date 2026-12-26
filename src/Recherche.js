import { useState, useEffect, useRef } from "react";
import { IconeCroix, IconeCoeur, IconeOeil, IconeRecherche } from "./Icones";
import { createPortal } from "react-dom";
import { motion, AnimatePresence } from "framer-motion";

const KEY = process.env.REACT_APP_TMDB_KEY;

function formatDuree(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m}min`;
  if (!m) return `${h}h`;
  return `${h}h${m}`;
}

/* ── Panneau détail film (réutilise le style BottomSheet) ── */
function DetailFilm({ film, onClose, retourEnfantRef }) {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!film) return undefined;
    const fermer = () => { onClose(); return true; };
    if (retourEnfantRef) retourEnfantRef.current = fermer;
    const onTouche = e => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onTouche);
    return () => {
      window.removeEventListener("keydown", onTouche);
      if (retourEnfantRef?.current === fermer) retourEnfantRef.current = null;
    };
  }, [film, onClose, retourEnfantRef]);

  useEffect(() => {
    if (!film) return undefined;
    let cancelled = false;
    setDetails(null);
    setLoading(true);
    (async () => {
      try {
        const [dRes, cRes, vRes] = await Promise.all([
          fetch(`https://api.themoviedb.org/3/movie/${film.id}?api_key=${KEY}&language=fr-FR`),
          fetch(`https://api.themoviedb.org/3/movie/${film.id}/credits?api_key=${KEY}&language=fr-FR`),
          fetch(`https://api.themoviedb.org/3/movie/${film.id}/videos?api_key=${KEY}&language=fr-FR`),
        ]);
        const [d, c, v] = await Promise.all([dRes.json(), cRes.json(), vRes.json()]);
        let trailerKey = v.results?.find(x => x.type === "Trailer" && x.site === "YouTube")?.key
                      || v.results?.find(x => x.site === "YouTube")?.key || null;
        if (!trailerKey) {
          const enV = await fetch(`https://api.themoviedb.org/3/movie/${film.id}/videos?api_key=${KEY}&language=en-US`);
          const enD = await enV.json();
          trailerKey = enD.results?.find(x => x.type === "Trailer" && x.site === "YouTube")?.key
                    || enD.results?.find(x => x.site === "YouTube")?.key || null;
        }
        if (!cancelled) setDetails({
          synopsis:    d.overview || "Aucun synopsis disponible.",
          genres:      d.genres?.map(g => g.name).join(", ") || "—",
          duree:       d.runtime ? formatDuree(d.runtime) : null,
          note:        d.vote_average > 0 ? d.vote_average.toFixed(1) : null,
          annee:       d.release_date?.slice(0, 4) || null,
          realisateur: c.crew?.find(p => p.job === "Director")?.name || null,
          acteurs:     c.cast?.slice(0, 5).map(a => a.name).join(", ") || null,
          trailerKey,
        });
      } catch {
        if (!cancelled) setDetails({ synopsis: "Impossible de charger les informations.", genres: null, duree: null, note: null, annee: null, realisateur: null, acteurs: null, trailerKey: null });
      }
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [film]);

  const sheet = (
    <AnimatePresence>
      {film && (
        <>
          <motion.div
            key="backdrop-detail"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
            style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(4px)", zIndex: 1200 }}
          />
          <motion.div
            key="sheet-detail"
            role="dialog"
            aria-modal="true"
            aria-label={`Détails de ${film.title}`}
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 300 }}
            onClick={e => e.stopPropagation()}
            style={{
              position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 1201,
              background: "var(--surface)", borderRadius: "20px 20px 0 0",
              boxShadow: "0 -4px 40px rgba(0,0,0,0.5)",
              maxHeight: "88vh", maxWidth: "650px", margin: "0 auto",
              display: "flex", flexDirection: "column",
            }}
          >
            {/* Handle */}
            <div style={{ display: "flex", justifyContent: "center", padding: "12px 0 8px", flexShrink: 0 }}>
              <div style={{ width: "40px", height: "4px", borderRadius: "2px", background: "var(--border-2)" }} />
            </div>

            {/* Header */}
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "0 20px 16px", flexShrink: 0, borderBottom: "1px solid var(--divider)",
            }}>
              <div style={{ minWidth: 0, paddingRight: "12px" }}>
                <p style={{ margin: 0, fontSize: "var(--t-lg)", fontWeight: "700", color: "var(--text)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{film.title}</p>
                {film.release_date && <p style={{ margin: "2px 0 0", fontSize: "var(--t-sm)", color: "var(--text-3)" }}>{film.release_date.slice(0, 4)}</p>}
              </div>
              <button onClick={onClose} style={{ background: "var(--surface-3)", border: "none", color: "var(--text-2)", minWidth: "var(--touch)", minHeight: "var(--touch)", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 }} aria-label="Fermer"><IconeCroix taille={16} /></button>
            </div>

            {/* Body */}
            <div style={{ overflowY: "auto", padding: "var(--s-5)", flex: 1, WebkitOverflowScrolling: "touch" }}>
              {loading ? (
                <div style={{ display: "flex", justifyContent: "center", padding: "40px 0" }}>
                  <div style={{ width: "32px", height: "32px", border: "3px solid var(--border-2)", borderTopColor: "var(--accent)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                </div>
              ) : details && (
                <>
                  {/* Meta pills */}
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "20px" }}>
                    {[details.annee, details.duree, details.note && `★ ${details.note}`].filter(Boolean).map(tag => (
                      <span key={tag} style={{ background: "var(--surface-3)", border: "1px solid var(--border)", borderRadius: "var(--r-lg)", padding: "5px 12px", fontSize: "var(--t-sm)", color: "var(--text-2)", fontWeight: "500" }}>{tag}</span>
                    ))}
                  </div>

                  {/* Trailer */}
                  {details.trailerKey && (
                    <div style={{ marginBottom: "20px" }}>
                      <SectionLabel>BANDE-ANNONCE</SectionLabel>
                      <div style={{ position: "relative", paddingBottom: "56.25%", borderRadius: "var(--r-sm)", overflow: "hidden", background: "#000" }}>
                        <iframe src={`https://www.youtube.com/embed/${details.trailerKey}?rel=0&modestbranding=1`} title="Bande-annonce" referrerPolicy="strict-origin-when-cross-origin" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowFullScreen style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: "none" }} />
                      </div>
                    </div>
                  )}

                  {details.genres    && <DetailSection label="GENRES"      value={details.genres} />}
                  <div style={{ marginBottom: "20px" }}>
                    <SectionLabel>SYNOPSIS</SectionLabel>
                    <p style={{ margin: 0, fontSize: "var(--t-sm)", lineHeight: "1.65", color: "var(--text-2)" }}>{details.synopsis}</p>
                  </div>
                  {details.realisateur && <DetailSection label="RÉALISATEUR" value={details.realisateur} />}
                  {details.acteurs     && <DetailSection label="ACTEURS"     value={details.acteurs} />}
                </>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );

  return createPortal(sheet, document.body);
}

function SectionLabel({ children }) {
  return <p style={{ margin: "0 0 6px", fontSize: "var(--t-xs)", fontWeight: "700", letterSpacing: "0.8px", color: "var(--text-3)" }}>{children}</p>;
}
function DetailSection({ label, value }) {
  return <div style={{ marginBottom: "20px" }}><SectionLabel>{label}</SectionLabel><p style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text)", lineHeight: "1.5" }}>{value}</p></div>;
}

/* ── Badge liste ── */
function ListeBadge({ liste }) {
  const config = {
    aVoir:        { label: "À voir",    color: "var(--green-txt)",  bg: "rgba(34,197,94,0.1)"   },
    pasInteresse: { label: "Pas intéressé", color: "var(--text-3)", bg: "var(--surface-3)"   },
    dejavu:       { label: "Déjà vu",   color: "var(--blue-txt)",   bg: "rgb(var(--accent-rvb) / 0.1)"  },
  }[liste];
  if (!config) return null;
  return (
    <span style={{
      display: "inline-block", fontSize: "var(--t-xs)", fontWeight: "600",
      color: config.color, background: config.bg,
      borderRadius: "var(--r-lg)", padding: "3px 10px",
    }}>{config.label}</span>
  );
}

/* ── Ligne résultat ── */
function LigneFilm({ film, listes, onAVoir, onPasInteresse, onDejaVu, onOuvrirDetail }) {
  const dansList = listes.aVoir.some(f => f.id === film.id)       ? "aVoir"
                 : listes.pasInteresse.some(f => f.id === film.id) ? "pasInteresse"
                 : listes.dejavu.some(f => f.id === film.id)       ? "dejavu"
                 : null;

  return (
    <div style={{
      display: "flex", alignItems: "center", gap: "14px",
      padding: "12px 0",
      borderBottom: "1px solid var(--divider)",
      cursor: "pointer",
    }}
      onClick={() => onOuvrirDetail(film)}
    >
      {/* Affiche */}
      <div style={{
        width: "52px", height: "78px", flexShrink: 0,
        borderRadius: "var(--r-xs)", overflow: "hidden",
        background: "var(--surface-3)",
        boxShadow: "0 2px 8px rgba(0,0,0,0.35)",
      }}>
        {film.poster_path
          ? <img src={`https://image.tmdb.org/t/p/w92${film.poster_path}`} alt="" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
          : <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "var(--t-xl)" }}>🎬</div>
        }
      </div>

      {/* Texte */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <p style={{ margin: "0 0 3px", fontWeight: "600", fontSize: "var(--t-md)", color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {film.title}
        </p>
        <p style={{ margin: "0 0 6px", fontSize: "var(--t-xs)", color: "var(--text-3)" }}>
          {[film.release_date?.slice(0, 4), film.vote_average > 0 && `⭐ ${film.vote_average.toFixed(1)}`].filter(Boolean).join("  ·  ")}
        </p>
        {dansList
          ? <ListeBadge liste={dansList} />
          : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }} onClick={e => e.stopPropagation()}>
              <button
                onClick={() => onPasInteresse(film)}
                style={{ ...pillBtn, color: "var(--text-3)", borderColor: "var(--border-2)" }}
              ><IconeCroix taille={13} /> Passer</button>
              <button
                onClick={() => onDejaVu(film)}
                style={{ ...pillBtn, color: "var(--blue-txt)", borderColor: "var(--blue)", background: "rgb(var(--accent-rvb) / 0.08)" }}
              ><IconeOeil taille={13} /> Déjà vu</button>
              <button
                onClick={() => onAVoir(film)}
                style={{ ...pillBtn, color: "var(--green-txt)", borderColor: "var(--green)", background: "rgba(34,197,94,0.08)" }}
              ><IconeCoeur taille={13} /> À voir</button>
            </div>
          )
        }
      </div>

      {/* Flèche */}
      <span style={{ color: "var(--text-4)", fontSize: "var(--t-md)", flexShrink: 0 }}>›</span>
    </div>
  );
}

const pillBtn = {
  display: "inline-flex",
  alignItems: "center",
  gap: "5px",
  background: "transparent",
  border: "1px solid",
  borderRadius: "var(--r-lg)",
  padding: "6px 11px",
  minHeight: "34px",
  fontSize: "var(--t-xs)",
  fontWeight: "600",
  cursor: "pointer",
  transition: "opacity 0.15s",
};

/* ── Composant principal Recherche ── */
export default function Recherche({ onFermer, listes, onAVoir, onPasInteresse, onDejaVu, retourEnfantRef }) {
  const [query, setQuery]         = useState("");
  const [resultats, setResultats] = useState([]);
  const [loading, setLoading]     = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [filmDetail, setFilmDetail]   = useState(null);
  const inputRef = useRef(null);
  const timer    = useRef(null);

  useEffect(() => { setTimeout(() => inputRef.current?.focus(), 50); }, []);

  useEffect(() => {
    clearTimeout(timer.current);
    if (!query.trim()) { setResultats([]); setHasSearched(false); return; }
    const ctrl = new AbortController();
    timer.current = setTimeout(async () => {
      setLoading(true);
      setHasSearched(true);
      try {
        const res  = await fetch(`https://api.themoviedb.org/3/search/movie?api_key=${KEY}&language=fr-FR&query=${encodeURIComponent(query.trim())}&page=1`, { signal: ctrl.signal });
        const data = await res.json();
        setResultats(data.results?.filter(f => f.poster_path) ?? []);
      } catch (e) {
        if (e?.name === "AbortError") return;
        setResultats([]);
      }
      setLoading(false);
    }, 380);
    return () => { clearTimeout(timer.current); ctrl.abort(); };
  }, [query]);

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
      {/* Barre de recherche */}
      <div style={{
        padding: "calc(var(--s-3) + env(safe-area-inset-top)) var(--gutter) var(--s-3)",
        borderBottom: "1px solid var(--border)",
        flexShrink: 0,
        display: "flex", alignItems: "center", gap: "12px",
      }}>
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
            type="text"
            placeholder="Titre, acteur, réalisateur…"
            value={query}
            onChange={e => setQuery(e.target.value)}
            style={{
              flex: 1, minWidth: 0, border: "none", background: "none", outline: "none",
              color: "var(--text)", fontSize: "var(--t-md)", padding: "13px 0",
            }}
          />
          {query && (
            <button onClick={() => setQuery("")} style={{ background: "var(--surface-3)", border: "none", color: "var(--text-3)", width: "26px", height: "26px", borderRadius: "50%", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }} aria-label="Effacer la recherche"><IconeCroix taille={12} /></button>
          )}
        </div>
        <button
          onClick={onFermer}
          style={{ background: "none", border: "none", color: "var(--accent-txt)", fontSize: "var(--t-md)", fontWeight: "600", cursor: "pointer", padding: "0 4px", minHeight: "var(--touch)", flexShrink: 0, whiteSpace: "nowrap" }}
        >Annuler</button>
      </div>

      {/* Corps */}
      <div style={{
        flex: 1, overflowY: "auto", WebkitOverflowScrolling: "touch",
        paddingBottom: "calc(var(--s-5) + env(safe-area-inset-bottom))",
      }}>

        {/* État vide initial */}
        {!query && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "80px 32px", gap: "12px", textAlign: "center" }}>
            <span style={{ fontSize: "48px" }}>🎬</span>
            <p style={{ margin: 0, fontSize: "var(--t-md)", fontWeight: "600", color: "var(--text)" }}>Cherche un film</p>
            <p style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text-3)", lineHeight: "1.6" }}>Tape un titre pour trouver n'importe quel film et l'ajouter à ta liste.</p>
          </div>
        )}

        {/* Chargement */}
        {loading && (
          <div style={{ display: "flex", justifyContent: "center", padding: "48px 0" }}>
            <div style={{ width: "28px", height: "28px", border: "3px solid var(--border-2)", borderTopColor: "var(--accent)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
          </div>
        )}

        {/* Aucun résultat */}
        {!loading && hasSearched && resultats.length === 0 && (
          <div style={{ textAlign: "center", padding: "64px 32px" }}>
            <p style={{ fontSize: "var(--t-3xl)", margin: "0 0 12px" }}>🤷</p>
            <p style={{ margin: "0 0 6px", fontSize: "var(--t-md)", fontWeight: "600", color: "var(--text)" }}>Aucun résultat</p>
            <p style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text-3)" }}>Vérifie l'orthographe ou essaie un autre titre.</p>
          </div>
        )}

        {/* Résultats */}
        {!loading && resultats.length > 0 && (
          <div style={{ padding: "0 16px" }}>
            <p style={{ margin: "12px 0 4px", fontSize: "var(--t-xs)", color: "var(--text-3)", fontWeight: "600", letterSpacing: "0.5px" }}>
              {resultats.length} résultat{resultats.length > 1 ? "s" : ""}
            </p>
            {resultats.map(film => (
              <LigneFilm
                key={film.id}
                film={film}
                listes={listes}
                onAVoir={f => { onAVoir(f); }}
                onPasInteresse={f => { onPasInteresse(f); }}
                onDejaVu={f => { onDejaVu(f); }}
                onOuvrirDetail={setFilmDetail}
              />
            ))}
          </div>
        )}
      </div>
    </motion.div>
    <DetailFilm film={filmDetail} onClose={() => setFilmDetail(null)} retourEnfantRef={retourEnfantRef} />
    </motion.div>
  );
}
