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

import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import ActionsTitre, { ActionsTitresContext } from "./ActionsTitre";
import { createPortal } from "react-dom";
import { IconeCroix, IconeFleche, IconePartage } from "./Icones";
import { cleMedia, typeDe } from "./filtres";
import { chargerDetailsMedia, chargerSaga, detailsDeRepli, lireDetailsCache } from "./detailsMedia";
import { useAbonnements } from "./abonnements";
import { adresseTitre } from "./adresses";
import { partagerLien, SITE } from "./partagerTexte";
import Personne from "./Personne";
import { RangeeTitres } from "./RangeeTitres";
import { RangerDansListes } from "./listesPerso";
import NotePerso from "./NotePerso";
import SuiviEpisodes from "./SuiviEpisodes";
import { plusAvance, useSuiviContexte } from "./suiviDonnees";

/* Courbe « feuille iOS » : départ vif, arrivée très douce. */
const EASE_OUVERTURE = "cubic-bezier(0.32, 0.72, 0, 1)";
const EASE_FERMETURE = "cubic-bezier(0.4, 0, 1, 1)";
const DUREE_OUVERTURE = 340;
const DUREE_FERMETURE = 200;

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
          minHeight: "var(--touch)", marginTop: "4px",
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

const LogoPlateforme = ({ pf }) => pf.logo && (
  <img src={`https://image.tmdb.org/t/p/w45${pf.logo}`} alt="" decoding="async" />
);

function OuRegarder({ details: { plateformes: toutes, location, lienRegarder } }) {
  const miens = useAbonnements();
  const aMoi = pf => miens.includes(pf.id);
  const plateformes = [...toutes].sort((a, b) => aMoi(b) - aMoi(a));
  return (
    <section style={{ marginBottom: "20px" }}>
      <Label>OÙ REGARDER EN FRANCE</Label>
      {plateformes.length > 0 ? (
        <div className="plateformes">
          {plateformes.map(pf => <span key={pf.id} className={aMoi(pf) ? "plateforme-mienne" : undefined}><LogoPlateforme pf={pf} />{pf.nom}{pf.mention && ` (${pf.mention})`}{aMoi(pf) && " ✓"}</span>)}
        </div>
      ) : (
        <p style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text)" }}>
          {location.length ? "Seulement en location ou à l'achat." : "Pas dans un abonnement en France."}
        </p>
      )}
      {location.length > 0 && (
        <details className="fiche-plus">
          <summary>Louer ou acheter ({location.length})</summary>
          <div className="plateformes">{location.map(pf => <span key={pf.id}><LogoPlateforme pf={pf} />{pf.nom}</span>)}</div>
        </details>
      )}
      {lienRegarder && (
        <a className="lien-action" href={lienRegarder} target="_blank" rel="noopener noreferrer">Voir les offres (source : JustWatch) ↗</a>
      )}
    </section>
  );
}

function Gens({ label, gens, onOuvrir, avecPhoto = false }) {
  if (!gens.length) return null;
  return (
    <section style={{ marginBottom: "20px" }}>
      <Label>{label}</Label>
      <div className={avecPhoto ? "gens gens--photos" : "gens"}>
        {gens.map(p => (
          <button key={p.id || p.nom} type="button" disabled={!p.id} onClick={() => onOuvrir(p)}>
            {avecPhoto && (p.photo
              ? <img src={`https://image.tmdb.org/t/p/w185${p.photo}`} alt="" loading="lazy" decoding="async" />
              : <span className="gens-initiale" aria-hidden="true">{p.nom[0]}</span>)}
            <strong>{p.nom}</strong>
            {avecPhoto && p.role && <small>{p.role}</small>}
          </button>
        ))}
      </div>
    </section>
  );
}

function Saga({ saga, sauf, onOuvrir }) {
  const [films, setFilms] = useState([]);
  useEffect(() => {
    let parti = false;
    chargerSaga(saga.id).then(f => { if (!parti) setFilms(f); }, () => {}); // en plus : la fiche se lit sans
    return () => { parti = true; };
  }, [saga.id]);
  if (films.length < 2) return null;
  return (
    <section style={{ marginBottom: "20px" }}>
      <Label>{saga.nom.toUpperCase()}</Label>
      <RangeeTitres titres={films.filter(f => cleMedia(f) !== sauf)} onOuvrir={onOuvrir} />
    </section>
  );
}

