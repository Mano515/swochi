/* ══════════════════════════════════════════════════
   FicheFilm : fiche détail unifiée (Swipe, Recherche,
   Mes films, Amis). Un seul appel TMDB mis en cache
   (append_to_response=credits,videos,watch/providers)
   pour afficher durée, plateformes FR, bande-annonce
   cliquable, synopsis, réalisateur et acteurs.
══════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, animate, motion, useMotionValue } from "framer-motion";
import { IconeCroix } from "./Icones";

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
const cacheDetails = new Map();

function formatDuree(minutes) {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}

async function chargerDetailsFilm(filmId) {
  if (cacheDetails.has(filmId)) return cacheDetails.get(filmId);
  const res = await fetch(
    `https://api.themoviedb.org/3/movie/${filmId}?api_key=${TMDB_KEY}&language=fr-FR&append_to_response=credits,videos,watch/providers`
  );
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  const d = await res.json();

  const director = d.credits?.crew?.find(p => p.job === "Director")?.name || null;
  const actors = d.credits?.cast?.slice(0, 5).map(a => a.name).join(", ") || null;

  let trailerKey =
    d.videos?.results?.find(v => v.type === "Trailer" && v.site === "YouTube")?.key ||
    d.videos?.results?.find(v => v.site === "YouTube")?.key ||
    null;

  if (!trailerKey) {
    try {
      const enRes = await fetch(
        `https://api.themoviedb.org/3/movie/${filmId}/videos?api_key=${TMDB_KEY}&language=en-US`
      );
      if (enRes.ok) {
        const enData = await enRes.json();
        trailerKey =
          enData.results?.find(v => v.type === "Trailer" && v.site === "YouTube")?.key ||
          enData.results?.find(v => v.site === "YouTube")?.key ||
          null;
      }
    } catch {
      // Pas bloquant si la bande-annonce EN échoue
    }
  }

  const fr = d["watch/providers"]?.results?.FR || {};
  const vus = new Set();
  const plateformes = (fr.flatrate || [])
    .filter(p => {
      if (!p?.provider_id || vus.has(p.provider_id)) return false;
      vus.add(p.provider_id);
      return true;
    })
    .map(p => ({
      id: p.provider_id,
      nom: p.provider_name,
      logo: p.logo_path,
    }));

  const aLocationOuAchat = Boolean((fr.rent && fr.rent.length) || (fr.buy && fr.buy.length));

  const details = {
    synopsis: d.overview || "Aucun synopsis disponible.",
    genres: d.genres?.map(g => g.name).join(", ") || null,
    duree: formatDuree(d.runtime),
    note: d.vote_average > 0 ? d.vote_average.toFixed(1) : null,
    annee: d.release_date?.slice(0, 4) || null,
    realisateur: director,
    acteurs: actors,
    trailerKey,
    plateformes,
    aLocationOuAchat,
  };
  cacheDetails.set(filmId, details);
  return details;
}

function Label({ children }) {
  return (
    <p style={{
      margin: "0 0 6px",
      fontSize: "var(--t-xs)",
      fontWeight: "700",
      letterSpacing: "0.8px",
      color: "var(--text-3)",
    }}>{children}</p>
  );
}

function Section({ label, value }) {
  if (!value) return null;
  return (
    <div style={{ marginBottom: "20px" }}>
      <Label>{label}</Label>
      <p style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text)", lineHeight: "1.5" }}>{value}</p>
    </div>
  );
}

function FicheFilm({ film, onClose, retourEnfantRef, pied = null, zIndex = 1200 }) {
  const [details, setDetails] = useState(() => (film ? cacheDetails.get(film.id) || null : null));
  const [loading, setLoading] = useState(false);
  const closeRef = useRef(null);
  const sheetY = useMotionValue(0);

  // Fermeture par bouton retour Android et touche Échap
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

  // Animation d'ouverture + focus clavier uniquement sur ordinateur
  useEffect(() => {
    if (!film) return;
    sheetY.set(600);
    animate(sheetY, 0, { type: "spring", damping: 32, stiffness: 300 });
    const estClavierSouris = typeof window !== "undefined"
      && window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches;
    if (estClavierSouris) closeRef.current?.focus();
  }, [film, sheetY]);

  // Chargement des détails (1 seul appel TMDB mis en cache)
  useEffect(() => {
    if (!film) return undefined;
    if (cacheDetails.has(film.id)) {
      setDetails(cacheDetails.get(film.id));
      setLoading(false);
      return undefined;
    }
    if (!TMDB_KEY) {
      setDetails({
        synopsis: film.overview || "Aucun synopsis disponible.",
        genres: null,
        duree: null,
        note: film.vote_average > 0 ? film.vote_average.toFixed(1) : null,
        annee: film.release_date?.slice(0, 4) || null,
        realisateur: null,
        acteurs: null,
        trailerKey: null,
        plateformes: [],
        aLocationOuAchat: false,
      });
      setLoading(false);
      return undefined;
    }
    let annule = false;
    setDetails(null);
    setLoading(true);
    chargerDetailsFilm(film.id)
      .then(d => { if (!annule) { setDetails(d); setLoading(false); } })
      .catch(() => {
        if (!annule) {
          setDetails({
            synopsis: film.overview || "Impossible de charger les informations.",
            genres: null,
            duree: null,
            note: film.vote_average > 0 ? film.vote_average.toFixed(1) : null,
            annee: film.release_date?.slice(0, 4) || null,
            realisateur: null,
            acteurs: null,
            trailerKey: null,
            plateformes: [],
            aLocationOuAchat: false,
          });
          setLoading(false);
        }
      });
    return () => { annule = true; };
  }, [film]);

  function handleDragEnd(_, info) {
    if (info.offset.y > 80 || info.velocity.y > 500) {
      animate(sheetY, 800, { duration: 0.22 });
      onClose();
    } else {
      animate(sheetY, 0, { type: "spring", damping: 30, stiffness: 300 });
    }
  }

  const panneau = (
    <AnimatePresence>
      {film && (
        <>
          <motion.div
            key="fiche-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={onClose}
            style={{
              position: "fixed", inset: 0,
              background: "rgba(0,0,0,0.58)",
              backdropFilter: "blur(3px)",
              WebkitBackdropFilter: "blur(3px)",
              zIndex,
            }}
          />

          <motion.div
            key="fiche-sheet"
            id={`details-${film.id}`}
            role="dialog"
            aria-modal="true"
            aria-label={`Détails de ${film.title}`}
            drag="y"
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0.05, bottom: 0.4 }}
            onDragEnd={handleDragEnd}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 32, stiffness: 300 }}
            onClick={e => e.stopPropagation()}
            style={{
              y: sheetY,
              position: "fixed",
              left: 0, right: 0, bottom: 0,
              zIndex: zIndex + 1,
              background: "var(--surface)",
              borderRadius: "22px 22px 0 0",
              boxShadow: "0 -6px 40px rgba(0,0,0,0.45)",
              maxHeight: "88vh",
              maxWidth: "650px",
              margin: "0 auto",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* Poignée */}
            <div style={{ display: "flex", justifyContent: "center", padding: "12px 0 8px", flexShrink: 0, cursor: "grab" }}>
              <div style={{ width: "40px", height: "4px", borderRadius: "2px", background: "var(--border-2)" }} />
            </div>

            {/* En-tête fixe */}
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px",
              padding: "0 20px 16px", flexShrink: 0, borderBottom: "1px solid var(--divider)",
            }}>
              <div style={{ minWidth: 0 }}>
                <p style={{
                  margin: 0, fontSize: "var(--t-lg)", fontWeight: "700", color: "var(--text)",
                  lineHeight: 1.25,
                }}>{film.title}</p>
                {(details?.annee || film.release_date) && (
                  <p style={{ margin: "2px 0 0", fontSize: "var(--t-sm)", color: "var(--text-3)" }}>
                    {details?.annee || film.release_date.slice(0, 4)}
                  </p>
                )}
              </div>
              <button
                ref={closeRef}
                onClick={onClose}
                aria-label="Fermer"
                style={{
                  background: "var(--surface-3)", border: "none", color: "var(--text-2)",
                  borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", minWidth: "var(--touch)", minHeight: "var(--touch)", flexShrink: 0,
                }}
              >
                <IconeCroix taille={16} />
              </button>
            </div>

            {/* Corps défilant */}
            <div style={{
              overflowY: "auto",
              padding: "20px 20px calc(28px + env(safe-area-inset-bottom))",
              flex: 1,
              WebkitOverflowScrolling: "touch",
            }}>
              {pied && <div style={{ marginBottom: "20px" }}>{pied}</div>}

              {loading ? (
                <div role="status" style={{ display: "flex", justifyContent: "center", padding: "32px 0" }}>
                  <div style={{ width: "30px", height: "30px", border: "3px solid var(--border-2)", borderTopColor: "var(--accent)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                </div>
              ) : details && (
                <>
                  {/* Pastilles méta */}
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "20px" }}>
                    {[details.annee, details.duree, details.note && `★ ${details.note}`].filter(Boolean).map(tag => (
                      <span key={tag} style={{
                        background: "var(--surface-3)", border: "1px solid var(--border)",
                        borderRadius: "var(--r-lg)", padding: "5px 12px",
                        fontSize: "var(--t-sm)", color: "var(--text-2)", fontWeight: "500",
                      }}>{tag}</span>
                    ))}
                  </div>

                  {/* Plateformes de streaming en France */}
                  <div style={{ marginBottom: "20px" }}>
                    <Label>OÙ REGARDER EN FRANCE</Label>
                    {details.plateformes.length > 0 ? (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        {details.plateformes.map(pf => (
                          <span key={pf.id} style={{
                            display: "inline-flex", alignItems: "center", gap: "7px",
                            background: "var(--surface-2)", border: "1px solid var(--border)",
                            borderRadius: "var(--r-pill)", padding: "5px 12px 5px 6px",
                            fontSize: "var(--t-xs)", fontWeight: "600", color: "var(--text-2)",
                          }}>
                            {pf.logo && (
                              <img
                                src={`https://image.tmdb.org/t/p/w45${pf.logo}`}
                                alt=""
                                aria-hidden="true"
                                style={{ width: "22px", height: "22px", borderRadius: "6px", objectFit: "cover", display: "block" }}
                              />
                            )}
                            {pf.nom}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p style={{ margin: 0, fontSize: "var(--t-xs)", color: "var(--text-3)" }}>
                        {details.aLocationOuAchat
                          ? "Disponible uniquement en location ou à l'achat en France."
                          : "Non inclus dans un abonnement streaming en France."}
                      </p>
                    )}
                  </div>

                  {/* Bande-annonce cliquable vers YouTube */}
                  {details.trailerKey && (
                    <div style={{ marginBottom: "20px" }}>
                      <Label>BANDE-ANNONCE</Label>
                      <a
                        href={`https://www.youtube.com/watch?v=${details.trailerKey}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Voir la bande-annonce de ${film.title} sur YouTube`}
                        style={{
                          position: "relative", display: "block", paddingBottom: "56.25%",
                          borderRadius: "var(--r-md)", overflow: "hidden", background: "#0b0e14",
                          textDecoration: "none", boxShadow: "var(--shadow-md)",
                        }}
                      >
                        <img
                          src={`https://i.ytimg.com/vi/${details.trailerKey}/hqdefault.jpg`}
                          alt=""
                          style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                        />
                        <div style={{
                          position: "absolute", inset: 0,
                          background: "linear-gradient(to top, rgba(0,0,0,0.72), rgba(0,0,0,0.18) 55%, rgba(0,0,0,0.28))",
                          display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "10px",
                        }}>
                          <span style={{
                            width: "56px", height: "56px", borderRadius: "50%",
                            background: "linear-gradient(145deg, #ff3b30, #dc2626)",
                            color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
                            boxShadow: "0 8px 24px rgba(220,38,38,0.5)",
                          }}>
                            <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                              <path d="M8 5.14v14l11-7-11-7z" />
                            </svg>
                          </span>
                          <span style={{
                            background: "rgba(0,0,0,0.62)", color: "#fff",
                            border: "1px solid rgba(255,255,255,0.22)",
                            backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)",
                            borderRadius: "var(--r-pill)", padding: "5px 14px",
                            fontSize: "var(--t-xs)", fontWeight: "700",
                          }}>
                            Voir sur YouTube
                          </span>
                        </div>
                      </a>
                    </div>
                  )}

                  <Section label="GENRES" value={details.genres} />

                  <div style={{ marginBottom: "20px" }}>
                    <Label>SYNOPSIS</Label>
                    <p style={{ margin: 0, fontSize: "var(--t-sm)", lineHeight: "1.65", color: "var(--text-2)" }}>
                      {details.synopsis}
                    </p>
                  </div>

                  <Section label="RÉALISATEUR" value={details.realisateur} />
                  <Section label="ACTEURS" value={details.acteurs} />
                </>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );

  return createPortal(panneau, document.body);
}

export default FicheFilm;
