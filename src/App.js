import { createPortal } from "react-dom";
import { useCallback, useEffect, useMemo, useState, useRef } from "react";
import Logo from "./Logo";
import { useTheme } from "./ThemeContext";
import { auth, db } from "./firebase";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { collection, doc, getDoc, getDocsFromServer, query, runTransaction, where } from "firebase/firestore";
import MovieCard    from "./MovieCard";
import Login        from "./Login";
import Match        from "./Match";
import MesFilms from "./MesFilms";
import { AVIS_OPTIONS } from "./avis";
import { ListesPersoContext, useListesPerso } from "./listesPerso";
import BarreOnglets from "./BarreOnglets";
import { ActionsTitresContext, LISTES_TITRES } from "./ActionsTitre";
import { lireAdresse, useAdresses } from "./adresses";
import { chargerTitre } from "./detailsMedia";
import FicheFilm from "./FicheFilm";
import { oublierMemoire, remonter, useDefilement } from "./memoire";
import Profil       from "./Profil";
import Onboarding   from "./Onboarding";
import ErrorBoundary from "./ErrorBoundary";
import SplashScreen from "./SplashScreen";
import Recherche    from "./Recherche";
import { AvertissementSortie } from "./EtatSynchro";
import { LISTES_VIDES, LISTE_DU_SWIPE, clesSwipesDe, compacterListes, fusionnerListes, normaliserListes, placer } from "./listes";
import { lireListes } from "./blocsListes";
import { creerSynchroListes } from "./listesSynchro";
import { effacerCopies, lireAttente, lireCopie, majAmis, preparerPartage } from "./partage";
import Suivi        from "./EcranSuivi";
import { SuiviContext, estVu, jourLocal, useSuivi } from "./suiviDonnees";
import { fusionnerImport } from "./importDonnees";
import { evenementsPourNotifications } from "./calendrierDonnees";
import { majWidget, releverCoches, viderWidget } from "./widget";
import { ecouterRappels, programmerRappels, rappelsActifs, rappelsDisponibles } from "./notifications";
import { ecouterAdresses, estNatif, useBoutonRetour, vibrer } from "./native";
import { ICONES_NAV, IconeSoleil, IconeLune, IconeCroix, IconeOeil, IconeCoeur, IconeRetour, IconeRecherche, IconeFleche } from "./Icones";
import PanneauFiltres, { BoutonFiltres } from "./PanneauFiltres";
import {
  FILTRES_DEFAUT, aDesPrix, aucunFiltre, chargerPrimes, cleMedia, compacterFilm, ecrireFiltres,
  lireFiltres, memesFiltres, nbFiltresActifs, normaliserMedia, typeDe, urlDiscover,
} from "./filtres";
import { prechargerImagesMedia } from "./mediaImages";

// ─── Constantes ──────────────────────────────────────────────────────────────

const TMDB_KEY = process.env.REACT_APP_TMDB_KEY;

const NAV_ITEMS = [
  { key: "suivi", label: "Suivi" },
  { key: "swipe", label: "Découvrir" },
  { key: "match", label: "Amis"      },
  { key: "mesfilms", label: "Mes listes" },
  { key: "profil", label: "Profil"    },
];

const DELAI_COPIE_MS = 4000;    // réseau trop lent : on ouvre sur la copie locale
const DELAI_REESSAI_MS = 30000;

function migrerSwipes(arr) {
  return (arr || []).map(x => {
    if (typeof x === "string" && x.includes(":")) return x;
    return `movie:${x}`;
  });
}

const clePage = mediaType => (mediaType === "tv" ? "swochi_page_tv" : "swochi_page");

// Où en est Découvrir, pour ce compte et ces filtres : ailleurs, on repart de la
// première page. Les versions d'avant notaient un simple nombre, encore accepté.
const contextePage = (compte, filtres) => `${compte ? compte.slice(0, 6) : "invite"} ${JSON.stringify(filtres)}`;

function lirePage(mediaType, compte, filtres) {
  const v = lireStockageJson(clePage(mediaType), 1);
  if (typeof v === "number") return v;
  return v.pour === contextePage(compte, filtres) && v.page > 0 ? v.page : 1;
}

// Lecture sûre du localStorage : un JSON corrompu ne doit pas casser le démarrage.
function lireStockageJson(cle, defaut) {
  try {
    const brut = localStorage.getItem(cle);
    if (!brut) return defaut;
    const val = JSON.parse(brut);
    return val ?? defaut;
  } catch {
    return defaut;
  }
}


// Graines de recommandations : coups de cœur et titres aimés en priorité, filtrés sur le type de média actif.
/** Quelques titres aimés, tirés au hasard, d'où partent les recommandations. `raison` s'affiche sur la carte. */
function grainesReco(l, mediaType = "movie") {
  const n = normaliserListes(l);
  const filtrer = arr => arr.filter(f => typeDe(f) === mediaType);
  const vus = filtrer([...n.dejavu, ...n.enCours]), enCours = filtrer(n.enCours);
  const piocher = (titres, nb, raison) => {
    const reste = [...titres], pris = [];
    while (reste.length && pris.length < nb) pris.push(...reste.splice(Math.floor(Math.random() * reste.length), 1));
    return pris.map(f => ({ ...f, raison: `${raison} ${f.title}` }));
  };
  const deja = new Set();
  return [
    ...piocher(vus.filter(f => f.avis === "adore"), 3, "Parce que tu as adoré"),
    ...piocher(vus.filter(f => f.avis === "aime"), 2, "Parce que tu as aimé"),
    ...piocher(enCours.filter(f => !f.avis), 1, "Parce que tu suis"),
    ...piocher(filtrer(n.aVoir).slice(-30), 2, "Proche de"),
  ].filter(f => !deja.has(cleMedia(f)) && deja.add(cleMedia(f))).slice(0, 5);
}

// ─── App ─────────────────────────────────────────────────────────────────────

