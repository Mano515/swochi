/* ══════════════════════════════════════════════════
   FicheFilm : fiche détail unifiée (Films & Séries,
   Swipe, Recherche, Mes listes, Amis). Un seul appel
   TMDB mis en cache (credits, videos, watch/providers)
   et préchargé dès qu'une carte arrive en haut de pile.

   Fluidité : l'ouverture et la fermeture sont des
   transitions CSS sur `transform` uniquement, jouées
   par le compositeur. Elles restent fluides même si
   React rend le contenu ou si le réseau répond pendant
   l'animation. Le glisser vers le bas pilote le style
   directement (aucun rendu React par frame).
══════════════════════════════════════════════════ */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IconeCroix } from "./Icones";
import { cleMedia, typeDe } from "./filtres";
import { RangerDansListes } from "./listesPerso";
import SuiviEpisodes from "./SuiviEpisodes";

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;
const cacheDetails = new Map();
const dateDetails = new Map();
const DUREE_CACHE_SERIE_MS = 6 * 60 * 60 * 1000; // une série en cours gagne des épisodes
const detailsEnCours = new Map();

const STATUTS_FR = {
  "Returning Series": "En cours",
  "Ended":            "Terminée",
  "Canceled":         "Annulée",
  "In Production":    "En production",
  "Planned":          "Annoncée",
};

/* Courbe « feuille iOS » : départ vif, arrivée très douce. */
const EASE_OUVERTURE = "cubic-bezier(0.32, 0.72, 0, 1)";
const EASE_FERMETURE = "cubic-bezier(0.4, 0, 1, 1)";
const DUREE_OUVERTURE = 340;
const DUREE_FERMETURE = 200;

function formatDuree(minutes) {
  if (!minutes) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m}min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}min`;
}

function detailsDeRepli(film, synopsis) {
  return {
    estTv: typeDe(film) === "tv",
    synopsis: film.overview || synopsis,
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
  };
}

const AVEC_PUB = /\s+(?:standard\s+|basic\s+)?with ads$/i;

/** « Netflix » et « Netflix Standard with Ads » : une seule plateforme, offre avec pub en mention. */
export function regrouperPlateformes(offres = []) {
  const parNom = new Map();
  for (const p of offres) {
    if (!p?.provider_id) continue;
    const pub = AVEC_PUB.test(p.provider_name), nom = p.provider_name.replace(AVEC_PUB, "");
    const x = parNom.get(nom);
    if (!x) parNom.set(nom, { id: p.provider_id, nom, logo: p.logo_path, pub, sansPub: !pub });
    else {
      if (!pub && !x.sansPub) Object.assign(x, { id: p.provider_id, logo: p.logo_path });
      x.pub = x.pub || pub;
      x.sansPub = x.sansPub || !pub;
    }
  }
  return [...parNom.values()].map(({ sansPub, pub, ...p }) => ({ ...p, mention: !pub ? "" : sansPub ? "aussi avec pub" : "avec pub" }));
}

async function telechargerDetails(film) {
  const mediaType = typeDe(film);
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

  const choisirVideo = liste =>
    liste?.find(v => v.type === "Trailer" && v.site === "YouTube")?.key ||
    liste?.find(v => v.type === "Teaser" && v.site === "YouTube")?.key ||
    liste?.find(v => v.site === "YouTube")?.key ||
    null;

  let trailerKey = choisirVideo(d.videos?.results);
  if (!trailerKey) {
    try {
      const enRes = await fetch(
        `https://api.themoviedb.org/3/${mediaType}/${film.id}/videos?api_key=${TMDB_KEY}&language=en-US`
      );
      if (enRes.ok) trailerKey = choisirVideo((await enRes.json()).results);
    } catch {
      // Pas bloquant si la bande-annonce EN échoue
    }
  }

  const fr = d["watch/providers"]?.results?.FR || {};
  const plateformes = regrouperPlateformes(fr.flatrate);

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

  return {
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
    saisonsListe: estTv
      ? (d.seasons || [])
          .map(s => ({
            numero: s.season_number,
            nom: s.season_number === 0 ? "Épisodes spéciaux" : s.name || `Saison ${s.season_number}`,
            nbEpisodes: s.episode_count || 0,
          }))
          .sort((a, b) => (a.numero || Infinity) - (b.numero || Infinity)) // spéciaux en dernier
      : [],
    dernierDiffuse: d.last_episode_to_air
      ? { saison: d.last_episode_to_air.season_number, episode: d.last_episode_to_air.episode_number }
      : null,
    finie: d.status === "Ended" || d.status === "Canceled",
  };
}