function BoutonPartager({ film }) {
  const [etat, setEtat] = useState(null);
  async function partager() {
    try {
      setEtat(await partagerLien({ titre: film.title, texte: `${film.title}, sur Swochi :`, url: SITE + adresseTitre({ id: film.id, mediaType: typeDe(film) }) }));
    } catch { setEtat("echec"); }
  }
  return (
    <>
      <button type="button" className="suivi-btn bouton-partager" onClick={partager}><IconePartage taille={17} /> Partager ce titre</button>
      <p role="status" style={{ margin: "8px 0 0", color: "var(--text)", fontSize: "var(--t-sm)", textAlign: "center" }}>
        {etat === "copie" ? "Lien copié." : etat === "echec" ? "Partage impossible ici." : ""}
      </p>
    </>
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
  const [racine, setRacine] = useState(film || null);
  // Titres et personnes ouverts depuis la fiche, par-dessus le titre de départ.
  const [pile, setPile] = useState([]);
  const haut = pile[pile.length - 1];
  const filmAffiche = haut?.film || racine;
  const personne = haut?.personne;
  const [recu, setRecu] = useState(null); // { cle, details }

  const actionsTitres = useContext(ActionsTitresContext);
  const suivi = useSuiviContexte();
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

  const monte = Boolean(racine);
  const cle = filmAffiche ? cleMedia(filmAffiche) : null;
  const cleVue = personne ? `personne:${personne.id}` : cle;
  const details = recu?.cle === cle ? recu.details : filmAffiche && lireDetailsCache(filmAffiche);
  const estTv = typeDe(filmAffiche) === "tv";

  const lancerFermeture = useCallback(apres => {
    if (fermetureRef.current) clearTimeout(fermetureRef.current);
    fermantRef.current = true;
    animerSortie(feuilleRef.current, fondRef.current);
    fermetureRef.current = setTimeout(() => {
      fermetureRef.current = null;
      setRacine(null);
      setPile([]);
      if (apres) apres();
    }, DUREE_FERMETURE);
  }, []);

  const fermer = useCallback(() => {
    if (fermantRef.current) return;
    lancerFermeture(() => onCloseRef.current?.());
  }, [lancerFermeture]);

  const cleDemandee = film ? cleMedia(film) : null;
  useEffect(() => { if (cleDemandee) setPile([]); }, [cleDemandee]);

  const defilementRef = useRef(0);
  const empiler = vue => setPile(p => [...p, { ...vue, retourA: corpsRef.current?.scrollTop || 0 }]);
  const ouvrirTitre = f => empiler({ film: f });
  const ouvrirPersonne = p => empiler({ personne: p });
  const depiler = useCallback(() => setPile(p => {
    defilementRef.current = p[p.length - 1]?.retourA || 0;
    return p.slice(0, -1);
  }), []);
  useLayoutEffect(() => {
    if (corpsRef.current) corpsRef.current.scrollTop = defilementRef.current;
    defilementRef.current = 0;
  }, [cleVue]);

  // Suit la prop `film` : ouverture, changement de titre, ou fermeture demandée par le parent.
  useEffect(() => {
    if (film) {
      if (fermetureRef.current) { clearTimeout(fermetureRef.current); fermetureRef.current = null; }
      const reouvrir = fermantRef.current && feuilleRef.current;
      fermantRef.current = false;
      setRacine(film);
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
    const reculer = pile.length ? depiler : fermer;
    const retour = () => { reculer(); return true; };
    if (retourEnfantRef) retourEnfantRef.current = retour;
    const onTouche = e => { if (e.key === "Escape") reculer(); };
    window.addEventListener("keydown", onTouche);
    return () => {
      window.removeEventListener("keydown", onTouche);
      if (retourEnfantRef?.current === retour) retourEnfantRef.current = null;
    };
  }, [film, fermer, depiler, pile.length, retourEnfantRef]);

  // Détails : cache instantané si la carte les a préchargés, sinon squelette.
  useEffect(() => {
    if (!filmAffiche) return undefined;
    if (personne) return undefined;
    let annule = false;
    const poser = d => { if (!annule) setRecu({ cle, details: d }); };
    chargerDetailsMedia(filmAffiche).then(poser, () => poser(detailsDeRepli(filmAffiche, "Impossible de charger les informations.")));
    return () => { annule = true; };
  }, [cleVue]); // eslint-disable-line react-hooks/exhaustive-deps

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

  const actionsAffiche = haut ? null : film ? actions : dernieresActions.current;
  // Sans gestes propres à l'écran, la fiche offre ceux de Mes listes.
  const piedAffiche = (!haut && (film ? pied : dernierPied.current))
    || (!actionsAffiche && actionsTitres && <ActionsTitre film={filmAffiche} />);
  const autoTrailer    = !haut && (film ? lancerTrailer : dernierTrailer.current);
  const titreVue = personne ? personne.nom : filmAffiche.title;
  const avecEpisodes = estTv && (suiviEpisodes || Boolean(haut));
  // Série pas commencée : de quoi décider d'abord, les épisodes ensuite.
  const classe = Object.values(actionsTitres?.listes || {}).some(l => l.some(f => cleMedia(f) === cle));
  const commencee = Boolean(plusAvance(suivi?.entrees[cle]?.vus));
  const episodes = avecEpisodes && details && (
    <SuiviEpisodes key={cle} serie={filmAffiche} details={details} listes={actionsTitres?.listes} />
  );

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
        id={`details-${cleVue}`}
        role="dialog"
        aria-modal="true"
        aria-label={personne ? personne.nom : `Détails de ${filmAffiche.title}`}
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
            padding: haut ? "0 16px 14px 8px" : "0 16px 14px 20px", borderBottom: "1px solid var(--divider)",
          }}>
            {haut && (
              <button type="button" className="fiche-retour" onClick={depiler} aria-label="Retour à la fiche précédente">
                <IconeFleche vers="gauche" taille={20} />
              </button>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                <p style={{
                  margin: 0, fontSize: "var(--t-lg)", fontWeight: "700", color: "var(--text)",
                  lineHeight: 1.25,
                }}>{titreVue}</p>
                {estTv && !personne && (
                  <span style={{
                    background: "var(--accent-doux)", color: "var(--accent-txt)",
                    borderRadius: "var(--r-pill)", padding: "2px 9px",
                    fontSize: "var(--t-2xs)", fontWeight: "800", letterSpacing: "0.04em",
                  }}>SÉRIE</span>
                )}
              </div>
              {!personne && (details?.annee || filmAffiche.release_date) && (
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
          {personne ? <Personne key={personne.id} id={personne.id} onOuvrir={ouvrirTitre} /> : <>
          {piedAffiche && <div style={{ marginBottom: "20px" }}>{piedAffiche}</div>}

          {!details ? (
            <Squelette />
          ) : (
            <>
              {commencee && episodes}
              <RangerDansListes key={`listes-${cle}`} film={filmAffiche} />
              {suivi && classe && <NotePerso key={`note-${cle}`} film={filmAffiche} suivi={suivi} />}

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

              <OuRegarder details={details} />

              <div style={{ marginBottom: "20px" }}>
                <Label>{details.synopsisAnglais ? "SYNOPSIS (EN ANGLAIS)" : "SYNOPSIS"}</Label>
                <p lang={details.synopsisAnglais ? "en" : undefined} style={{ margin: 0, fontSize: "var(--t-sm)", lineHeight: "1.65", color: "var(--text-2)" }}>
                  {details.synopsis}
                </p>
              </div>

              {!commencee && episodes}

              <Section label="GENRES" value={details.genres} />
              <Gens label={estTv ? "CRÉATION" : details.direction.length > 1 ? "RÉALISATION" : "RÉALISATEUR"} gens={details.direction} onOuvrir={ouvrirPersonne} />
              <Gens label="DISTRIBUTION" gens={details.distribution} onOuvrir={ouvrirPersonne} avecPhoto />
              <Section label="TITRE ORIGINAL" value={details.titreOriginal} />
              {details.saga && <Saga key={details.saga.id} saga={details.saga} sauf={cle} onOuvrir={ouvrirTitre} />}
              {details.proches.length > 0 && (
                <section style={{ marginBottom: "20px" }}>
                  <Label>DANS LE MÊME ESPRIT</Label>
                  <RangeeTitres titres={details.proches} onOuvrir={ouvrirTitre} />
                </section>
              )}
              <BoutonPartager key={`partage-${cle}`} film={filmAffiche} />
            </>
          )}
          </>}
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
