import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IconeRecherche, IconeInfo, IconeCoche, IconeCorbeille, IconeCroix, IconeDe, IconeFleche } from "./Icones";
import { ANNEE_MAX, ANNEE_MIN, DUREE_MAX, PLATEFORMES, cleMedia, typeDe, simplifier } from "./filtres";
import { formaterDuree } from "./PanneauFiltres";
import PanneauFiltresListe, { EtatMeta } from "./PanneauFiltresListe";
import { FILTRES_LISTE_DEFAUT, correspondListe, filtreSurMeta, nbFiltresListe, useMetaListes } from "./metaListes";
import FicheFilm from "./FicheFilm";
import { AVIS_OPTIONS, EMOJI_AVIS } from "./avis";
import { FormulaireNom, useListesPersoContexte } from "./listesPerso";
import { vibrer } from "./native";
import ActionsTitre, { LISTES_TITRES } from "./ActionsTitre";
import { defileurDe, useMemoire } from "./memoire";
import { useSuiviContexte } from "./suiviDonnees";

const ONGLETS = LISTES_TITRES;

const FILTRES_MEDIA = [
  { key: "all",   label: "Tous"   },
  { key: "movie", label: "Films"  },
  { key: "tv",    label: "Séries" },
];

/* Sens naturel de chaque tri ; toucher le tri choisi l'inverse. `listes` : seulement là. */
const TRIS_LISTE = [
  { key: "recents", label: "Ajout" },
  { key: "titre",   label: "Titre" },
  { key: "note",    label: "Note" },
  { key: "annee",   label: "Année" },
  { key: "avis",    label: "Mon avis", listes: ["dejavu", "enCours"] },
  { key: "vu",      label: "Date vue", listes: ["dejavu"] },
];
const RANG_AVIS = { adore: 4, aime: 3, bof: 2, deteste: 1 };
const CLE_TRIS = "swochi_tris";
const lireTris = () => { try { return JSON.parse(localStorage.getItem(CLE_TRIS)) || {}; } catch { return {}; } };

/** `films` arrive du plus récent au plus ancien ajout ; à égalité, cet ordre reste. */
export function trierTitres(films, { par, inverse }, entrees = {}) {
  const annee = f => Number((f.release_date || "0").slice(0, 4));
  const comparer = {
    titre: (a, b) => a.title.localeCompare(b.title, "fr", { numeric: true }),
    note:  (a, b) => (b.vote_average || 0) - (a.vote_average || 0),
    annee: (a, b) => annee(b) - annee(a),
    avis:  (a, b) => (RANG_AVIS[b.avis] || 0) - (RANG_AVIS[a.avis] || 0),
    vu:    (a, b) => (entrees[cleMedia(b)]?.vuLe || "").localeCompare(entrees[cleMedia(a)]?.vuLe || ""),
  }[par];
  const res = comparer ? [...films].sort(comparer) : [...films];
  return inverse ? res.reverse() : res;
}

/* Pastilles des filtres actifs : [libellé, filtres sans ce critère] */
function pucesActives(f, genres) {
  const sans = (champ, v) => ({ ...f, [champ]: f[champ].filter(x => x !== v) });
  const d = FILTRES_LISTE_DEFAUT;
  return [
    ...f.plateformes.map(id => [PLATEFORMES.find(p => p.id === id)?.nom, sans("plateformes", id)]),
    ...f.realisateurs.map(n => [n, sans("realisateurs", n)]),
    ...f.genres.map(id => [genres.find(g => g.id === id)?.name || "Genre", sans("genres", id)]),
    ...f.avis.map(k => [AVIS_OPTIONS.find(a => a.key === k)?.label, sans("avis", k)]),
    ...(f.annees[0] !== ANNEE_MIN || f.annees[1] !== ANNEE_MAX ? [[`${f.annees[0]} - ${f.annees[1]}`, { ...f, annees: d.annees }]] : []),
    ...(f.noteMin > 0 ? [[`★ ${f.noteMin.toFixed(1)}+`, { ...f, noteMin: 0 }]] : []),
    ...(f.duree[0] !== 0 || f.duree[1] !== DUREE_MAX ? [[`${formaterDuree(f.duree[0])} - ${formaterDuree(f.duree[1])}`, { ...f, duree: d.duree }]] : []),
  ];
}