/** Détails TMDB d'un film ou d'une série, mis en cache et dédupliqués en vol. */
export async function chargerDetailsMedia(film) {
  const cle = cleMedia(film);
  const perime = typeDe(film) === "tv" && Date.now() - (dateDetails.get(cle) || 0) > DUREE_CACHE_SERIE_MS;
  if (cacheDetails.has(cle) && !perime) return cacheDetails.get(cle);
  if (!TMDB_KEY) return detailsDeRepli(film, "Aucun synopsis disponible.");
  if (detailsEnCours.has(cle)) return detailsEnCours.get(cle);
  const promesse = telechargerDetails(film)
    .then(d => { cacheDetails.set(cle, d); dateDetails.set(cle, Date.now()); return d; })
    .finally(() => detailsEnCours.delete(cle));
  detailsEnCours.set(cle, promesse);
  return promesse;
}

export function lireDetailsCache(film) {
  if (!film?.id) return null;
  return cacheDetails.get(cleMedia(film)) || null;
}

export function prechargerDetailsMedia(film) {
  if (!film?.id) return;
  chargerDetailsMedia(film).catch(() => {});
}

// ─── Animations pilotées directement sur le DOM ──────────────────────────────

const prochaineFrame = cb =>
  (typeof window !== "undefined" && window.requestAnimationFrame
    ? window.requestAnimationFrame(cb)
    : setTimeout(cb, 16));

function animerOuverture(feuille, fond) {
  if (!feuille) return;
  feuille.style.transition = "none";
  feuille.style.transform = "translate3d(0,100%,0)";
  if (fond) {
    fond.style.transition = "none";
    fond.style.opacity = "0";
    fond.style.pointerEvents = "auto";
  }
  void feuille.offsetHeight; // fige la position de départ avant la transition
  prochaineFrame(() => {
    feuille.style.transition = `transform ${DUREE_OUVERTURE}ms ${EASE_OUVERTURE}`;
    feuille.style.transform = "translate3d(0,0,0)";
    if (fond) {
      fond.style.transition = `opacity ${DUREE_OUVERTURE}ms ease`;
      fond.style.opacity = "1";
    }
  });
}

function animerSortie(feuille, fond) {
  if (feuille) {
    feuille.style.transition = `transform ${DUREE_FERMETURE}ms ${EASE_FERMETURE}`;
    feuille.style.transform = "translate3d(0,100%,0)";
  }
  if (fond) {
    fond.style.transition = `opacity ${DUREE_FERMETURE}ms ease`;
    fond.style.opacity = "0";
    fond.style.pointerEvents = "none";
  }
}

// ─── Briques ──────────────────────────────────────────────────────────────────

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

/* Lecteur intégré : la vignette devient le lecteur YouTube au premier appui,
   sans quitter l'app. Le lien externe reste disponible en secours (vidéos
   dont l'intégration est bloquée par l'ayant droit). */
function LecteurBandeAnnonce({ trailerKey, titre, autoPlay }) {
  const [lecture, setLecture] = useState(Boolean(autoPlay));

  useEffect(() => { setLecture(Boolean(autoPlay)); }, [trailerKey, autoPlay]);

  return (
    <div style={{ marginBottom: "20px" }}>
      <div style={{
        position: "relative", paddingBottom: "56.25%",
        borderRadius: "var(--r-md)", overflow: "hidden", background: "#0b0e14",
        boxShadow: "var(--shadow-md)",
      }}>
        {lecture ? (
          <iframe
            title={`Bande-annonce de ${titre}`}
            src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&playsinline=1&rel=0&modestbranding=1`}
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", border: 0 }}
          />
        ) : (
          <button
            type="button"
            onClick={() => setLecture(true)}
            aria-label={`Lire la bande-annonce de ${titre}`}
            style={{ position: "absolute", inset: 0, border: 0, padding: 0, margin: 0, background: "none", cursor: "pointer" }}
          >
            <img
              src={`https://i.ytimg.com/vi/${trailerKey}/hqdefault.jpg`}
              alt=""
              decoding="async"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", display: "block" }}
            />
            <span style={{
              position: "absolute", inset: 0,
              background: "linear-gradient(to top, rgba(0,0,0,0.7), rgba(0,0,0,0.15) 55%, rgba(0,0,0,0.25))",
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "10px",
            }}>
              <span style={{
                width: "64px", height: "64px", borderRadius: "50%",
                background: "linear-gradient(145deg, #ff3b30, #dc2626)",
                color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
                boxShadow: "0 8px 24px rgba(220,38,38,0.5)",
              }}>
                <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  <path d="M8 5.14v14l11-7-11-7z" />
                </svg>
              </span>
              <span style={{
                background: "rgba(0,0,0,0.72)", color: "#fff",
                border: "1px solid rgba(255,255,255,0.22)",
                borderRadius: "var(--r-pill)", padding: "6px 14px",
                fontSize: "var(--t-xs)", fontWeight: "700",
              }}>
                Lire la bande-annonce
              </span>
            </span>
          </button>
        )}
      </div>
      <a
        href={`https://www.youtube.com/watch?v=${trailerKey}`}
        target="_blank"
        rel="noopener noreferrer"
        style={{
          display: "inline-flex", alignItems: "center", gap: "6px",
          minHeight: "40px", marginTop: "4px",
          fontSize: "var(--t-xs)", fontWeight: "700",
          color: "var(--accent-txt)", textDecoration: "none",
        }}
      >
        Ouvrir dans YouTube ↗
      </a>
    </div>
  );
}

