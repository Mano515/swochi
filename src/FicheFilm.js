/* ══════════════════════════════════════════════════
   FicheFilm : fiche détail unifiée (Films & Séries,
   Swipe, Recherche, Mes listes, Amis). Un seul appel
   TMDB mis en cache (credits, videos, watch/providers)
   pour afficher durée/saisons, statut, plateformes FR,
   bande-annonce cliquable, synopsis et casting.
══════════════════════════════════════════════════ */

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, animate, motion, useMotionValue, useTransform } from "framer-motion";
import { IconeCroix } from "./Icones";
import { cleMedia, typeDe } from "./filtres";

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
const cacheDetails = new Map();

const STATUTS_FR = {
  "Returning Series": "En cours",
  "Ended":            "Terminée",
  "Canceled":         "Annulée",
  "In Production":    "En production",
  "Planned":          "Annoncée",
};

function formatDuree(minutes) {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}

async function chargerDetailsMedia(film) {
  const mediaType = typeDe(film);
  const cle = cleMedia(film);
  if (cacheDetails.has(cle)) return cacheDetails.get(cle);

  const res = await fetch(
    `https://api.themoviedb.org/3/${mediaType}/${film.id}?api_key=${TMDB_KEY}&language=fr-FR&append_to_response=credits,videos,watch/providers`
  );
  if (!res.ok) throw new Error(`TMDB ${res.status}`);
  const d = await res.json();

  const estTv = mediaType === "tv";
  const createurs = estTv
    ? (d.created_by || []).map(c => c.name).filter(Boolean).join(", ") || null
    : d.credits?.crew?.find(p => p.job === "Director")?.name || null;
  const actors = d.credits?.cast?.slice(0, 5).map(a => a.name).join(", ") || null;

  let trailerKey =
    d.videos?.results?.find(v => v.type === "Trailer" && v.site === "YouTube")?.key ||
    d.videos?.results?.find(v => v.site === "YouTube")?.key ||
    null;

  if (!trailerKey) {
    try {
      const enRes = await fetch(
        `https://api.themoviedb.org/3/${mediaType}/${film.id}/videos?api_key=${TMDB_KEY}&language=en-US`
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

  const debutAnnee = (estTv ? d.first_air_date : d.release_date)?.slice(0, 4) || null;
  const finAnnee = estTv && d.status === "Ended" ? d.last_air_date?.slice(0, 4) : null;
  const anneeLabel = debutAnnee && finAnnee && finAnnee !== debutAnnee
    ? `${debutAnnee}-${finAnnee}`
    : debutAnnee;

  const epDuree = estTv && Array.isArray(d.episode_run_time) && d.episode_run_time[0]
    ? `~${d.episode_run_time[0]}min/ép.`
    : null;
  const saisonsLabel = estTv && d.number_of_seasons
    ? `${d.number_of_seasons} saison${d.number_of_seasons > 1 ? "s" : ""}${d.number_of_episodes ? ` · ${d.number_of_episodes} ép.` : ""}`
    : null;

  const details = {
    estTv,
    synopsis: d.overview || "Aucun synopsis disponible.",
    genres: d.genres?.map(g => g.name).join(", ") || null,
    duree: estTv ? epDuree : formatDuree(d.runtime),
    saisons: saisonsLabel,
    statut: estTv ? (STATUTS_FR[d.status] || null) : null,
    note: d.vote_average > 0 ? d.vote_average.toFixed(1) : null,
    annee: anneeLabel,
    realisateur: createurs,
    acteurs: actors,
    trailerKey,
    plateformes,
    aLocationOuAchat,
  };
  cacheDetails.set(cle, details);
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
  const estTv = typeDe(film) === "tv";
  const cle = film ? cleMedia(film) : null;
  const [details, setDetails] = useState(() => (cle ? cacheDetails.get(cle) || null : null));
  const [loading, setLoading] = useState(false);
  const closeRef = useRef(null);
  const sheetRef = useRef(null);
  const corpsRef = useRef(null);
  const sheetY = useMotionValue(0);
  const fondOpacity = useTransform(sheetY, [0, 360], [1, 0]);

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

  // Animation d'ouverture GPU pure + focus clavier uniquement sur ordinateur
  useEffect(() => {
    if (!film) return;
    const depart = typeof window !== "undefined" ? Math.min(window.innerHeight * 0.85, 620) : 520;
    sheetY.set(depart);
    animate(sheetY, 0, { duration: 0.22, ease: [0.22, 1, 0.36, 1] });
    const estClavierSouris = typeof window !== "undefined"
      && window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches;
    if (estClavierSouris) closeRef.current?.focus();
  }, [film, sheetY]);

  // Pull-to-dismiss tactile 1:1 (sans frein élastique) depuis la poignée/en-tête
  // OU depuis n'importe où dans le corps quand le scroll est tout en haut.
  useEffect(() => {
    const el = sheetRef.current;
    if (!film || !el) return undefined;

    let etat = null;

    function onTouchStart(e) {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const depuisTete = Boolean(e.target?.closest?.("[data-sheet-handle]"));
      etat = {
        startX: t.clientX,
        startY: t.clientY,
        originY: t.clientY,
        startTime: Date.now(),
        depuisTete,
        actif: false,
        verrouilleScroll: false,
      };
    }

    function onTouchMove(e) {
      if (!etat || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dy = t.clientY - etat.startY;
      const dx = Math.abs(t.clientX - etat.startX);

      if (!etat.actif) {
        if (etat.verrouilleScroll) return;
        if (dx > Math.abs(dy) && dx > 6) { etat.verrouilleScroll = true; return; }
        const scrollTop = corpsRef.current ? corpsRef.current.scrollTop : 0;
        if (dy > 6 && (etat.depuisTete || scrollTop <= 1)) {
          etat.actif = true;
          etat.originY = t.clientY;
          etat.startTime = Date.now();
        } else if (dy < -6 && !etat.depuisTete) {
          etat.verrouilleScroll = true;
          return;
        }
      }

      if (etat.actif) {
        const offset = Math.max(0, t.clientY - etat.originY);
        if (offset > 0 && e.cancelable) e.preventDefault();
        sheetY.set(offset);
      }
    }

    function onTouchEnd() {
      if (!etat) return;
      const fin = etat;
      etat = null;
      if (!fin.actif) return;

      const offset = sheetY.get();
      const duree = Math.max(1, Date.now() - fin.startTime);
      const vitesse = offset / duree; // px/ms

      // Seuil court : 55 px ou un petit coup de pouce rapide vers le bas.
      if (offset > 55 || (offset > 22 && vitesse > 0.32)) {
        onClose();
      } else {
        animate(sheetY, 0, { type: "spring", stiffness: 520, damping: 38 });
      }
    }

    el.addEventListener("touchstart", onTouchStart, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    el.addEventListener("touchend", onTouchEnd, { passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      el.removeEventListener("touchstart", onTouchStart);
      el.removeEventListener("touchmove", onTouchMove);
      el.removeEventListener("touchend", onTouchEnd);
      el.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [film, sheetY, onClose]);

  // Chargement des détails (1 seul appel TMDB mis en cache)
  useEffect(() => {
    if (!film) return undefined;
    const k = cleMedia(film);
    if (cacheDetails.has(k)) {
      setDetails(cacheDetails.get(k));
      setLoading(false);
      return undefined;
    }
    if (!TMDB_KEY) {
      setDetails({
        estTv: typeDe(film) === "tv",
        synopsis: film.overview || "Aucun synopsis disponible.",
        genres: null,
        duree: null,
        saisons: null,
        statut: null,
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
    chargerDetailsMedia(film)
      .then(d => { if (!annule) { setDetails(d); setLoading(false); } })
      .catch(() => {
        if (!annule) {
          setDetails({
            estTv: typeDe(film) === "tv",
            synopsis: film.overview || "Impossible de charger les informations.",
            genres: null,
            duree: null,
            saisons: null,
            statut: null,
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

  const panneau = (
    <AnimatePresence>
      {film && (
        <>
          <motion.div
            key="fiche-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={onClose}
            style={{
              opacity: fondOpacity,
              position: "fixed", inset: 0,
              background: "rgba(0,0,0,0.58)",
              willChange: "opacity",
              zIndex,
            }}
          />

          <motion.div
            ref={sheetRef}
            key="fiche-sheet"
            id={`details-${cle}`}
            role="dialog"
            aria-modal="true"
            aria-label={`Détails de ${film.title}`}
            exit={{ y: "100%" }}
            transition={{ duration: 0.18, ease: [0.32, 0, 0.67, 0] }}
            onClick={e => e.stopPropagation()}
            style={{
              y: sheetY,
              willChange: "transform",
              position: "fixed",
              left: 0, right: 0, bottom: 0,
              zIndex: zIndex + 1,
              background: "var(--surface)",
              borderRadius: "22px 22px 0 0",
              boxShadow: "0 -6px 32px rgba(0,0,0,0.4)",
              maxHeight: "88vh",
              maxWidth: "650px",
              margin: "0 auto",
              display: "flex",
              flexDirection: "column",
            }}
          >
            {/* Poignée + en-tête fixe : zone de glissement direct vers le bas */}
            <div data-sheet-handle="true" style={{ flexShrink: 0, touchAction: "none" }}>
              <div style={{ display: "flex", justifyContent: "center", padding: "12px 0 8px", cursor: "grab" }}>
                <div style={{ width: "44px", height: "4.5px", borderRadius: "99px", background: "var(--border-2)" }} />
              </div>

              <div style={{
                display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px",
                padding: "0 20px 16px", borderBottom: "1px solid var(--divider)",
              }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    <p style={{
                      margin: 0, fontSize: "var(--t-lg)", fontWeight: "700", color: "var(--text)",
                      lineHeight: 1.25,
                    }}>{film.title}</p>
                    {estTv && (
                      <span style={{
                        background: "var(--accent-doux)", color: "var(--accent-txt)",
                        borderRadius: "var(--r-pill)", padding: "2px 9px",
                        fontSize: "11px", fontWeight: "800", letterSpacing: "0.04em",
                      }}>SÉRIE</span>
                    )}
                  </div>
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
            </div>

            {/* Corps défilant */}
            <div
              ref={corpsRef}
              style={{
                overflowY: "auto",
                overscrollBehaviorY: "contain",
                padding: "20px 20px calc(28px + env(safe-area-inset-bottom))",
                flex: 1,
                WebkitOverflowScrolling: "touch",
              }}
            >
              {pied && <div style={{ marginBottom: "20px" }}>{pied}</div>}

              {loading ? (
                <div role="status" style={{ display: "flex", justifyContent: "center", padding: "32px 0" }}>
                  <div style={{ width: "30px", height: "30px", border: "3px solid var(--border-2)", borderTopColor: "var(--accent)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
                </div>
              ) : details && (
                <>
                  {/* Pastilles méta */}
                  <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "20px" }}>
                    {[
                      details.annee,
                      details.saisons,
                      details.statut,
                      details.duree,
                      details.note && `★ ${details.note}`,
                    ].filter(Boolean).map(tag => (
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
                            background: "rgba(0,0,0,0.72)", color: "#fff",
                            border: "1px solid rgba(255,255,255,0.22)",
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

                  <Section label={estTv ? "CRÉATION" : "RÉALISATEUR"} value={details.realisateur} />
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