function App() {
  const { theme, toggleTheme } = useTheme();

  // Auth
  const [user, setUser]                   = useState(null);
  const [loading, setLoading]             = useState(true);       // true jusqu'à la 1ère réponse Firebase
  const [loadingUserData, setLoadingUserData] = useState(false);  // true pendant le fetch Firestore
  const [erreurUserData, setErreurUserData]   = useState(false);  // true si getDoc a échoué (réseau)
  const [tentativeUser, setTentativeUser]     = useState(0);
  const [surCopie, setSurCopie]               = useState(false);  // ouvert sur la copie locale, compte pas encore joint
  const [retourReseau, setRetourReseau]       = useState(0);
  const [isGuest, setIsGuest]             = useState(true);

  // Catalogue Films & Séries
  const [mediaActif, setMediaActif]       = useState("movie");
  const [films, setFilms]                 = useState([]);
  const [index, setIndex]                 = useState(0);
  const [page, setPage]                   = useState(1);
  const [loadingFilms, setLoadingFilms]   = useState(true);
  const [filmsCherches, setFilmsCherches] = useState(false);      // true dès le 1er chargement réussi
  const [genresMovie, setGenresMovie]     = useState([]);
  const [genresTv, setGenresTv]           = useState([]);
  const [filtresMovie, setFiltresMovie]   = useState(() => lireFiltres("movie"));
  const [filtresTv, setFiltresTv]         = useState(() => lireFiltres("tv"));
  const [historique, setHistorique]       = useState([]);
  const [dejaSwiped, setDejaSwiped]       = useState([]);

  const genres  = mediaActif === "tv" ? genresTv : genresMovie;
  const filtres = mediaActif === "tv" ? filtresTv : filtresMovie;
  const tousGenres = [...genresMovie, ...genresTv.filter(g => !genresMovie.some(m => m.id === g.id))];

  // Listes utilisateur
  const [listes, setListes]               = useState(LISTES_VIDES);
  const [username, setUsername]           = useState(null);
  const [usernameInput, setUsernameInput] = useState("");
  const [usernameError, setUsernameError] = useState("");

  // UI
  // Adresse ouverte : un écran, un titre partagé ou une invitation.
  const [depart]                          = useState(() => (estNatif ? {} : lireAdresse(window.location.pathname)));
  const [onglet, poserOnglet]             = useState(depart.onglet || "swipe");
  const [titreLien, setTitreLien]         = useState(null);
  const [nbDemandes, setNbDemandes]       = useState(0);
  const [pseudoLien, setPseudoLien]       = useState(depart.pseudo || null);
  const retenirDefilement = useDefilement(onglet);
  const [vueSuivi, setVueSuivi]           = useState("reprendre"); // "reprendre" | "calendrier" | "journal"
  const [rechercheOuverte, setRechercheOuverte] = useState(false);
  const [filtresOuverts, setFiltresOuverts]     = useState(false);
  const [loginModalOuvert, setLoginModalOuvert] = useState(null);
  const [showOnboarding, setShowOnboarding]     = useState(false);
  const [showGuestPrompt, setShowGuestPrompt]   = useState(false);
  const [toast, setToast]                 = useState(null);
  const [listesEnAttente, setListesEnAttente] = useState(0);
  const [sortie, setSortie]               = useState(null);   // déconnexion : null | "envoi" | "bloquee"
  const [avisRapide, setAvisRapide]       = useState(null);   // { id, title } affiché 5 s après un swipe « Déjà vu »

  // Refs (pas de re-render nécessaire)
  const fetchIdRef       = useRef(0);        // annule les fetchs obsolètes
  const swipesInvite     = useRef(0);        // compte les swipes en mode invité
  const toastTimer       = useRef(null);
  const avisTimer        = useRef(null);
  const carteRef         = useRef(null);     // pilote l'animation de la carte du dessus
  const retourEnfantRef  = useRef(null);     // ferme un sous-panneau ouvert (fiche film, sous-vue amis)
  const listesInviteRef  = useRef(null);     // conserve les swipes invité le temps de choisir un pseudo
  const dejaSwipedRef    = useRef(new Set()); // source de vérité synchrone anti-doublons
  const loadingFilmsRef  = useRef(false);     // évite les préchargements concurrents
  const indexRef         = useRef(0);
  const toutEffacerRef   = useRef(false);     // déconnexion voulue : rien ne reste sur l'appareil
  const synchroRef       = useRef(null);      // envoi et écoute des listes du compte ouvert
  const surCopieRef = useRef(false);          // même information, lisible tout de suite
  // Listes à jour tout de suite : une action part toujours de l'état réel, même
  // si un autre appareil vient d'en changer et que l'écran n'est pas redessiné.
  const listesRef = useRef(LISTES_VIDES);

  function poserListes(l) {
    listesRef.current = l;
    setListes(l);
  }

  indexRef.current = index;

  function majDejaSwiped(listeCles) {
    dejaSwipedRef.current = new Set(listeCles);
    setDejaSwiped(listeCles);
  }

  function majSurCopie(v) {
    surCopieRef.current = v;
    setSurCopie(v);
  }

  function setOnglet(suivant) {
    retenirDefilement();
    poserOnglet(suivant);
  }

  // Retoucher l'onglet ouvert remonte en haut de l'écran.
  function choisirOnglet(suivant) {
    if (suivant === onglet) remonter();
    else setOnglet(suivant);
  }

  // ── Utilitaires ─────────────────────────────────────────────────────────────

  function afficherToast(message, type = "error", annuler = null) {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, type, annuler });
    toastTimer.current = setTimeout(() => setToast(null), annuler ? 7000 : 5000);
  }
  const proposerAnnulation = (message, annuler) => afficherToast(message, "info", annuler);

  // ── Suivi des épisodes et dates de visionnage ───────────────────────────────

  const suiviBase = useSuivi(user?.uid || null, () =>
    afficherToast("Suivi gardé sur cet appareil : synchronisation impossible pour l'instant."));

  const listesPerso = useListesPerso(user?.uid || null, () =>
    afficherToast("Listes gardées sur cet appareil : synchronisation impossible pour l'instant."));

  // Cocher un épisode met la série « En cours », sauf si elle est déjà rangée dans Déjà vu.
  function suivreSerie(serie) {
    const cm = cleMedia(serie);
    const dans = cle => listesRef.current[cle].some(f => cleMedia(f) === cm);
    if (dans("enCours") || dans("dejavu")) return null;
    const de = ["aVoir", "pasInteresse"].find(dans);
    if (de) return handleDeplacer(serie, de, "enCours", false);
    ajouterFilmDansListe(serie, "enCours");
    return () => handleSupprimer(serie, "enCours", false);
  }

  // Ce qui dépasse un seul épisode coché est annoncé et s'annule d'un bloc.
  const marquerRef = useRef(null);
  marquerRef.current = (serie, episodes, date) => {
    const vus = suiviBase.entrees[cleMedia(serie)]?.vus;
    const neufs = episodes.filter(e => !estVu(vus, e.saison, e.episode));
    suiviBase.marquer(serie, episodes, date);
    const remettre = suivreSerie(serie);
    if (neufs.length < 2 && !remettre) return;
    const fait = neufs.length > 1 ? `${neufs.length} épisodes marqués vus` : "Épisode marqué vu";
    proposerAnnulation(remettre ? `${fait}, série rangée dans En cours` : fait, () => {
      suiviBase.demarquer(serie, neufs);
      remettre?.();
    });
  };
  const suivi = useMemo(() => ({ ...suiviBase, marquer: (...a) => marquerRef.current(...a) }), [suiviBase]);

  // À l'ouverture, on arrive sur Suivi dès qu'une série est en cours.
  function choisirOngletDepart(l) {
    if (!depart.onglet && l.enCours.some(f => typeDe(f) === "tv")) setOnglet("suivi");
  }

  // Précharge les affiches suivantes + les photos de scènes des 2 prochaines cartes
  // pour un changement d'image instantané au tap gauche/droite.
  useEffect(() => {
    for (let i = index; i < Math.min(index + 4, films.length); i++) {
      const item = films[i];
      if (!item?.poster_path) continue;
      const img = new Image();
      img.src = `https://image.tmdb.org/t/p/w780${item.poster_path}`;
      if (i < index + 2) prechargerImagesMedia(item);
    }
  }, [films, index]);

  // Bouton d'action : on rejoue l'animation de la carte plutôt que de la
  // faire disparaître d'un coup. Repli si la carte n'est pas encore montée.
  function declencher(direction) {
    if (carteRef.current) carteRef.current.flyOut(direction);
    else handleSwipe(direction);
  }

  function ouvrirConnexion(inscription) {
    setLoginModalOuvert(inscription === true ? "inscription" : "connexion");
  }

  // ── Rappels du calendrier (Android) ─────────────────────────────────────────
  // Reprogrammés une fois par ouverture, une fois les listes chargées.
  useEffect(() => ecouterRappels(() => { setOnglet("suivi"); setVueSuivi("calendrier"); }), []); // eslint-disable-line react-hooks/exhaustive-deps
  const suiviEntreesRef = useRef(suiviBase.entrees);
  suiviEntreesRef.current = suiviBase.entrees;
  const listesPretes = username !== null || isGuest;
  useEffect(() => {
    if (!rappelsDisponibles || !rappelsActifs() || !listesPretes || loading) return undefined;
    const ctrl = new AbortController();
    const minuteur = setTimeout(() => { // après le démarrage, pour ne pas ralentir l'ouverture
      evenementsPourNotifications(listesRef.current, suiviEntreesRef.current, ctrl.signal)
        .then(evts => ctrl.signal.aborted ? 0 : programmerRappels(evts, e => e.genre === "episode" && estVu(suiviEntreesRef.current[e.cle]?.vus, e.saison, e.episode)))
        .catch(e => console.error("Rappels :", e));
    }, 8000);
    return () => { clearTimeout(minuteur); ctrl.abort(); };
  }, [listesPretes, loading, user]);

  // ── Widget Android ──────────────────────────────────────────────────────────
  // D'abord reprendre ce qui a été coché dans le widget, ensuite seulement le mettre à jour.
  const compteWidget = user ? user.uid : "invite";
  const widgetPret = estNatif && listesPretes && !loading && !loadingUserData;
  const marquerDepuisWidget = useRef(null);
  marquerDepuisWidget.current = (cle, episode, date) => {
    const serie = Object.values(listes).flat().find(f => cleMedia(f) === cle);
    if (serie) suivi.marquer(serie, [episode], date);
  };
  const releverWidget = useCallback(() =>
    releverCoches(compteWidget, (...a) => marquerDepuisWidget.current(...a)), [compteWidget]);
  useEffect(() => {
    if (!widgetPret) return undefined;
    releverWidget();
    const surRetour = () => { if (document.visibilityState === "visible") releverWidget(); };
    document.addEventListener("visibilitychange", surRetour);
    return () => document.removeEventListener("visibilitychange", surRetour);
  }, [widgetPret, releverWidget]);
  useEffect(() => {
    if (!widgetPret) return undefined;
    const minuteur = setTimeout(() => majWidget(listes.enCours, suiviBase.entrees, compteWidget), 2500);
    return () => clearTimeout(minuteur);
  }, [widgetPret, listes.enCours, suiviBase.entrees, compteWidget]);

  // Bouton retour Android : on ferme d'abord le sous-panneau éventuel, puis
  // les modales, puis on revient sur Découvrir. Si rien à fermer, false ferme l'app.
  function fermerPanneau() {
    if (retourEnfantRef.current?.()) return true;
    if (rechercheOuverte)   { setRechercheOuverte(false); return true; }
    if (filtresOuverts)     { setFiltresOuverts(false);   return true; }
    if (loginModalOuvert)   { setLoginModalOuvert(null); return true; }
    if (showGuestPrompt)    { setShowGuestPrompt(false);  return true; }
    return false;
  }

  const ouvrirAdresse = useCallback(({ onglet: vers, pseudo, titre, recherche }) => {
    if (recherche) setRechercheOuverte(true);
    if (vers) poserOnglet(vers);
    if (pseudo) setPseudoLien(pseudo);
    if (titre) chargerTitre(titre).then(setTitreLien, () => afficherToast("Ce titre n'a pas pu s'ouvrir. Vérifie ta connexion."));
  }, []);
  useEffect(() => { if (depart.titre || depart.recherche) ouvrirAdresse(depart); }, [depart, ouvrirAdresse]);
  // Demandes d'amis en attente : relues à l'ouverture et en quittant l'écran Amis.
  const surAmis = onglet === "match";
  useEffect(() => {
    if (!user || !username || surAmis) { setNbDemandes(0); return undefined; }
    let parti = false;
    getDocsFromServer(query(collection(db, "friendRequests"), where("toUid", "==", user.uid), where("status", "==", "pending")))
      .then(s => { if (!parti) setNbDemandes(s.size); }, () => {}); // sans réseau : pas de pastille
    return () => { parti = true; };
  }, [user, username, surAmis]);

  useEffect(() => ecouterAdresses(chemin => ouvrirAdresse(lireAdresse(chemin))), [ouvrirAdresse]);
  useAdresses({ onglet, titreOuvert: Boolean(titreLien), fermer: fermerPanneau, aller: setOnglet });

  useBoutonRetour(() => {
    if (fermerPanneau()) return true;
    if (onglet === "suivi" && vueSuivi !== "reprendre") { setVueSuivi("reprendre"); return true; }
    if (onglet !== "swipe") { setOnglet("swipe");         return true; }
    return false;
  });

  // ── Firebase Auth ────────────────────────────────────────────────────────────
  // Écoute les changements de session (connexion, déconnexion, rechargement).

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      synchroRef.current?.arreter();
      synchroRef.current = null;
      setListesEnAttente(0);
      if (firebaseUser) {
        // Utilisateur connecté → annuler tout fetch invité en cours
        fetchIdRef.current += 1;
        setFilmsCherches(false);
        setFilms([]);
        setIndex(0);
        setLoadingFilms(true);
        setLoadingUserData(true);
      } else {
        // Déconnexion : repasser en mode invité
        majSurCopie(false);
        setIsGuest(true);
        setUsername(null);
        poserListes(LISTES_VIDES);
        majDejaSwiped([]);
        setFilms([]);
        setFilmsCherches(false);
        setIndex(0);
        setPage(1);
        setLoadingUserData(false);
      }
      setUser(firebaseUser);
      setLoading(false);
    });
    return () => { unsubscribe(); synchroRef.current?.arreter(); };
  }, []);

  // ── Chargement des genres TMDB (Films & Séries) ──────────────────────────────

  useEffect(() => {
    fetch(`https://api.themoviedb.org/3/genre/movie/list?api_key=${TMDB_KEY}&language=fr-FR`)
      .then(r => { if (!r.ok) throw new Error("genres"); return r.json(); })
      .then(data => setGenresMovie(data.genres || []))
      .catch(() => { /* hors ligne : le reste de l'app reste utilisable */ });
    fetch(`https://api.themoviedb.org/3/genre/tv/list?api_key=${TMDB_KEY}&language=fr-FR`)
      .then(r => { if (!r.ok) throw new Error("genres-tv"); return r.json(); })
      .then(data => setGenresTv(data.genres || []))
      .catch(() => { /* hors ligne */ });
  }, []);

  // ── Données utilisateur connecté ─────────────────────────────────────────────
  // Déclenché à chaque changement de `user` (connexion / rechargement).

  useEffect(() => {
    if (!user) return;
    setIsGuest(false);
    setErreurUserData(false);
    // Déjà ouvert sur la copie locale : la reprise se fait sans masquer l'écran.
    if (!surCopieRef.current) setLoadingUserData(true);
    let annule = false;
    const guestListes = lireStockageJson("swochi_guest_listes", null);

    // Rien n'est écrit en ligne tant que le compte n'est pas joint : la copie
    // peut être ancienne et écraserait ce qu'un autre appareil a changé.
    function ouvrirCopie() {
      if (annule || surCopieRef.current) return surCopieRef.current;
      const copie = lireCopie(user.uid);
      if (!copie) return false;
      const base = normaliserListes(copie.listes);
      const locales = ouvrirSynchro(copie.username, base).listes();
      majSurCopie(true);
      poserListes(locales);
      choisirOngletDepart(locales);
      majDejaSwiped(clesSwipesDe(locales));
      setUsername(copie.username);
      setLoadingUserData(false);
      chargerFilms(lirePage(mediaActif, user?.uid, filtres), clesSwipesDe(locales), [], filtres, grainesReco(locales, mediaActif), mediaActif);
      return true;
    }
    const secours = setTimeout(ouvrirCopie, navigator.onLine === false ? 0 : DELAI_COPIE_MS);

    getDoc(doc(db, "users", user.uid))
      .then(async snap => ({ snap, listes: await lireListes(user.uid, snap.data()) }))
      .catch(() => {
        if (annule || ouvrirCopie()) return null;
        setErreurUserData(true);
        afficherToast("Impossible de charger tes données. Vérifie ta connexion.");
        return null;
      })
      .then(async lu => {
        clearTimeout(secours);
        if (annule) return;
        if (!lu) { setLoadingUserData(false); return; }
        const { snap, listes: listesBase } = lu;
        const depuisCopie = surCopieRef.current;
        majSurCopie(false);

        const aUnPseudo = snap.exists() && Boolean(snap.data().username);

        if (!aUnPseudo) {
          // Nouveau compte : on garde les swipes invité pour les sauvegarder
          // dès la validation du pseudo dans handleChoisirUsername.
          listesInviteRef.current = guestListes;
          poserListes(listesBase);
          majDejaSwiped([]);
          setUsername("");
          setLoadingUserData(false);
          return;
        }

        // Compte existant : on fusionne d'éventuels swipes faits en mode invité.
        // Les modifications restées sans réseau à la dernière fermeture sont rejouées d'abord.
        const synchro = synchroRef.current || ouvrirSynchro(snap.data().username, listesBase);
        synchro.joindre(listesBase);
        const fusion = fusionnerListes(synchro.listes(), guestListes);
        const listesFusionnees = fusion.listes;
        if (fusion.modifie) synchro.modifier(listesFusionnees);
        localStorage.removeItem("swochi_guest_listes");
        localStorage.removeItem("swochi_guest_swiped");
        listesInviteRef.current = null;

        // `amis` absent : compte d'avant la séparation privé / partagé.
        if (!snap.data().amis) {
          preparerPartage(user.uid, snap.data().username, compacterListes(listesFusionnees).aVoir)
            .catch(e => console.error("Préparation du partage :", e));
        } else { // un ami a pu mettre fin au partage depuis
          majAmis(user.uid, snap.data().amis).catch(e => console.error("Mise à jour des amis :", e));
        }

        const idsDejaSwiped = clesSwipesDe(listesFusionnees);

        poserListes(listesFusionnees);
        majDejaSwiped(idsDejaSwiped);
        setUsername(snap.data().username);
        if (depuisCopie) { // l'écran est déjà en cours d'utilisation : on n'y touche pas
          setRetourReseau(n => n + 1);
          return;
        }
        choisirOngletDepart(listesFusionnees);

        const pageRestauree = lirePage(mediaActif, user?.uid, filtres);
        chargerFilms(pageRestauree, idsDejaSwiped, [], filtres, grainesReco(listesFusionnees, mediaActif), mediaActif);
        if (!localStorage.getItem("swochi_onboarded")) setShowOnboarding(true);

        setLoadingUserData(false);
      });
    return () => { annule = true; clearTimeout(secours); };
  }, [user, tentativeUser]); // eslint-disable-line react-hooks/exhaustive-deps

  // Sur la copie locale : on retente dès que le réseau ou l'app revient.
  useEffect(() => {
    if (!surCopie) return undefined;
    const retenter = () => { if (document.visibilityState === "visible" && navigator.onLine !== false) setTentativeUser(n => n + 1); };
    const minuteur = setInterval(retenter, DELAI_REESSAI_MS);
    window.addEventListener("online", retenter);
    document.addEventListener("visibilitychange", retenter);
    return () => {
      clearInterval(minuteur);
      window.removeEventListener("online", retenter);
      document.removeEventListener("visibilitychange", retenter);
    };
  }, [surCopie]);

  // Compte rejoint : la pile de Découvrir n'avait rien pu charger.
  useEffect(() => {
    if (retourReseau && !films.length) relancerCatalogue();
  }, [retourReseau]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Envoi et écoute des listes du compte `user`, à partir d'un état connu du serveur. */
  function ouvrirSynchro(pseudo, base) {
    synchroRef.current?.arreter();
    synchroRef.current = creerSynchroListes({
      uid: user.uid, username: pseudo, base, ops: lireAttente(user.uid),
      surEtat: setListesEnAttente,
      surEchec: () => afficherToast("Gardé sur cet appareil. L'envoi reprendra tout seul."),
      surDistant: l => { // changé sur un autre appareil : la carte affichée reste en place
        poserListes(l);
        majDejaSwiped(clesSwipesDe(l));
        setFilms(prev => prev.filter((f, i) => i <= indexRef.current || !dejaSwipedRef.current.has(cleMedia(f))));
      },
    });
    return synchroRef.current;
  }

  function relancerCatalogue() {
    chargerFilms(lirePage(mediaActif, user?.uid, filtres), dejaSwiped, [], filtres, grainesReco(listes, mediaActif), mediaActif);
  }

  // ── Mode invité ──────────────────────────────────────────────────────────────
  // Déclenché quand isGuest passe à true ET que Firebase a confirmé qu'il n'y a pas de compte.

  useEffect(() => {
    if (!isGuest) return;
    if (loading)  return; // attendre la réponse Firebase
    if (user)     return; // Firebase a confirmé un compte -> pas de mode invité

    const savedListes = normaliserListes(lireStockageJson("swochi_guest_listes", null));
    const savedSwiped = migrerSwipes(lireStockageJson("swochi_guest_swiped", []));

    poserListes(savedListes);
    choisirOngletDepart(savedListes);
    majDejaSwiped(savedSwiped);
    setIndex(0);
    setFilms([]);
    setHistorique([]);
    swipesInvite.current = 0;
    const pageRestauree = lirePage(mediaActif, user?.uid, filtres);
    chargerFilms(pageRestauree, savedSwiped, [], filtres, grainesReco(savedListes, mediaActif), mediaActif);
    if (!localStorage.getItem("swochi_onboarded")) setShowOnboarding(true);
  }, [isGuest, loading, user]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Chargement du catalogue (Films ou Séries) ────────────────────────────────

  async function fetchPage(numPage, f, mediaType = "movie") {
    const r = await fetch(urlDiscover(f, numPage, TMDB_KEY, mediaType));
    if (!r.ok) throw new Error(`TMDB ${r.status}`);
    const data = await r.json();
    return (data.results ?? []).map(x => normaliserMedia(x, mediaType));
  }

  // Récupère les recommandations TMDB basées sur un film ou une série aimé(e)
  async function fetchRecommandations(item) {
    const mt = typeDe(item);
    const url = `https://api.themoviedb.org/3/${mt}/${item.id}/recommendations?api_key=${TMDB_KEY}&language=fr-FR&page=1`;
    const r = await fetch(url);
    if (!r.ok) return [];
    const data = await r.json();
    return (data.results ?? []).map(x => ({ ...normaliserMedia(x, mt), raison: item.raison }));
  }

  // Charge les films ou séries selon les filtres actifs.
  async function chargerFilms(pageDebut, swipes, filmsExistants, f, filmsAimesParam, mediaTypeParam) {
    const mediaType = mediaTypeParam ?? mediaActif;
    fetchIdRef.current += 1;
    const monId = fetchIdRef.current;
    loadingFilmsRef.current = true;
    setLoadingFilms(true);

    try {
      const nouveaux = [];
      // Exclut : les swipes connus, la ref synchrone, ET les cartes déjà présentes dans la pile.
      const vus = new Set([
        ...swipes,
        ...dejaSwipedRef.current,
        ...filmsExistants.map(cleMedia),
      ]);
      let pageCourante = pageDebut;

      // Retient un titre s'il a une affiche et n'a pas déjà été vu ou collecté.
      const retenir = item => {
        if (!item || !item.poster_path) return;
        const c = cleMedia(item);
        if (vus.has(c) || dejaSwipedRef.current.has(c)) return;
        vus.add(c);
        nouveaux.push(item);
      };

      if (aDesPrix(f, mediaType)) {
        let epuise = false, tentatives = 0;
        while (nouveaux.length < 6 && !epuise && tentatives < 8) {
          const lot = await chargerPrimes(f, pageCourante, TMDB_KEY, Array.from(vus));
          if (monId !== fetchIdRef.current) return;
          lot.films.forEach(x => retenir(normaliserMedia(x, "movie")));
          epuise   = lot.epuise;
          pageCourante += 1;
          tentatives   += 1;
        }
      } else {
        // Étape 1 : recommandations, à partir d'autres titres aimés à chaque chargement.
        // Elles amènent aussi du neuf à qui a déjà classé tous les titres populaires.
        const graines = filmsAimesParam ?? grainesReco(listesRef.current, mediaType);
        if (graines.length >= 2 && aucunFiltre(f, mediaType)) {
          const resultats = await Promise.all(graines.map(x => fetchRecommandations(x)));
          if (monId !== fetchIdRef.current) return;

          // Une de chaque à tour de rôle, et pas plus de douze : le catalogue garde sa part de surprise.
          for (let i = 0; i < 20 && nouveaux.length < 12; i++) resultats.forEach(r => retenir(r[i]));
        }

        // Étape 2 : catalogue général pour compléter
        let tentatives = 0;
        const MAX = 8;
        while (nouveaux.length < 6 && tentatives < MAX && pageCourante <= 490) {
          const pages = await Promise.all(
            [pageCourante, pageCourante + 1, pageCourante + 2].map(n => fetchPage(n, f, mediaType))
          );
          pages.flat().forEach(retenir);
          pageCourante += 3;
          tentatives++;
          if (monId !== fetchIdRef.current) return;
        }
      }

      if (monId !== fetchIdRef.current) return;

      if (filmsExistants.length === 0) {
        setFilms(nouveaux.filter(item => !dejaSwipedRef.current.has(cleMedia(item))));
      } else {
        setFilms(prev => {
          const presents = new Set(prev.map(cleMedia));
          const ajouts = nouveaux.filter(item => {
            const c = cleMedia(item);
            if (presents.has(c) || dejaSwipedRef.current.has(c)) return false;
            presents.add(c);
            return true;
          });
          return ajouts.length ? [...prev, ...ajouts] : prev;
        });
      }
      setPage(pageCourante);
      setFilmsCherches(true);
      localStorage.setItem(clePage(mediaType), JSON.stringify({ pour: contextePage(user?.uid, f), page: pageCourante }));
    } catch (e) {
      console.error("Erreur chargement catalogue:", e);
      if (!surCopieRef.current) afficherToast("Impossible de charger le catalogue. Vérifie ta connexion.");
    } finally {
      if (monId === fetchIdRef.current) {
        loadingFilmsRef.current = false;
        setLoadingFilms(false);
      }
    }
  }

  // ── Sauvegarde ──────────────────────────────────────────────────────────────

  // Compte : noté sur l'appareil puis envoyé (listesSynchro.js). Invité : localStorage.
  function sauvegarderListes(newListes, newSwiped) {
    if (isGuest) {
      localStorage.setItem("swochi_guest_listes", JSON.stringify(newListes));
      localStorage.setItem("swochi_guest_swiped", JSON.stringify(newSwiped ?? [...dejaSwipedRef.current]));
    } else synchroRef.current?.modifier(newListes);
  }

  // ── Déconnexion ─────────────────────────────────────────────────────────────

  const nbEnAttente = () =>
    (synchroRef.current?.nbAttente() || 0) + suiviBase.nbAttente() + listesPerso.nbAttente();

  function renvoyer() {
    synchroRef.current?.envoyer();
    suiviBase.renvoyer();
    listesPerso.renvoyer();
  }

  /** Envoie d'abord ce qui attend ; si c'est impossible, demande avant de le perdre. */
  async function seDeconnecter() {
    if (nbEnAttente()) {
      setSortie("envoi");
      renvoyer();
      for (let i = 0; i < 20 && nbEnAttente(); i++) await new Promise(r => setTimeout(r, 300));
      if (nbEnAttente()) { setSortie("bloquee"); return; }
    }
    await quitterCompte();
  }

  async function quitterCompte() {
    setSortie(null);
    toutEffacerRef.current = true;
    try {
      await signOut(auth);
    } catch (e) {
      toutEffacerRef.current = false;
      console.error("Déconnexion :", e);
      afficherToast("Déconnexion impossible. Réessaie.");
    }
  }

  // Une fois les écoutes du compte arrêtées (sinon elles réécriraient la copie).
  // Session fermée sans que l'utilisateur l'ait demandé : ce qui n'est pas envoyé
  // reste, pour repartir à sa prochaine connexion.
  useEffect(() => {
    if (loading || user) return;
    effacerCopies(!toutEffacerRef.current);
    oublierMemoire();
    toutEffacerRef.current = false;
    viderWidget();
  }, [loading, user]);

  // ── Choix du pseudo (1ère connexion) ────────────────────────────────────────

  async function handleChoisirUsername() {
    setUsernameError("");
    const pseudo = usernameInput.trim().toLowerCase().replace(/\s+/g, "_");
    if (pseudo.length < 3)               return setUsernameError("Minimum 3 caractères.");
    if (pseudo.length > 30)              return setUsernameError("Maximum 30 caractères.");
    if (!/^[a-z0-9_]+$/.test(pseudo))   return setUsernameError("Lettres, chiffres et _ uniquement.");

    try {
      const { listes: listesInitiales } = fusionnerListes(LISTES_VIDES, listesInviteRef.current);
      await runTransaction(db, async (tx) => {
        const usernameRef  = doc(db, "usernames", pseudo);
        const usernameSnap = await tx.get(usernameRef);
        if (usernameSnap.exists()) throw new Error("Ce pseudo est déjà pris.");
        tx.set(usernameRef, { uid: user.uid });
        tx.set(doc(db, "users", user.uid), {
          email: user.email,
          username: pseudo,
          listes: listesInitiales,
          amis: [],
        });
        tx.set(doc(db, "partage", user.uid), { aVoir: listesInitiales.aVoir });
      });
      localStorage.removeItem("swochi_guest_listes");
      localStorage.removeItem("swochi_guest_swiped");
      listesInviteRef.current = null;
      ouvrirSynchro(pseudo, listesInitiales).joindre(listesInitiales);
      const idsInit = clesSwipesDe(listesInitiales);
      poserListes(listesInitiales);
      majDejaSwiped(idsInit);
      setUsername(pseudo);
      chargerFilms(1, idsInit, [], filtres, grainesReco(listesInitiales, mediaActif), mediaActif);
      if (!localStorage.getItem("swochi_onboarded")) setShowOnboarding(true);
    } catch (e) {
      setUsernameError(e.message || "Une erreur est survenue, réessaie.");
    }
  }

  // ── Actions de swipe ─────────────────────────────────────────────────────────

  function handleSwipe(direction) {
    const film = films[index];
    if (!film) return;
    const filmCompact = compacterFilm(film, direction !== "left");
    const cm = cleMedia(filmCompact);

    const newListes = placer(listesRef.current, filmCompact, LISTE_DU_SWIPE[direction]);
    const newSwiped = [...new Set([...dejaSwipedRef.current, cm])];
    poserListes(newListes);
    majDejaSwiped(newSwiped);
    setIndex(i => i + 1);
    setHistorique(h => [...h, { film: filmCompact, direction }]);
    sauvegarderListes(newListes, newSwiped);

    // Avis rapide non bloquant après un swipe « Déjà vu »
    if (avisTimer.current) clearTimeout(avisTimer.current);
    if (direction === "up") {
      setAvisRapide({ cle: cm, title: filmCompact.title });
      avisTimer.current = setTimeout(() => setAvisRapide(null), 5000);
    } else {
      setAvisRapide(null);
    }

    // Prompt de création de compte après 10 swipes invité
    if (isGuest) {
      swipesInvite.current += 1;
      if (swipesInvite.current === 10) setShowGuestPrompt(true);
    }

    // Charger plus de titres en avance quand il en reste peu
    const nextIndex = index + 1;
    if (nextIndex >= films.length - 15 && !loadingFilmsRef.current) {
      chargerFilms(page, newSwiped, [...films], filtres, grainesReco(newListes, mediaActif), mediaActif);
    }
  }

  // Enregistre (ou efface) l'avis sur un titre déjà vu ou en cours
  function handleNoter(mediaCle, avis) {
    const cleCible = String(mediaCle).includes(":") ? String(mediaCle) : `movie:${mediaCle}`;
    const maj = arr => arr.map(f => {
      if (cleMedia(f) !== cleCible) return f;
      const copie = { ...f };
      if (avis) copie.avis = avis;
      else delete copie.avis;
      return copie;
    });
    const newListes = {
      ...listesRef.current,
      dejavu: maj(listesRef.current.dejavu),
      enCours: maj(listesRef.current.enCours),
    };
    poserListes(newListes);
    sauvegarderListes(newListes);
  }

  // Annule le dernier swipe encore en place : un titre déplacé ou retiré depuis
  // (ici ou sur un autre appareil) est un choix plus récent, on n'y touche pas.
  function handleRetour() {
    const enPlace = ({ film, direction }) =>
      listesRef.current[LISTE_DU_SWIPE[direction]].some(f => cleMedia(f) === cleMedia(film));
    const valides = historique.filter(enPlace);
    const dernier = valides.pop();
    setHistorique(valides);
    if (!dernier) return;
    const cm = cleMedia(dernier.film);
    const newListes = placer(listesRef.current, dernier.film, null);
    const newSwiped = [...dejaSwipedRef.current].filter(c => c !== cm);
    poserListes(newListes);
    majDejaSwiped(newSwiped);
    const position = films.findIndex(f => cleMedia(f) === cm);
    if (position >= 0) setIndex(position);
    else setFilms(prev => [...prev.slice(0, index), dernier.film, ...prev.slice(index)]);
    sauvegarderListes(newListes, newSwiped);
  }

  const oublierSwipe = cm => setHistorique(h => h.filter(x => cleMedia(x.film) !== cm));

  const estDans = (liste, cm) => listesRef.current[liste].some(f => cleMedia(f) === cm);

  /** Range un titre dans une autre liste (`de` vide : il n'était dans aucune). Rend de quoi annuler. */
  function handleDeplacer(film, de, vers, annoncer = true) {
    const cm = cleMedia(film);
    const nom = LISTES_TITRES.find(l => l.key === vers).label;
    if (!de) {
      ajouterFilmDansListe(film, vers);
      const retirer = () => { if (estDans(vers, cm)) handleSupprimer(film, vers, false); };
      if (annoncer) proposerAnnulation(`${film.title} : ${nom}`, retirer);
      return retirer;
    }
    const avant = listesRef.current[de].find(f => cleMedia(f) === cm) || film;
    const newListes = placer(listesRef.current, compacterFilm(film, vers !== "pasInteresse"), vers);
    oublierSwipe(cm);
    poserListes(newListes);
    sauvegarderListes(newListes);
    // Un film « À voir » qui passe en « Déjà vu » vient d'être regardé (date modifiable dans la fiche).
    const date = de === "aVoir" && vers === "dejavu" && typeDe(film) === "movie" && !suiviBase.entrees[cm]?.vuLe;
    if (date) suiviBase.daterFilm(film, jourLocal());

    // Déplacé encore depuis, ici ou sur un autre appareil : ce choix plus récent reste.
    const remettre = () => {
      if (!estDans(vers, cm)) return;
      const l = placer(listesRef.current, avant, de);
      poserListes(l);
      sauvegarderListes(l);
      if (date) suiviBase.daterFilm(film, "");
    };
    if (annoncer) proposerAnnulation(`${film.title} : ${nom}`, remettre);
    return remettre;
  }

  // Fusionne un import (Profil, Mes données) dans les listes et le suivi
  function importerDonnees(trouves, perso) {
    if (perso) listesPerso.importer(perso).catch(e => console.error("Import des listes perso :", e));
    const fusion = fusionnerImport(listesRef.current, suiviBase.entrees, trouves);
    const newListes = compacterListes(fusion.listes);
    const newSwiped = clesSwipesDe(newListes);
    poserListes(newListes);
    majDejaSwiped(newSwiped);
    setFilms(prev => prev.filter((f, i) => i < index || !dejaSwipedRef.current.has(cleMedia(f))));
    sauvegarderListes(newListes, newSwiped);
    // Déjà gardé sur l'appareil : un envoi interrompu reprend au lancement suivant.
    suiviBase.importer(fusion.suivi).catch(e => console.error("Import du suivi :", e));
  }

  // Fin de l'accueil : séries choisies rangées dans « En cours », puis l'écran demandé.
  function terminerAccueil(vers, series) {
    setShowOnboarding(false);
    const nouvelles = series.filter(s => !dejaSwipedRef.current.has(cleMedia(s)));
    if (nouvelles.length) {
      const newListes = { ...listesRef.current, enCours: [...listesRef.current.enCours, ...nouvelles.map(s => compacterFilm(s))] };
      const newSwiped = [...dejaSwipedRef.current, ...nouvelles.map(cleMedia)];
      poserListes(newListes);
      majDejaSwiped(newSwiped);
      sauvegarderListes(newListes, newSwiped);
    }
    if (vers === "connexion") ouvrirConnexion();
    else setOnglet(vers === "suivi" ? "suivi" : vers === "import" ? "profil" : "swipe");
  }

  /** Retire un titre de ses listes ; ses dates et épisodes vus restent notés. */
  function handleSupprimer(film, de, annoncer = true) {
    const cm = cleMedia(film);
    const avant = de && listesRef.current[de].find(f => cleMedia(f) === cm);
    const newListes = placer(listesRef.current, film, null);
    oublierSwipe(cm);
    const newSwiped = [...dejaSwipedRef.current].filter(c => c !== cm);
    poserListes(newListes);
    majDejaSwiped(newSwiped);
    sauvegarderListes(newListes, newSwiped);
    if (avant && annoncer) proposerAnnulation(`${film.title} retiré de tes listes`, () => {
      if (!dejaSwipedRef.current.has(cm)) ajouterFilmDansListe(avant, de);
    });
  }

  /** Range (ou retire, sans `vers`) plusieurs titres d'un coup. */
  function handleLot(films, vers) {
    const avant = listesRef.current, swipesAvant = [...dejaSwipedRef.current];
    const cles = new Set(films.map(cleMedia));
    const apres = Object.fromEntries(Object.entries(avant).map(([l, titres]) => [l, titres.filter(f => !cles.has(cleMedia(f)))]));
    if (vers) apres[vers] = [...apres[vers], ...films];
    const swipesApres = vers ? [...new Set([...swipesAvant, ...cles])] : swipesAvant.filter(c => !cles.has(c));
    const poserTout = (l, swipes) => { poserListes(l); majDejaSwiped(swipes); sauvegarderListes(l, swipes); };
    poserTout(apres, swipesApres);
    const nb = `${films.length} titre${films.length > 1 ? "s" : ""}`;
    proposerAnnulation(vers ? `${nb} : ${LISTES_TITRES.find(l => l.key === vers).label}` : `${nb} retiré${films.length > 1 ? "s" : ""} de tes listes`, () => {
      // Autre chose a bougé entre-temps : seuls les titres du lot reviennent à leur place.
      const revenus = Object.fromEntries(Object.entries(listesRef.current).map(([l, titres]) => [l, [...titres.filter(f => !cles.has(cleMedia(f))), ...avant[l].filter(f => cles.has(cleMedia(f)))]]));
      poserTout(listesRef.current === apres ? avant : revenus, [...new Set([...[...dejaSwipedRef.current].filter(c => !cles.has(c)), ...swipesAvant.filter(c => cles.has(c))])]);
    });
  }

  // Ajoute un titre depuis la recherche (sans swipe) et le retire de la pile courante
  function ajouterFilmDansListe(film, liste) {
    const cm = cleMedia(film);
    if (dejaSwipedRef.current.has(cm)) return;
    const newSwiped = [...dejaSwipedRef.current, cm];
    const newListes = { ...listesRef.current, [liste]: [...listesRef.current[liste], compacterFilm(film, liste !== "pasInteresse")] };
    poserListes(newListes);
    majDejaSwiped(newSwiped);
    setFilms(prev => prev.filter((f, i) => i < index || cleMedia(f) !== cm));
    sauvegarderListes(newListes, newSwiped);
  }

  // ── Bascule Films / Séries et filtres ───────────────────────────────────────

  function changerMedia(nouveau) {
    if (nouveau === mediaActif) return;
    vibrer("leger");
    setMediaActif(nouveau);
    setFiltresOuverts(false);
    setAvisRapide(null);
    setIndex(0);
    setFilms([]);
    setHistorique([]);
    const f = nouveau === "tv" ? filtresTv : filtresMovie;
    const p = lirePage(nouveau, user?.uid, f);
    setPage(p);
    chargerFilms(p, dejaSwiped, [], f, grainesReco(listes, nouveau), nouveau);
  }

  // Repart de zéro : les filtres changent le vivier, pas l'ordre d'une liste
  // déjà chargée. Rien à faire si les critères sont identiques.
  function appliquerFiltres(nouveaux) {
    setFiltresOuverts(false);
    if (memesFiltres(nouveaux, filtres)) return;
    if (mediaActif === "tv") setFiltresTv(nouveaux);
    else setFiltresMovie(nouveaux);
    ecrireFiltres(nouveaux, mediaActif);
    setIndex(0);
    setPage(1);
    setFilms([]);
    setHistorique([]);
    localStorage.removeItem(clePage(mediaActif));
    chargerFilms(1, dejaSwiped, [], nouveaux, null, mediaActif);
  }

  // ── Écrans spéciaux (avant le rendu principal) ───────────────────────────────

  // Splash : auth en cours ou chargement des données utilisateur
  if (loading || loadingUserData) return <SplashScreen />;

  // Erreur réseau au chargement du profil : jamais rediriger vers EcranPseudo
  // (un compte existant risquerait sinon d'écraser ses données).
  if (user && erreurUserData && username === null) return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "16px", padding: "24px", textAlign: "center", color: "var(--text)" }}>
      <Logo hauteur={36} />
      <p style={{ margin: 0, fontSize: "var(--t-md)", fontWeight: "700" }}>Connexion au compte impossible</p>
      <p style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text-3)", maxWidth: "280px", lineHeight: 1.5 }}>
        Vérifie ta connexion Internet puis réessaie.
      </p>
      <button onClick={() => setTentativeUser(n => n + 1)} style={{
        background: "var(--accent)", color: "#fff", border: "none",
        borderRadius: "var(--r-pill)", padding: "13px 28px", minHeight: "var(--touch)",
        fontSize: "var(--t-md)", fontWeight: "700", cursor: "pointer",
      }}>
        Réessayer
      </button>
    </div>
  );

  // Choix du pseudo : uniquement quand Firestore a confirmé l'absence de pseudo
  if (user && username === "") return (
    <EcranPseudo
      usernameInput={usernameInput}
      setUsernameInput={setUsernameInput}
      usernameError={usernameError}
      onConfirmer={handleChoisirUsername}
      onQuitter={seDeconnecter}
    />
  );

  // ── Rendu principal ──────────────────────────────────────────────────────────

  const actionsTitres = { listes, deplacer: handleDeplacer, supprimer: handleSupprimer, noter: handleNoter };
  const filmActuel  = films[index];
  const filmSuivant = films[index + 1];

  return (
    <SuiviContext.Provider value={suivi}>
    <ListesPersoContext.Provider value={listesPerso}>
    <ActionsTitresContext.Provider value={actionsTitres}>
    <div className={`no-select app-shell${onglet === "swipe" ? " app-shell--swipe" : ""}`}>

      {/* Fond ambiant : poster du film courant, très flouté */}
      {filmActuel?.poster_path && (
        <div aria-hidden="true" style={{
          position: "fixed", inset: 0, zIndex: 0, pointerEvents: "none",
          backgroundImage: `url(https://image.tmdb.org/t/p/w500${filmActuel.poster_path})`,
          backgroundSize: "cover", backgroundPosition: "center",
          filter: "blur(60px) saturate(1.4)",
          opacity: 0.07, transform: "scale(1.15)",
        }} />
      )}

      {/* ── Overlays ── */}
      {loginModalOuvert && (
        <Login
          inscription={loginModalOuvert === "inscription"}
          onLogin={() => setLoginModalOuvert(null)}
          onGuest={() => setLoginModalOuvert(null)}
          onFermer={() => setLoginModalOuvert(null)}
        />
      )}
      {rechercheOuverte && (
        <Recherche
          onFermer={() => setRechercheOuverte(false)}
          listes={listes}
          dejaSwiped={dejaSwiped}
          onAVoir={f => ajouterFilmDansListe(f, "aVoir")}
          onEnCours={f => ajouterFilmDansListe(f, "enCours")}
          onPasInteresse={f => ajouterFilmDansListe(f, "pasInteresse")}
          onDejaVu={f => ajouterFilmDansListe(f, "dejavu")}
          retourEnfantRef={retourEnfantRef}
        />
      )}
      {filtresOuverts && (
        <PanneauFiltres
          filtres={filtres}
          genres={genres}
          mediaType={mediaActif}
          onAppliquer={appliquerFiltres}
          onFermer={() => setFiltresOuverts(false)}
        />
      )}
      {showOnboarding && <Onboarding connecte={Boolean(user)} onTerminer={terminerAccueil} />}
      {showGuestPrompt && (
        <PromptInvite
          onSeConnecter={() => { setShowGuestPrompt(false); ouvrirConnexion(true); }}
          onFermer={() => setShowGuestPrompt(false)}
        />
      )}

      {sortie && <AvertissementSortie etat={sortie} nb={nbEnAttente()} onRester={() => setSortie(null)} onQuitter={quitterCompte} />}

      {/* ── Sidebar desktop ── */}
      <aside className="sidebar">
        <button className="sidebar-logo" onClick={() => setOnglet("swipe")} aria-label="Accueil">
          <Logo hauteur={30} />
        </button>

        {NAV_ITEMS.map(({ key, label }) => {
          const Icone = ICONES_NAV[key];
          return (
          <button
            key={key}
            onClick={() => choisirOnglet(key)}
            className={`sidebar-nav-item${onglet === key ? " active" : ""}`}
            aria-current={onglet === key ? "page" : undefined}
          >
            {Icone && <Icone taille={18} />}
            {label}
          </button>
          );
        })}

        <div className="sidebar-divider" />

        <div className="sidebar-bottom">
          <button
            onClick={() => setRechercheOuverte(true)}
            aria-label="Rechercher un film"
            style={{
              display: "flex", alignItems: "center", gap: "8px",
              width: "100%", padding: "10px 14px", borderRadius: "var(--r-sm)",
              background: "var(--accent-doux)", border: "1.5px solid rgb(var(--accent-rvb) / 0.25)",
              color: "var(--accent-txt)", fontSize: "var(--t-sm)", fontWeight: "600",
              cursor: "pointer", fontFamily: "inherit",
            }}
          >
            <IconeRecherche taille={16} />
            Rechercher
          </button>
          <button onClick={toggleTheme} className="sidebar-nav-item" aria-label="Changer le thème">
            {theme === "dark" ? <IconeSoleil taille={18} /> : <IconeLune taille={18} />}
            {theme === "dark" ? "Mode clair" : "Mode sombre"}
          </button>
          {!isGuest && (
            <button onClick={seDeconnecter} className="sidebar-nav-item" style={{ color: "var(--red-txt)" }}>
              <IconeFleche vers="gauche" taille={18} />
              Se déconnecter
            </button>
          )}
        </div>
      </aside>

      {/* ── Zone principale ── */}
      <div className="desktop-wrapper">

        {/* Header mobile */}
        <header className="top-section">
          <div className="header-row">
            <button onClick={() => setOnglet("swipe")} aria-label="Retour à Découvrir" className="entete-logo">
              <img src="/logo_swochi.svg" alt="" />
            </button>
            {onglet === "swipe" ? (
              <button onClick={() => setRechercheOuverte(true)} aria-label="Rechercher un film ou une série" className="entete-recherche">
                <IconeRecherche taille={18} /><span>Rechercher un titre…</span>
              </button>
            ) : (
              <>
                <h1>{NAV_ITEMS.find(n => n.key === onglet)?.label || "Swochi"}</h1>
                <button onClick={() => setRechercheOuverte(true)} aria-label="Rechercher un film ou une série" className="entete-loupe">
                  <IconeRecherche taille={20} />
                </button>
              </>
            )}
          </div>

          {/* Bannière invité mobile */}
          {isGuest && (
            <div className="mobile-only" style={{
              background: "var(--accent-doux)", borderRadius: "var(--r-sm)",
              margin: "8px 0 10px", padding: "8px 14px",
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px",
            }}>
              <p style={{ margin: 0, fontSize: "var(--t-xs)", color: "var(--accent-txt)", fontWeight: "500", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                Invité · sauvegarde locale
              </p>
              <button onClick={ouvrirConnexion} style={{
                background: "none", border: "1px solid var(--accent-txt)", color: "var(--accent-txt)",
                borderRadius: "var(--r-lg)", padding: "0 14px", fontSize: "var(--t-xs)",
                fontWeight: "600", cursor: "pointer", flexShrink: 0, minHeight: "44px",
              }}>Se connecter</button>
            </div>
          )}

          {/* Sélecteur Films / Séries (uniquement sur l'onglet découvrir) */}
          {onglet === "swipe" && (
            <>
              <div
                role="tablist"
                aria-label="Catalogue à découvrir"
                style={{
                  display: "flex",
                  background: "var(--surface-2)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--r-pill)",
                  padding: "3px",
                  margin: "4px auto 8px",
                  maxWidth: "248px",
                  width: "100%",
                  gap: "3px",
                }}
              >
                {[
                  { key: "movie", label: "Films" },
                  { key: "tv",    label: "Séries" },
                ].map(opt => {
                  const actif = mediaActif === opt.key;
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      role="tab"
                      aria-selected={actif}
                      onClick={() => changerMedia(opt.key)}
                      style={{
                        flex: 1,
                        border: "none",
                        borderRadius: "var(--r-pill)",
                        padding: "0 14px",
                        minHeight: "44px",
                        fontSize: "var(--t-sm)",
                        fontWeight: actif ? "700" : "600",
                        background: actif ? "var(--surface)" : "transparent",
                        color: actif ? "var(--text)" : "var(--text-3)",
                        boxShadow: actif ? "var(--shadow-sm)" : "none",
                        cursor: "pointer",
                        transition: "all 0.18s ease",
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </header>

        {/* Contenu — animation au changement d'onglet */}
        <main key={onglet} style={{ animation: "tabFadeIn 0.18s ease" }}>

          {surCopie && (
            <p role="status" className="bandeau-hors-ligne">Hors ligne. Tes changements sont gardés.</p>
          )}

          {onglet === "swipe" && (
            <div className="swipe-section">

              {/* Bloc "Se connecter" invité (desktop, coin haut-gauche) */}
              {isGuest && (
                <div className="guest-connect-block">
                  <span style={{ fontSize: "var(--t-2xl)" }}>👤</span>
                  <p style={{ margin: 0, fontSize: "var(--t-sm)", fontWeight: "700", color: "var(--text)" }}>Mode invité</p>
                  <p style={{ margin: 0, fontSize: "var(--t-xs)", color: "var(--text)", lineHeight: 1.5, textAlign: "center", opacity: 0.85 }}>
                    Sauvegarde tes swipes et retrouve tes amis.
                  </p>
                  <button onClick={ouvrirConnexion} style={{
                    marginTop: "4px", background: "var(--accent)", color: "#fff",
                    border: "none", borderRadius: "var(--r-lg)", padding: "9px 18px",
                    fontSize: "var(--t-sm)", fontWeight: "700", cursor: "pointer",
                    width: "100%", boxShadow: "0 2px 10px rgb(var(--accent-rvb) / 0.4)",
                  }}>Se connecter</button>
                </div>
              )}

              {/* Carte à swiper */}
              <div className="swipe-center">
                <div className="card-container" style={{ zIndex: 1 }}>
                  {filmSuivant && <MovieCard key={`${cleMedia(filmSuivant)}-bg`} film={filmSuivant} onSwipe={() => {}} isTop={false} />}
                  {filmActuel   && <MovieCard key={cleMedia(filmActuel)} ref={carteRef} film={filmActuel}  onSwipe={handleSwipe}  isTop={true} retourEnfantRef={retourEnfantRef} />}
                  {!filmActuel && loadingFilms  && <Spinner />}
                  {!filmActuel && !loadingFilms && !filmsCherches && (
                    <div className="catalogue-absent">
                      <p>Pas de titres à découvrir sans réseau.</p>
                      <button onClick={relancerCatalogue}>Réessayer</button>
                    </div>
                  )}
                  {!filmActuel && !loadingFilms && filmsCherches && (
                    <EcranVide
                      mediaType={mediaActif}
                      nbFiltres={nbFiltresActifs(filtres, mediaActif)}
                      onEffacerFiltres={() => appliquerFiltres(FILTRES_DEFAUT)}
                      onOuvrirFiltres={() => setFiltresOuverts(true)}
                      onRelancer={() => { setIndex(0); setFilms([]); setHistorique([]); localStorage.removeItem(clePage(mediaActif)); chargerFilms(1, dejaSwiped, [], filtres, null, mediaActif); }}
                    />
                  )}
                </div>

                {/* Boutons d'action sous la carte */}
                {filmActuel && (
                  <div className="swipe-actions-mobile" style={{ zIndex: 1, marginTop: "20px", width: "100%" }}>
                    <div className="actions-row">
                      <BoutonFiltres nb={nbFiltresActifs(filtres, mediaActif)} onClick={() => setFiltresOuverts(true)} />
                      <button onClick={() => declencher("left")}  aria-label="Passer"  className="action-btn action-btn--pass"><IconeCroix taille={25} /></button>
                      <button onClick={() => declencher("up")}    aria-label="Déjà vu" className="action-btn action-btn--seen"><IconeOeil taille={25} /></button>
                      <button onClick={() => declencher("right")} aria-label="À voir"  className="action-btn action-btn--like"><IconeCoeur taille={26} /></button>
                      <button
                        onClick={() => { vibrer("leger"); handleRetour(); }}
                        disabled={historique.length === 0}
                        aria-label="Annuler le dernier swipe"
                        className="action-btn action-btn--undo"
                      ><IconeRetour taille={20} /></button>
                    </div>
                  </div>
                )}
              </div>

            </div>
          )}

          {onglet === "suivi" && (
            <div className="onglet-content">
              <ErrorBoundary>
                <Suivi
                  vue={vueSuivi}
                  onVue={setVueSuivi}
                  listes={listes}
                  genres={tousGenres}
                  onRanger={s => handleDeplacer(s, "enCours", "dejavu")}
                  onReprendre={s => handleDeplacer(s, "dejavu", "enCours")}
                  onRechercher={() => setRechercheOuverte(true)}
                  onDecouvrir={() => setOnglet("swipe")}
                  retourEnfantRef={retourEnfantRef}
                />
              </ErrorBoundary>
            </div>
          )}

          {onglet === "match" && (
            <div className="onglet-content">
              <ErrorBoundary>
                <Match user={user} username={username} listesUser={listes} isGuest={isGuest} onSeConnecter={ouvrirConnexion} retourEnfantRef={retourEnfantRef} pseudoInvite={pseudoLien} onPseudoLu={() => setPseudoLien(null)} />
              </ErrorBoundary>
            </div>
          )}

          {onglet === "mesfilms" && (
            <div className="onglet-content">
              <ErrorBoundary>
                <MesFilms listes={listes} genres={tousGenres} onDeplacer={handleDeplacer} onSupprimer={handleSupprimer} onNoter={handleNoter} onLot={handleLot} isGuest={isGuest} retourEnfantRef={retourEnfantRef} />
              </ErrorBoundary>
            </div>
          )}

          {onglet === "profil" && (
            <div className="onglet-content">
              <ErrorBoundary>
                <Profil username={username} user={user} listes={listes} genres={tousGenres} isGuest={isGuest} onSeConnecter={ouvrirConnexion} onSeDeconnecter={seDeconnecter} onImporter={importerDonnees} enAttente={listesEnAttente + suiviBase.nbAttente() + listesPerso.nbAttente()} onRenvoyer={renvoyer} />
              </ErrorBoundary>
            </div>
          )}
        </main>
      </div>

      {/* Pastille d'avis rapide non bloquante après un swipe « Déjà vu » */}
      {avisRapide && onglet === "swipe" && (
        <div
          role="region"
          aria-label={`Noter ${avisRapide.title}`}
          style={{
            position: "fixed",
            bottom: "calc(var(--barre) + 92px + env(safe-area-inset-bottom))",
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 950,
            background: "var(--surface)",
            border: "1px solid var(--border-2)",
            borderRadius: "var(--r-pill)",
            padding: "6px 8px 6px 14px",
            boxShadow: "var(--shadow-lg)",
            display: "flex",
            alignItems: "center",
            gap: "6px",
            maxWidth: "92vw",
            animation: "apparaitre 0.18s ease-out",
          }}
        >
          <span style={{
            fontSize: "var(--t-xs)", fontWeight: "700", color: "var(--text-2)",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "96px",
          }}>
            {avisRapide.title}
          </span>
          {AVIS_OPTIONS.map(a => (
            <button
              key={a.key}
              type="button"
              aria-label={`${a.label} : ${avisRapide.title}`}
              onClick={() => {
                vibrer("leger");
                handleNoter(avisRapide.cle, a.key);
                setAvisRapide(null);
              }}
              style={{
                width: "var(--touch)", height: "var(--touch)", borderRadius: "50%",
                background: "var(--surface-2)", border: "1px solid var(--border)",
                fontSize: "19px", cursor: "pointer", flexShrink: 0,
                display: "flex", alignItems: "center", justifyContent: "center",
              }}
            >
              {a.emoji}
            </button>
          ))}
        </div>
      )}

      {titreLien && <FicheFilm film={titreLien} onClose={() => setTitreLien(null)} suiviEpisodes retourEnfantRef={retourEnfantRef} />}

      {/* Message bref, avec « Annuler » quand le geste peut l'être */}
      {/* Hors de l'application, sinon une fiche ouverte le recouvre */}
      {toast && createPortal(
        <div key={toast.id} role={toast.type === "error" ? "alert" : "status"} className={`message message--${toast.type}`}>
          <span>{toast.message}</span>
          {toast.annuler
            ? <button type="button" onClick={() => { vibrer("leger"); setToast(null); toast.annuler(); }}>Annuler</button>
            : <button type="button" aria-label="Fermer le message" onClick={() => setToast(null)}><IconeCroix taille={15} /></button>}
        </div>,
        document.body
      )}

      <BarreOnglets onglets={NAV_ITEMS} actif={onglet} onChoisir={choisirOnglet} nbDemandes={nbDemandes} />
    </div>
    </ActionsTitresContext.Provider>
    </ListesPersoContext.Provider>
    </SuiviContext.Provider>
  );
}

// ─── Petits composants ────────────────────────────────────────────────────────

// Spinner de chargement affiché pendant le fetch des films
function Spinner() {
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "14px" }}>
      <div style={{ width: "36px", height: "36px", border: "3px solid var(--border-2)", borderTopColor: "var(--accent)", borderRadius: "50%", animation: "spin 0.8s linear infinite" }} />
      <p role="status" style={{ color: "var(--text-4)", fontSize: "var(--t-sm)", margin: 0 }}>Chargement…</p>
    </div>
  );
}

// Affiché quand il n'y a plus de films à swiper. Avec des filtres posés, le
// vivier est souvent vide parce qu'ils sont trop serrés, pas parce qu'on a
// tout vu : proposer « Recharger » enverrait alors dans le mur.
function EcranVide({ onRelancer, nbFiltres, onEffacerFiltres, onOuvrirFiltres, mediaType = "movie" }) {
  const filtre = nbFiltres > 0;
  const estSerie = mediaType === "tv";
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: "16px", padding: "24px", textAlign: "center" }}>
      <div style={{ fontSize: "52px" }}>{filtre ? "🎯" : estSerie ? "📺" : "🎬"}</div>
      <p style={{ margin: 0, fontSize: "var(--t-md)", fontWeight: "700", color: "var(--text)" }}>
        {filtre ? "Plus rien avec ces filtres" : "Tu as tout vu !"}
      </p>
      <p style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text-3)", lineHeight: 1.6 }}>
        {filtre
          ? `${nbFiltres} critère${nbFiltres > 1 ? "s" : ""} en cours. Élargis-les pour retrouver des ${estSerie ? "séries" : "films"} à découvrir.`
          : `Impressionnant. Essaie un autre genre ou recharge pour découvrir de ${estSerie ? "nouvelles séries" : "nouveaux films"}.`}
      </p>
      <button onClick={filtre ? onEffacerFiltres : onRelancer} style={{
        marginTop: "4px", background: "var(--accent)", color: "white",
        border: "none", borderRadius: "var(--r-pill)", padding: "12px 28px",
        fontSize: "var(--t-sm)", fontWeight: "700", cursor: "pointer",
        boxShadow: "0 4px 16px rgb(var(--accent-rvb) / 0.35)",
      }}>{filtre ? "Effacer les filtres" : "Recharger"}</button>
      <button onClick={onOuvrirFiltres} style={{
        background: "none", color: "var(--text)", border: "1.5px solid var(--border-2)",
        borderRadius: "var(--r-pill)", padding: "0 24px", minHeight: "var(--touch)",
        fontSize: "var(--t-sm)", fontWeight: "700", cursor: "pointer",
      }}>{filtre ? "Modifier les filtres" : "Ouvrir les filtres"}</button>
    </div>
  );
}

// Popup invité affiché après 10 swipes pour inciter à créer un compte
function PromptInvite({ onSeConnecter, onFermer }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.8)", zIndex: 500, display: "flex", alignItems: "center", justifyContent: "center", padding: "24px" }}>
      <div style={{
        background: "var(--surface)", borderRadius: "var(--r-xl)", padding: "36px 28px",
        maxWidth: "320px", width: "100%", textAlign: "center",
        display: "flex", flexDirection: "column", gap: "16px",
        boxShadow: "var(--shadow-lg)", border: "1px solid var(--border)",
        animation: "slideUp 0.25s ease-out",
      }}>
        <span style={{ fontSize: "44px" }}>🎬</span>
        <h2 style={{ margin: 0, fontSize: "var(--t-xl)", color: "var(--text)" }}>Swochi te plaît ?</h2>
        <p style={{ color: "var(--text-3)", fontSize: "var(--t-sm)", margin: 0, lineHeight: 1.6 }}>
          Crée un compte gratuit pour sauvegarder tes swipes, faire des listes et comparer avec tes amis.
        </p>
        <button onClick={onSeConnecter} style={{
          background: "var(--accent)", color: "white", border: "none",
          borderRadius: "var(--r-pill)", padding: "14px", fontSize: "var(--t-md)",
          fontWeight: "700", cursor: "pointer", boxShadow: "0 4px 16px rgb(var(--accent-rvb) / 0.35)",
        }}>Créer un compte</button>
        <button onClick={onFermer} style={{ background: "none", border: "none", color: "var(--text-3)", fontSize: "var(--t-sm)", cursor: "pointer" }}>
          Continuer sans compte
        </button>
      </div>
    </div>
  );
}