function Squelette() {
  const bloc = {
    background: "var(--surface-3)",
    borderRadius: "var(--r-md)",
    animation: "fonduIn 0.9s ease-in-out infinite alternate",
  };
  return (
    <div role="status" aria-label="Chargement des informations">
      <div style={{ ...bloc, paddingBottom: "56.25%", marginBottom: "20px" }} />
      <div style={{ display: "flex", gap: "8px", marginBottom: "20px" }}>
        {[70, 110, 80].map(l => <div key={l} style={{ ...bloc, width: `${l}px`, height: "30px", borderRadius: "var(--r-pill)" }} />)}
      </div>
      <div style={{ ...bloc, height: "14px", width: "92%", marginBottom: "10px" }} />
      <div style={{ ...bloc, height: "14px", width: "84%", marginBottom: "10px" }} />
      <div style={{ ...bloc, height: "14px", width: "60%" }} />
    </div>
  );
}

// ─── Fiche ────────────────────────────────────────────────────────────────────

function FicheFilm({
  film,
  onClose,
  retourEnfantRef,
  pied = null,
  actions = null,
  lancerTrailer = false,
  suiviEpisodes = false,
  zIndex = 1200,
}) {
  // Le titre affiché survit à `film = null` le temps de l'animation de sortie.
  const [filmAffiche, setFilmAffiche] = useState(film || null);
  const [details, setDetails] = useState(() => (film ? cacheDetails.get(cleMedia(film)) || null : null));
  const [loading, setLoading] = useState(false);

  const feuilleRef   = useRef(null);
  const fondRef      = useRef(null);
  const corpsRef     = useRef(null);
  const closeRef     = useRef(null);
  const fermetureRef = useRef(null);
  const fermantRef   = useRef(false);
  const onCloseRef   = useRef(onClose);
  const dernierPied    = useRef(pied);
  const dernieresActions = useRef(actions);
  const dernierTrailer = useRef(lancerTrailer);

  onCloseRef.current = onClose;
  if (film) {
    dernierPied.current = pied;
    dernieresActions.current = actions;
    dernierTrailer.current = lancerTrailer;
  }

  const monte = Boolean(filmAffiche);
  const cle = filmAffiche ? cleMedia(filmAffiche) : null;
  const estTv = typeDe(filmAffiche) === "tv";

  const lancerFermeture = useCallback(apres => {
    if (fermetureRef.current) clearTimeout(fermetureRef.current);
    fermantRef.current = true;
    animerSortie(feuilleRef.current, fondRef.current);
    fermetureRef.current = setTimeout(() => {
      fermetureRef.current = null;
      setFilmAffiche(null);
      if (apres) apres();
    }, DUREE_FERMETURE);
  }, []);

  const fermer = useCallback(() => {
    if (fermantRef.current) return;
    lancerFermeture(() => onCloseRef.current?.());
  }, [lancerFermeture]);

  // Suit la prop `film` : ouverture, changement de titre, ou fermeture demandée par le parent.
  useEffect(() => {
    if (film) {
      if (fermetureRef.current) { clearTimeout(fermetureRef.current); fermetureRef.current = null; }
      const reouvrir = fermantRef.current && feuilleRef.current;
      fermantRef.current = false;
      setFilmAffiche(film);
      if (reouvrir) animerOuverture(feuilleRef.current, fondRef.current);
    } else if (!fermantRef.current && feuilleRef.current) {
      lancerFermeture(null);
    }
  }, [film, lancerFermeture]);

  useEffect(() => () => { if (fermetureRef.current) clearTimeout(fermetureRef.current); }, []);

  // Ouverture : position de départ posée avant le premier affichage, puis transition.
  useLayoutEffect(() => {
    if (!monte) return;
    animerOuverture(feuilleRef.current, fondRef.current);
    const estClavierSouris = typeof window !== "undefined"
      && window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches;
    if (estClavierSouris) closeRef.current?.focus({ preventScroll: true });
  }, [monte]);

  // Bouton retour Android et touche Échap
  useEffect(() => {
    if (!film) return undefined;
    const retour = () => { fermer(); return true; };
    if (retourEnfantRef) retourEnfantRef.current = retour;
    const onTouche = e => { if (e.key === "Escape") fermer(); };
    window.addEventListener("keydown", onTouche);
    return () => {
      window.removeEventListener("keydown", onTouche);
      if (retourEnfantRef?.current === retour) retourEnfantRef.current = null;
    };
  }, [film, fermer, retourEnfantRef]);

  // Détails : cache instantané si la carte les a préchargés, sinon squelette.
  useEffect(() => {
    if (!filmAffiche) return undefined;
    if (corpsRef.current) corpsRef.current.scrollTop = 0;
    const enCache = cacheDetails.get(cleMedia(filmAffiche));
    if (enCache) { setDetails(enCache); setLoading(false); return undefined; }
    let annule = false;
    setDetails(null);
    setLoading(true);
    chargerDetailsMedia(filmAffiche)
      .then(d => { if (!annule) { setDetails(d); setLoading(false); } })
      .catch(() => {
        if (!annule) {
          setDetails(detailsDeRepli(filmAffiche, "Impossible de charger les informations."));
          setLoading(false);
        }
      });
    return () => { annule = true; };
  }, [cle]); // eslint-disable-line react-hooks/exhaustive-deps

  // Glisser vers le bas pour fermer : suit le doigt au pixel près, depuis
  // l'en-tête ou depuis le contenu quand il est défilé tout en haut.
  useEffect(() => {
    const feuille = feuilleRef.current;
    if (!monte || !feuille) return undefined;

    let etat = null;

    function poser(offset) {
      feuille.style.transition = "none";
      feuille.style.transform = `translate3d(0,${offset}px,0)`;
      if (fondRef.current) {
        fondRef.current.style.transition = "none";
        fondRef.current.style.opacity = String(Math.max(0, 1 - offset / 420));
      }
    }

    function onTouchStart(e) {
      if (e.touches.length !== 1 || fermantRef.current) return;
      const t = e.touches[0];
      etat = {
        startX: t.clientX,
        startY: t.clientY,
        originY: t.clientY,
        depuisTete: Boolean(e.target?.closest?.("[data-sheet-handle]")),
        actif: false,
        bloque: false,
        offset: 0,
        dernierY: t.clientY,
        dernierT: Date.now(),
        vitesse: 0,
      };
    }

    function onTouchMove(e) {
      if (!etat || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dy = t.clientY - etat.startY;
      const dx = Math.abs(t.clientX - etat.startX);

      if (!etat.actif) {
        if (etat.bloque) return;
        if (dx > 8 && dx > Math.abs(dy)) { etat.bloque = true; return; }
        const enHaut = !corpsRef.current || corpsRef.current.scrollTop <= 1;
        if (dy > 5 && (etat.depuisTete || enHaut)) {
          etat.actif = true;
          etat.originY = t.clientY;
        } else if (dy < -5 && !etat.depuisTete) {
          etat.bloque = true;
          return;
        } else {
          return;
        }
      }

      const maintenant = Date.now();
      const dt = Math.max(1, maintenant - etat.dernierT);
      etat.vitesse = (t.clientY - etat.dernierY) / dt;
      etat.dernierY = t.clientY;
      etat.dernierT = maintenant;
      etat.offset = Math.max(0, t.clientY - etat.originY);
      if (e.cancelable) e.preventDefault();
      poser(etat.offset);
    }

    function onTouchEnd() {
      if (!etat) return;
      const fin = etat;
      etat = null;
      if (!fin.actif) return;
      // Seuil court : 60 px, ou un simple petit coup de pouce vers le bas.
      if (fin.offset > 60 || (fin.offset > 14 && fin.vitesse > 0.4)) {
        fermer();
      } else {
        feuille.style.transition = `transform 260ms ${EASE_OUVERTURE}`;
        feuille.style.transform = "translate3d(0,0,0)";
        if (fondRef.current) {
          fondRef.current.style.transition = "opacity 260ms ease";
          fondRef.current.style.opacity = "1";
        }
      }
    }

    feuille.addEventListener("touchstart", onTouchStart, { passive: true });
    feuille.addEventListener("touchmove", onTouchMove, { passive: false });
    feuille.addEventListener("touchend", onTouchEnd, { passive: true });
    feuille.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      feuille.removeEventListener("touchstart", onTouchStart);
      feuille.removeEventListener("touchmove", onTouchMove);
      feuille.removeEventListener("touchend", onTouchEnd);
      feuille.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [monte, fermer]);

  if (!filmAffiche) return null;

  const piedAffiche    = film ? pied : dernierPied.current;
  const actionsAffiche = film ? actions : dernieresActions.current;
  const autoTrailer    = film ? lancerTrailer : dernierTrailer.current;

  const panneau = (
    <>
      <div
        ref={fondRef}
        onClick={fermer}
        aria-hidden="true"
        style={{
          position: "fixed", inset: 0,
          background: "rgba(0,0,0,0.6)",
          opacity: 0,
          willChange: "opacity",
          zIndex,
        }}
      />

      <div
        ref={feuilleRef}
        id={`details-${cle}`}
        role="dialog"
        aria-modal="true"
        aria-label={`Détails de ${filmAffiche.title}`}
        onClick={e => e.stopPropagation()}
        style={{
          position: "fixed",
          left: 0, right: 0, bottom: 0,
          zIndex: zIndex + 1,
          background: "var(--surface)",
          borderRadius: "22px 22px 0 0",
          boxShadow: "0 -6px 28px rgba(0,0,0,0.35)",
          height: "min(88vh, 900px)",
          maxWidth: "650px",
          margin: "0 auto",
          display: "flex",
          flexDirection: "column",
          transform: "translate3d(0,100%,0)",
          willChange: "transform",
          backfaceVisibility: "hidden",
          WebkitBackfaceVisibility: "hidden",
          contain: "layout paint",
        }}
      >
        {/* Poignée + en-tête : zone de glissement direct vers le bas */}
        <div data-sheet-handle="true" style={{ flexShrink: 0, touchAction: "none" }}>
          <div style={{ display: "flex", justifyContent: "center", padding: "10px 0 8px", cursor: "grab" }}>
            <div style={{ width: "44px", height: "5px", borderRadius: "99px", background: "var(--border-2)" }} />
          </div>

          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px",
            padding: "0 16px 14px 20px", borderBottom: "1px solid var(--divider)",
          }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <p style={{
                  margin: 0, fontSize: "var(--t-lg)", fontWeight: "700", color: "var(--text)",
                  lineHeight: 1.25,
                }}>{filmAffiche.title}</p>
                {estTv && (
                  <span style={{
                    background: "var(--accent-doux)", color: "var(--accent-txt)",
                    borderRadius: "var(--r-pill)", padding: "2px 9px",
                    fontSize: "11px", fontWeight: "800", letterSpacing: "0.04em",
                  }}>SÉRIE</span>
                )}
              </div>
              {(details?.annee || filmAffiche.release_date) && (
                <p style={{ margin: "2px 0 0", fontSize: "var(--t-sm)", color: "var(--text-3)" }}>
                  {details?.annee || filmAffiche.release_date.slice(0, 4)}
                </p>
              )}
            </div>
            <button
              ref={closeRef}
              onClick={fermer}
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
            padding: actionsAffiche
              ? "18px 20px 20px"
              : "18px 20px calc(28px + env(safe-area-inset-bottom))",
            flex: 1,
            minHeight: 0,
            WebkitOverflowScrolling: "touch",
          }}
        >
          {piedAffiche && <div style={{ marginBottom: "20px" }}>{piedAffiche}</div>}

          {loading || !details ? (
            <Squelette />
          ) : (
            <>
              {suiviEpisodes && estTv && <SuiviEpisodes key={cle} serie={filmAffiche} details={details} />}
              <RangerDansListes key={`listes-${cle}`} film={filmAffiche} />

              {/* Bande-annonce en tête : c'est ce qu'on veut voir en premier */}
              {details.trailerKey && (
                <LecteurBandeAnnonce
                  trailerKey={details.trailerKey}
                  titre={filmAffiche.title}
                  autoPlay={autoTrailer}
                />
              )}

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
                            decoding="async"
                            style={{ width: "22px", height: "22px", borderRadius: "6px", objectFit: "cover", display: "block" }}
                          />
                        )}
                        {pf.nom}{pf.mention && ` (${pf.mention})`}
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

        {/* Décision sans quitter la fiche (depuis Découvrir) */}
        {actionsAffiche && (
          <div style={{
            flexShrink: 0,
            padding: "12px 20px calc(12px + env(safe-area-inset-bottom))",
            borderTop: "1px solid var(--divider)",
            background: "var(--surface)",
          }}>
            {actionsAffiche}
          </div>
        )}
      </div>
    </>
  );

  return createPortal(panneau, document.body);
}

export default FicheFilm;