const LISTE_VIDE = [];
const METAS_VIDES = {};
const SANS_PERSO = { listes: LISTE_VIDE };

/* D'anciennes listes contiennent des doublons : deux affiches de même clé
   resteraient à l'écran en changeant de liste. On garde la plus récente. */
function sansDoublons(films) {
  const parCle = new Map();
  for (const f of films) { parCle.delete(cleMedia(f)); parCle.set(cleMedia(f), f); }
  return parCle.size === films.length ? films : [...parCle.values()];
}

function MesFilms({ listes: listesBrutes, genres = LISTE_VIDE, onDeplacer, onSupprimer, onNoter, onLot, isGuest, retourEnfantRef }) {
  const persoContexte = useListesPersoContexte();
  const perso = persoContexte || SANS_PERSO;
  const listes = useMemo(
    () => {
      const base = Object.fromEntries(ONGLETS.map(o => [o.key, sansDoublons(listesBrutes[o.key] || LISTE_VIDE)]));
      // Une liste perso montre la version à jour (avis) des titres déjà classés.
      const classes = new Map(Object.values(base).flat().map(f => [cleMedia(f), f]));
      for (const l of perso.listes) base[l.id] = l.titres.map(f => classes.get(cleMedia(f)) || f);
      return base;
    },
    [listesBrutes, perso.listes]);
  const [ongletChoisi, setOngletActif]    = useMemoire("listes onglet", "aVoir");
  const ongletActif = listes[ongletChoisi] ? ongletChoisi : "aVoir"; // liste perso supprimée ailleurs
  const listePerso = perso.listes.find(l => l.id === ongletActif) || null;
  const [edition, setEdition]             = useState(null); // creer | renommer | supprimer
  const [filtreMedia, setFiltreMedia]     = useMemoire("listes type", "all");
  const [recherche, setRecherche]         = useMemoire("listes recherche", "");
  const [tris, setTris]                   = useState(lireTris);
  const [filmDetailCle, setFilmDetailCle] = useState(null);
  const [filmTire, setFilmTire]           = useState(null);

  const [filtresBruts, setFiltresBruts]   = useMemoire("listes filtres", FILTRES_LISTE_DEFAUT);
  const [panneauOuvert, setPanneauOuvert] = useState(false);
  const [choisis, setChoisis]             = useState(null); // Set des titres sélectionnés, ou null
  const choisir = useCallback(cle => setChoisis(c => {
    const suite = new Set(c);
    if (!suite.delete(cle)) suite.add(cle);
    return suite;
  }), []);
  const enSelection = Boolean(choisis);
  useEffect(() => {
    if (!enSelection) return undefined;
    const finir = () => { setChoisis(null); return true; };
    const onTouche = e => { if (e.key === "Escape") finir(); };
    if (retourEnfantRef) retourEnfantRef.current = finir;
    window.addEventListener("keydown", onTouche);
    return () => {
      window.removeEventListener("keydown", onTouche);
      if (retourEnfantRef?.current === finir) retourEnfantRef.current = null;
    };
  }, [enSelection, retourEnfantRef]);
  const fermerPanneau = useCallback(() => setPanneauOuvert(false), []);

  const entrees = useSuiviContexte()?.entrees;
  const memo = tris[ongletActif];
  const tri = useMemo(() => {
    const t = TRIS_LISTE.find(x => x.key === memo?.par);
    return t && (!t.listes || t.listes.includes(ongletActif)) ? memo : { par: "recents", inverse: false };
  }, [memo, ongletActif]);

  function changerTri(par) {
    vibrer("leger");
    const suivants = { ...tris, [ongletActif]: { par, inverse: tri.par === par && !tri.inverse } };
    setTris(suivants);
    try { localStorage.setItem(CLE_TRIS, JSON.stringify(suivants)); } catch { /* plein : gardé jusqu'à la fermeture */ }
  }

  const listeOnglet = listes[ongletActif] || LISTE_VIDE;
  const avecAvis = ongletActif === "dejavu" || ongletActif === "enCours";
  // L'avis n'existe que sur les titres vus : ce critère ne suit pas dans les autres listes.
  const filtres = useMemo(() => (avecAvis ? filtresBruts : { ...filtresBruts, avis: LISTE_VIDE }), [avecAvis, filtresBruts]);
  const nbFiltres = nbFiltresListe(filtres);
  const titresDuType = useMemo(
    () => listeOnglet.filter(f => filtreMedia === "all" || typeDe(f) === filtreMedia),
    [listeOnglet, filtreMedia]);
  const { metas, etat, reessayer } = useMetaListes(titresDuType, panneauOuvert || filtreSurMeta(filtres));

  function changerFiltres(f) {
    setFiltresBruts(f);
    setFilmTire(null);
  }

  // Pendant la lecture des infos TMDB, la liste n'est recalculée que si un filtre en dépend
  // (genres : les titres ignorés n'ont pas les leurs en base).
  const metasUtiles = filtreSurMeta(filtres) || filtres.genres.length > 0 ? metas : METAS_VIDES;

  // Plus récents en premier par défaut (les derniers swipes sont ajoutés en fin de tableau).
  const films = useMemo(() => {
    const filmsFiltres = [...titresDuType]
      .reverse()
      .filter(f => nbFiltres === 0 || correspondListe(f, metasUtiles[cleMedia(f)], filtres))
      .filter(f => simplifier(f.title).includes(simplifier(recherche)));

    return trierTitres(filmsFiltres, tri, tri.par === "vu" ? entrees : undefined);
  }, [titresDuType, nbFiltres, metasUtiles, filtres, recherche, tri, entrees]);

  // Cocher un épisode peut déplacer la série dans « En cours » : la fiche reste ouverte.
  const ongletDetail = filmDetailCle
    ? [...(listePerso ? [] : [ongletActif]), ...ONGLETS.map(o => o.key)].find(k => (listes[k] || []).some(f => cleMedia(f) === filmDetailCle))
    : null;
  const filmDetail = ongletDetail
    ? listes[ongletDetail].find(f => cleMedia(f) === filmDetailCle)
    : (filmDetailCle && listePerso && listes[ongletActif].find(f => cleMedia(f) === filmDetailCle)) || null; // pas encore classé

  function agirSurLot(vers) {
    vibrer("leger");
    const lot = listeOnglet.filter(f => choisis.has(cleMedia(f)));
    if (!vers && listePerso) lot.forEach(f => perso.basculer(listePerso.id, f));
    else onLot(lot, vers);
    setChoisis(null);
  }

  function ouvrirListe(cle) {
    setChoisis(null);
    setOngletActif(cle); setEdition(null); setRecherche(""); setFilmTire(null);
  }

  function tirerAuSort() {
    if (films.length === 0) return;
    vibrer("leger");
    const pool = filmTire ? films.filter(f => cleMedia(f) !== cleMedia(filmTire)) : films;
    const source = pool.length > 0 ? pool : films;
    setFilmTire(source[Math.floor(Math.random() * source.length)]);
  }

  return (
    <div style={{ width: "100%" }}>

      <FicheFilm
        film={filmDetail}
        suiviEpisodes
        onClose={() => setFilmDetailCle(null)}
        retourEnfantRef={retourEnfantRef}
        pied={filmDetail && (
          <ActionsTitre
            film={filmDetail}
            listeActuelle={ongletDetail}
            onDeplacer={(f, de, vers) => {
              if (filmTire && cleMedia(filmTire) === cleMedia(f)) setFilmTire(null);
              onDeplacer(f, de, vers);
            }}
            onSupprimer={(f, de) => {
              if (filmTire && cleMedia(filmTire) === cleMedia(f)) setFilmTire(null);
              onSupprimer(f, de);
            }}
            onNoter={onNoter}
            onFermer={() => setFilmDetailCle(null)}
          />
        )}
      />

      {/* Bandeau invité */}
      {isGuest && (
        <div style={{
          background: "var(--surface-2)", border: "1px solid var(--border)",
          borderRadius: "var(--r-sm)", padding: "11px 14px",
          display: "flex", alignItems: "center", gap: "10px",
          marginBottom: "16px", fontSize: "var(--t-sm)", color: "var(--text-3)",
        }}>
          <IconeInfo taille={17} />
          <span>Tes listes restent sur cet appareil. Connecte-toi pour les retrouver partout.</span>
        </div>
      )}

      {/* Segment control */}
      <div
        role="tablist"
        aria-label="Mes listes"
        style={{
          display: "flex",
          background: "var(--surface-2)",
          borderRadius: "var(--r-md)",
          padding: "4px",
          marginBottom: "12px",
          gap: "2px",
        }}
      >
        {ONGLETS.map(o => {
          const actif = ongletActif === o.key;
          return (
            <button
              key={o.key}
              role="tab"
              aria-selected={actif}
              onClick={() => ouvrirListe(o.key)}
              style={{
                flex: 1,
                background: actif ? "var(--surface)" : "transparent",
                color: actif ? "var(--text)" : "var(--text-2)",
                border: "none",
                borderRadius: "var(--r-sm)",
                padding: "9px 2px",
                minHeight: "var(--touch)",
                fontSize: "var(--t-2xs)",
                fontWeight: actif ? "700" : "500",
                cursor: "pointer",
                transition: "all 0.18s ease",
                boxShadow: actif ? "var(--shadow-sm)" : "none",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "2px",
                lineHeight: 1.2,
              }}
            >
              <span style={{ color: actif ? o.couleur : "var(--text-3)", display: "inline-flex" }}>
                <o.Icone taille={16} />
              </span>
              <span>{o.label}</span>
              <span style={{ fontSize: "var(--t-2xs)", fontWeight: "500" }}>
                {(listes[o.key] || []).length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Listes perso */}
      {!persoContexte ? null : edition === "creer" ? (
        <FormulaireNom action="Créer" onAnnuler={() => setEdition(null)} onValider={nom => { ouvrirListe(perso.creer(nom)); }} />
      ) : (
        <div role="group" aria-label="Listes perso" className="periodes">
          {perso.listes.map(l => (
            <button key={l.id} type="button" className="suivi-btn" aria-pressed={ongletActif === l.id} onClick={() => ouvrirListe(l.id)}>{l.nom} · {l.titres.length}</button>
          ))}
          <button type="button" className="suivi-btn" onClick={() => setEdition("creer")}>+ Nouvelle liste</button>
        </div>
      )}
      {listePerso && edition === "renommer" && (
        <FormulaireNom key={listePerso.id} depart={listePerso.nom} action="Renommer" onAnnuler={() => setEdition(null)} onValider={nom => { perso.renommer(listePerso.id, nom); setEdition(null); }} />
      )}
      {listePerso && edition === "supprimer" && (
        <div role="group" aria-label="Supprimer la liste" className="suivi-propose">
          <p>Supprimer la liste « {listePerso.nom} » ? Ses titres restent dans tes autres listes.</p>
          <div>
            <button type="button" className="suivi-btn donnees-danger" onClick={() => { perso.supprimer(listePerso.id); ouvrirListe("aVoir"); }}>Supprimer</button>
            <button type="button" className="suivi-btn" onClick={() => setEdition(null)}>Annuler</button>
          </div>
        </div>
      )}
      {listePerso && !edition && (
        <div className="suivi-actions">
          <button type="button" className="suivi-btn" onClick={() => setEdition("renommer")}>Renommer</button>
          <button type="button" className="suivi-btn" onClick={() => setEdition("supprimer")}>Supprimer la liste</button>
        </div>
      )}

      {/* Filtre Tous / Films / Séries */}
      <div role="group" aria-label="Filtrer par type" className="puces">
        {FILTRES_MEDIA.map(m => (
          <button key={m.key} type="button" className="puce puce--pleine" aria-pressed={filtreMedia === m.key}
            onClick={() => { setFiltreMedia(m.key); setFilmTire(null); }}>{m.label}</button>
        ))}
      </div>

      {/* Tirage au sort solo sur « À voir » */}
      {(ongletActif === "aVoir" || listePerso) && films.length >= 2 && (
        <div style={{ marginBottom: "14px", display: "flex", flexDirection: "column", gap: "10px" }}>
          <button
            type="button"
            onClick={tirerAuSort}
            style={{
              background: "linear-gradient(145deg, #fbbf24, #d97706)",
              color: "#1a1200",
              border: "none",
              borderRadius: "var(--r-md)",
              padding: "12px 16px",
              minHeight: "var(--touch)",
              fontSize: "var(--t-sm)",
              fontWeight: "800",
              cursor: "pointer",
              width: "100%",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              boxShadow: "0 4px 16px rgba(245,158,11,0.3)",
            }}
          >
            <IconeDe taille={18} />
            {filmTire ? "Tirer un autre choix au sort" : "Ce soir je regarde quoi ?"}
          </button>

          {filmTire && (
            <div style={{
              display: "flex", gap: "12px", alignItems: "center",
              background: "rgba(245,158,11,0.10)",
              border: "1px solid rgba(245,158,11,0.30)",
              borderRadius: "var(--r-md)",
              padding: "12px",
              animation: "slideUp 0.22s ease-out",
            }}>
              <button
                type="button"
                onClick={() => setFilmDetailCle(cleMedia(filmTire))}
                style={{
                  flex: 1, minWidth: 0, display: "flex", gap: "12px", alignItems: "center",
                  background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left",
                }}
              >
                {filmTire.poster_path ? (
                  <img
                    src={`https://image.tmdb.org/t/p/w92${filmTire.poster_path}`}
                    alt={`Affiche de ${filmTire.title}`}
                    style={{ width: "48px", height: "72px", objectFit: "cover", borderRadius: "var(--r-xs)", flexShrink: 0 }}
                  />
                ) : (
                  <div style={{ width: "48px", height: "72px", borderRadius: "var(--r-xs)", background: "var(--surface-3)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    {typeDe(filmTire) === "tv" ? "📺" : "🎬"}
                  </div>
                )}
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: "0 0 2px", fontSize: "var(--t-2xs)", fontWeight: "800", color: "var(--amber-txt)", letterSpacing: "0.06em", textTransform: "uppercase" }}>
                    Tirage du soir {typeDe(filmTire) === "tv" ? "· Série" : ""}
                  </p>
                  <p style={{ margin: "0 0 3px", fontSize: "var(--t-md)", fontWeight: "700", color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {filmTire.title}
                  </p>
                  <p style={{ margin: 0, fontSize: "var(--t-xs)", color: "var(--text-3)" }}>
                    {[filmTire.release_date?.slice(0, 4), filmTire.vote_average > 0 && `★ ${filmTire.vote_average.toFixed(1)}`, "Où regarder ›"].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </button>
              <button
                type="button"
                aria-label="Fermer le tirage"
                onClick={() => setFilmTire(null)}
                style={{
                  background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text-3)",
                  borderRadius: "50%", width: "var(--touch)", height: "var(--touch)", flexShrink: 0,
                  display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
                }}
              >
                <IconeCroix taille={14} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Barre de recherche */}
      <div style={{ position: "relative", display: "flex", alignItems: "center", marginBottom: "10px" }}>
        <span style={{
          position: "absolute", left: "13px", display: "flex",
          color: "var(--text-3)", pointerEvents: "none",
        }}>
          <IconeRecherche taille={16} />
        </span>
        <input
          type="search"
          enterKeyHint="search"
          aria-label="Chercher dans cette liste"
          placeholder="Chercher dans cette liste"
          value={recherche}
          onChange={e => setRecherche(e.target.value)}
          style={{
            background: "var(--input-bg)", border: "1px solid var(--input-border)",
            borderRadius: "var(--r-sm)", padding: "11px 14px 11px 38px",
            color: "var(--text)", fontSize: "var(--t-md)", outline: "none",
            width: "100%", boxSizing: "border-box",
          }}
        />
      </div>

      {/* Filtres : plateforme, réalisateur, genre… */}
      {listeOnglet.length > 0 && (
        <div className="filtre-barre">
          <button type="button" className={`suivi-btn${nbFiltres > 0 ? " suivi-btn--plein" : ""}`}
            onClick={() => { vibrer("leger"); setPanneauOuvert(true); }}>
            {nbFiltres > 0 ? `Filtres (${nbFiltres})` : "Filtres"}
          </button>
          {onLot && films.length > 1 && (
            <button type="button" className="suivi-btn" aria-pressed={enSelection} onClick={() => { vibrer("leger"); setChoisis(enSelection ? null : new Set()); }}>{enSelection ? "Terminer" : "Sélectionner"}</button>
          )}
          {pucesActives(filtres, genres).map(([label, suite], i) => (
            <button key={`${label}-${i}`} type="button" className="filtre-puce" aria-label={`Retirer le filtre ${label}`}
              onClick={() => { vibrer("leger"); changerFiltres(suite); }}>
              {label} <IconeCroix taille={12} />
            </button>
          ))}
          {nbFiltres > 0 && (
            <span role="status" style={{ fontSize: "var(--t-sm)", color: "var(--text-2)" }}>{films.length} sur {titresDuType.length}</span>
          )}
        </div>
      )}
      {!panneauOuvert && filtreSurMeta(filtres) && <EtatMeta etat={etat} onReessayer={reessayer} />}
      {panneauOuvert && (
        <PanneauFiltresListe
          films={titresDuType}
          metas={metas}
          etat={etat}
          onReessayer={reessayer}
          filtres={filtres}
          onChange={changerFiltres}
          nbResultats={films.length}
          genres={genres}
          avisOptions={avecAvis ? AVIS_OPTIONS : null}
          avecSeries={filtreMedia !== "movie"}
          onFermer={fermerPanneau}
          retourEnfantRef={retourEnfantRef}
        />
      )}

      {listeOnglet.length > 1 && (
        <div role="group" aria-label="Trier la liste" className="puces puces--defilantes">
          {TRIS_LISTE.filter(t => !t.listes || t.listes.includes(ongletActif)).map(t => {
            const actif = tri.par === t.key;
            return (
              <button key={t.key} type="button" className="puce" aria-pressed={actif}
                aria-label={actif ? `Tri par ${t.label.toLowerCase()}, ${tri.inverse ? "ordre inversé" : "ordre habituel"}. Toucher pour inverser.` : `Trier par ${t.label.toLowerCase()}`}
                onClick={() => changerTri(t.key)}>
                {t.label}{actif && <IconeFleche vers={tri.inverse ? "haut" : "bas"} taille={13} />}
              </button>
            );
          })}
        </div>
      )}

      {/* Grille d'affiches */}
      {films.length === 0 ? (
        <p style={{ color: "var(--text-3)", textAlign: "center", fontSize: "var(--t-sm)", paddingTop: "24px" }}>
          {recherche
            ? "Aucun résultat"
            : nbFiltres > 0
              ? "Aucun titre ne correspond à ces filtres"
            : listePerso && listeOnglet.length === 0
              ? "Liste vide. Ouvre la fiche d'un film ou d'une série pour l'y ajouter."
            : filtreMedia === "tv"
              ? "Aucune série dans cette liste"
              : filtreMedia === "movie"
                ? "Aucun film dans cette liste"
                : "Aucun titre dans cette liste"}
        </p>
      ) : (
        <Grille key={`${ongletActif} ${filtreMedia} ${tri.par} ${tri.inverse}`} films={films} ongletActif={ongletActif} filtreMedia={filtreMedia} onOuvrir={enSelection ? choisir : setFilmDetailCle} choisis={choisis} />
      )}

      {enSelection && <div aria-hidden="true" className="lot-place" />}
      {enSelection && (
        <div role="toolbar" aria-label="Titres sélectionnés" className="lot">
          <p role="status">{choisis.size === 0 ? "Touche les titres à ranger" : `${choisis.size} titre${choisis.size > 1 ? "s" : ""} choisi${choisis.size > 1 ? "s" : ""}`}</p>
          <button type="button" className="lien-action" onClick={() => setChoisis(new Set(choisis.size === films.length ? [] : films.map(cleMedia)))}>{choisis.size === films.length ? "Aucun" : "Tout choisir"}</button>
          <div className="actions-listes" style={{ gridTemplateColumns: `repeat(${listePerso ? 5 : 4}, 1fr)` }}>
            {ONGLETS.filter(o => o.key !== ongletActif).map(o => (
              <button key={o.key} type="button" disabled={!choisis.size} onClick={() => agirSurLot(o.key)}>
                <span style={{ color: o.couleur, display: "inline-flex" }}><o.Icone taille={18} /></span>{o.label}
              </button>
            ))}
            <button type="button" disabled={!choisis.size} onClick={() => agirSurLot(null)}><IconeCorbeille taille={18} />Retirer</button>
          </div>
        </div>
      )}
    </div>
  );
}

const PAS_GRILLE = 60;

/* Mémorisée, et dessinée par paquets : des milliers d'affiches d'un coup figeraient l'écran. */
const Grille = memo(function Grille({ films, ongletActif, filtreMedia, onOuvrir, choisis }) {
  const [nb, setNb] = useMemoire(`grille ${ongletActif}`, PAS_GRILLE);
  const finRef = useRef(null);
  const reste = films.length > nb;
  const suite = useCallback(() => setNb(n => n + PAS_GRILLE), [setNb]);

  useEffect(() => {
    if (!reste) return undefined;
    if (!window.IntersectionObserver) { suite(); return undefined; }
    const obs = new IntersectionObserver(([e]) => { if (e.isIntersecting) suite(); }, { root: defileurDe(finRef.current), rootMargin: "1200px" });
    obs.observe(finRef.current);
    return () => obs.disconnect();
  }, [reste, nb, suite]);

  return (
    <>
    <div style={{
      display: "grid",
      gridTemplateColumns: "repeat(auto-fill, minmax(100px, 1fr))",
      gap: "12px",
    }}>
      {films.slice(0, nb).map(film => {
        const estSerie = typeDe(film) === "tv";
        return (
          <button
            key={cleMedia(film)}
            onClick={() => onOuvrir(cleMedia(film))}
            aria-label={choisis ? film.title : `Voir les détails de ${film.title}`}
            aria-pressed={choisis ? choisis.has(cleMedia(film)) : undefined}
            style={{
              background: "none", border: "none", padding: 0,
              cursor: "pointer", textAlign: "left",
              display: "flex", flexDirection: "column", gap: "6px",
            }}
          >
            <div style={{ position: "relative", width: "100%" }}>
              {choisis && <span aria-hidden="true" className={`lot-case${choisis.has(cleMedia(film)) ? " lot-case--choisie" : ""}`}>{choisis.has(cleMedia(film)) && <IconeCoche taille={16} />}</span>}
              {film.poster_path ? (
                <img
                  src={`https://image.tmdb.org/t/p/w185${film.poster_path}`}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  style={{
                    width: "100%", aspectRatio: "2/3", objectFit: "cover",
                    borderRadius: "var(--r-sm)", display: "block",
                    boxShadow: "var(--shadow-md)",
                    transition: "transform 0.15s ease, box-shadow 0.15s ease",
                  }}
                  onMouseEnter={e => { e.currentTarget.style.transform = "scale(1.03)"; e.currentTarget.style.boxShadow = "var(--shadow-lg)"; }}
                  onMouseLeave={e => { e.currentTarget.style.transform = "scale(1)"; e.currentTarget.style.boxShadow = "var(--shadow-md)"; }}
                />
              ) : (
                <div style={{
                  width: "100%", aspectRatio: "2/3", borderRadius: "var(--r-sm)",
                  background: "var(--surface-3)", display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "var(--t-2xl)", boxShadow: "var(--shadow-md)",
                }}>{estSerie ? "📺" : "🎬"}</div>
              )}
              {estSerie && filtreMedia === "all" && (
                <span aria-hidden="true" style={{
                  position: "absolute", bottom: "6px", left: "6px",
                  background: "rgba(15,23,42,0.80)",
                  backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
                  color: "#fff", fontSize: "var(--t-2xs)", fontWeight: "800",
                  borderRadius: "6px", padding: "2px 7px",
                }}>
                  Série
                </span>
              )}
              {ongletActif !== "aVoir" && ongletActif !== "pasInteresse" && film.avis && EMOJI_AVIS[film.avis] && (
                <span aria-hidden="true" style={{
                  position: "absolute", top: "6px", right: "6px",
                  background: "rgba(15,23,42,0.78)",
                  backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
                  borderRadius: "50%", width: "26px", height: "26px",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "14px", boxShadow: "0 2px 6px rgba(0,0,0,0.4)",
                }}>
                  {EMOJI_AVIS[film.avis]}
                </span>
              )}
            </div>
            <span style={{
              fontSize: "var(--t-xs)", fontWeight: "500", color: "var(--text-2)",
              lineHeight: 1.3, display: "-webkit-box",
              WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
            }}>
              {film.title}
            </span>
          </button>
        );
      })}
    </div>
    {reste && <div ref={finRef} style={{ height: "1px" }} />}
    </>
  );
});

export default MesFilms;