// Écran de choix du pseudo (1ère connexion)
function EcranPseudo({ usernameInput, setUsernameInput, usernameError, onConfirmer, onQuitter }) {
  return (
    <div style={{ minHeight: "100vh", background: "var(--bg)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", color: "var(--text)", padding: "20px" }}>
      <span style={{ marginBottom: "6px" }}><Logo hauteur={32} /></span>
      <p style={{ color: "var(--text-3)", marginBottom: "32px", fontSize: "var(--t-sm)" }}>Dernière étape ✨</p>
      <form onSubmit={e => { e.preventDefault(); onConfirmer(); }} style={{
        background: "var(--surface)", borderRadius: "var(--r-lg)", padding: "28px 24px",
        width: "100%", maxWidth: "340px", display: "flex", flexDirection: "column", gap: "16px",
        boxShadow: "var(--shadow-md)", border: "1px solid var(--border)",
      }}>
        <h2 style={{ margin: 0, fontSize: "var(--t-lg)", color: "var(--text)" }}>Choisis ton pseudo</h2>
        <p style={{ margin: 0, color: "var(--text-3)", fontSize: "var(--t-sm)", lineHeight: 1.6 }}>
          Tes amis l'utiliseront pour t'ajouter et comparer vos listes de films.
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <label htmlFor="username-input" style={{ fontSize: "var(--t-sm)", color: "var(--text-3)" }}>Ton pseudo</label>
          <input
            id="username-input"
            type="text"
            placeholder="ex: cinemafan42"
            value={usernameInput}
            onChange={e => setUsernameInput(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="username"
            style={inputStyle}
          />
        </div>
        {usernameError && (
          <p role="alert" style={{ color: "var(--red-txt)", fontSize: "var(--t-sm)", margin: 0 }}>{usernameError}</p>
        )}
        <button type="submit" style={{
          background: "var(--green)", color: "white", border: "none",
          borderRadius: "var(--r-pill)", padding: "14px", fontSize: "var(--t-md)",
          fontWeight: "700", cursor: "pointer", boxShadow: "0 4px 14px rgba(34,197,94,0.35)",
        }}>Confirmer</button>
        <button type="button" className="suivi-btn" onClick={onQuitter}>Utiliser un autre compte</button>
      </form>
    </div>
  );
}

// ─── Styles partagés ──────────────────────────────────────────────────────────

const inputStyle = {
  background: "var(--input-bg)", border: "1px solid var(--input-border)",
  borderRadius: "var(--r-sm)", padding: "13px 14px",
  color: "var(--text)", fontSize: "var(--t-md)", outline: "none",
};

export default App;
