/* Vue Journal : statistiques puis ce qui a été vu, jour par jour. */

import { useEffect, useMemo, useState } from "react";
import { bilanAnnee, dessinerBilan } from "./bilan";
import FicheFilm from "./FicheFilm";
import { simplifier, typeDe } from "./filtres";
import { IconeRecherche } from "./Icones";
import { anneesDe, formaterTemps, parJour, statistiques, titresAMesurer, visionnages } from "./journalDonnees";
import { partagerFichier } from "./partagerFichier";
import { useMetaListes } from "./metaListes";
import { useSuiviContexte } from "./suiviDonnees";

const TYPES = [{ cle: "tout", libelle: "Tous" }, { cle: "movie", libelle: "Films" }, { cle: "tv", libelle: "Séries" }];
const PAS = 30; // jours affichés à la fois
const pluriel = (n, mot) => `${n.toLocaleString("fr-FR")} ${mot}${n > 1 ? "s" : ""}`;
const nomMois = (cle, format) => new Date(Number(cle.slice(0, 4)), Number(cle.slice(5, 7)) - 1, 1).toLocaleDateString("fr-FR", format);

export default function Journal({ listes, genres, retourEnfantRef }) {
  const { entrees } = useSuiviContexte();
  const vues = useMemo(() => visionnages(listes, entrees), [listes, entrees]);
  const annees = useMemo(() => anneesDe(vues), [vues]);
  const [choix, setChoix] = useState(undefined); // undefined : année la plus récente
  const annee = choix === undefined ? annees[0] ?? null : choix;
  const [nbJours, setNbJours] = useState(PAS);
  const [detail, setDetail] = useState(null);
  const [type, setType] = useState("tout");
  const [recherche, setRecherche] = useState("");

  const aMesurer = useMemo(() => titresAMesurer(listes, entrees), [listes, entrees]);
  const { metas, etat, reessayer } = useMetaListes(aMesurer, true);
  const stats = useMemo(() => statistiques(vues, listes, entrees, metas, annee), [vues, listes, entrees, metas, annee]);
  const jours = useMemo(() => {
    const cherche = simplifier(recherche);
    return parJour(vues.filter(v => (!annee || v.date.startsWith(`${annee}-`))
      && (type === "tout" || typeDe(v.film) === type) && simplifier(v.film.title).includes(cherche)));
  }, [vues, annee, type, recherche]);

  if (aMesurer.length === 0) return (
    <div className="suivi-vide">
      <p style={{ fontSize: "var(--t-lg)", fontWeight: "800" }}>Ton journal est vide</p>
      <p>Coche un épisode ou range un film dans Déjà vu : il apparaîtra ici avec sa date et ton temps passé.</p>
    </div>
  );

  let moisCourant = "";
  return (
    <div style={{ width: "100%" }}>
      <FicheFilm film={detail} suiviEpisodes onClose={() => setDetail(null)} retourEnfantRef={retourEnfantRef} />

      <div role="group" aria-label="Période" className="periodes">
        {[null, ...annees].map(a => (
          <button key={a ?? "tout"} type="button" className="suivi-btn" aria-pressed={annee === a} onClick={() => { setChoix(a); setNbJours(PAS); }}>{a ?? "Tout"}</button>
        ))}
      </div>

      <section aria-label="Statistiques" className="stats">
        <p className="stats-temps">{formaterTemps(stats.total.minutes)}</p>
        <p>{pluriel(stats.total.films, "film")} · {pluriel(stats.total.episodes, "épisode")}</p>
        {etat.enCours
          ? <p role="status" className="suivi-note">Lecture des durées, {etat.fait} sur {etat.total}…</p>
          : etat.echecs > 0
            ? <button type="button" className="suivi-btn" onClick={reessayer}>Relire les durées manquantes</button>
            : stats.total.inconnus > 0 && <p className="suivi-note">Durée inconnue pour {pluriel(stats.total.inconnus, "titre")}, non compté{stats.total.inconnus > 1 ? "s" : ""}.</p>}
        {stats.colonnes.some(c => c.minutes > 0) && <Barres key={annee ?? "tout"} colonnes={stats.colonnes} parMois={Boolean(annee)} />}
        {!annee && <p className="suivi-note">Les films de Déjà vu sans date comptent dans le total. Une série compte par épisodes cochés.</p>}
      </section>

      {annee && !etat.enCours && <Bilan key={annee} calculer={() => bilanAnnee(vues, metas, genres, annee)} annee={annee} />}

      {vues.length > 0 && (
        <>
          <label className="filtre-nom">
            <IconeRecherche taille={17} />
            <input type="search" enterKeyHint="search" value={recherche} onChange={e => { setRecherche(e.target.value); setNbJours(PAS); }} placeholder="Chercher dans le journal" aria-label="Chercher dans le journal" />
          </label>
          <div role="group" aria-label="Filtrer le journal" className="puces">
            {TYPES.map(t => <button key={t.cle} type="button" className="puce puce--pleine" aria-pressed={type === t.cle} onClick={() => { setType(t.cle); setNbJours(PAS); }}>{t.libelle}</button>)}
          </div>
        </>
      )}

      {jours.slice(0, nbJours).map(({ date, lignes }) => {
        const mois = nomMois(date, { month: "long", year: "numeric" });
        const nouveau = mois !== moisCourant;
        moisCourant = mois;
        const [a, m, j] = date.split("-").map(Number);
        return (
          <div key={date}>
            {nouveau && <h2 className="suivi-titre journal-mois">{mois}</h2>}
            {lignes.map((l, i) => (
              <button key={l.id} type="button" className="journal-ligne" onClick={() => setDetail(l.film)}
                aria-label={`${l.film.title}, ${l.texte}, ${new Date(a, m - 1, j).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}`}>
                <span className="journal-jour">{i === 0 && <><strong>{j}</strong><small>{new Date(a, m - 1, j).toLocaleDateString("fr-FR", { weekday: "short" })}</small></>}</span>
                {l.film.poster_path
                  ? <img src={`https://image.tmdb.org/t/p/w92${l.film.poster_path}`} alt="" loading="lazy" decoding="async" />
                  : <span className="journal-sans-affiche">{typeDe(l.film) === "tv" ? "📺" : "🎬"}</span>}
                <span className="suivi-carte-texte"><strong>{l.film.title}</strong><small>{l.texte}</small></span>
              </button>
            ))}
          </div>
        );
      })}
      {jours.length > nbJours && <button type="button" className="suivi-btn" style={{ width: "100%", marginTop: "12px" }} onClick={() => setNbJours(n => n + PAS)}>Voir plus</button>}
      {jours.length === 0 && <p className="suivi-note">{recherche || type !== "tout" ? "Rien dans le journal pour cette recherche." : "Aucun visionnage daté pour l'instant."}</p>}
    </div>
  );
}

/* L'image est montrée avant d'être partagée : rien ne part sans un second appui. */
function Bilan({ calculer, annee }) {
  const [etat, setEtat] = useState("ferme"); // ferme | dessin | pret | erreur
  const [image, setImage] = useState(null);
  const url = useMemo(() => (image ? URL.createObjectURL(image) : null), [image]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  async function ouvrir() {
    setEtat("dessin");
    try { setImage(await dessinerBilan(calculer())); setEtat("pret"); } catch (e) { console.error("Bilan :", e); setEtat("erreur"); }
  }
  async function partager() {
    try { await partagerFichier(`swochi-${annee}.jpg`, image, { menu: true }); } catch (e) { console.error("Partage du bilan :", e); setEtat("erreur"); }
  }

  if (etat !== "pret") return (
    <div className="bilan">
      <button type="button" className="suivi-btn" disabled={etat === "dessin"} onClick={ouvrir}>{etat === "dessin" ? "Préparation…" : `Voir mon bilan ${annee}`}</button>
      {etat === "erreur" && <p role="alert">Le bilan n'a pas pu être préparé. Réessaie.</p>}
    </div>
  );
  return (
    <div className="bilan">
      <img src={url} alt={`Mon bilan ${annee}`} />
      <div className="donnees-actions">
        <button type="button" className="suivi-btn suivi-btn--plein" onClick={partager}>Partager l'image</button>
        <button type="button" className="suivi-btn" onClick={() => setEtat("ferme")}>Fermer</button>
      </div>
    </div>
  );
}

/* Une seule mesure (le temps), donc une seule couleur ; le détail suit la barre choisie. */
function Barres({ colonnes, parMois }) {
  const max = Math.max(...colonnes.map(c => c.minutes));
  const [choisie, setChoisie] = useState(() => colonnes.reduce((r, c) => (c.minutes > 0 ? c.cle : r), ""));
  const c = colonnes.find(x => x.cle === choisie) || colonnes[colonnes.length - 1];
  const nom = (cle, court) => (parMois ? nomMois(cle, { month: court ? "narrow" : "long" }) : cle);
  return (
    <div>
      <div role="group" aria-label={parMois ? "Temps par mois" : "Temps par année"} className="barres">
        {colonnes.map(x => (
          <button key={x.cle} type="button" aria-pressed={x.cle === c.cle} onClick={() => setChoisie(x.cle)}
            aria-label={`${nom(x.cle)} : ${formaterTemps(x.minutes)}`}>
            <span className="barre-zone"><span style={{ height: x.minutes ? `max(3px, ${(x.minutes / max) * 100}%)` : 0 }} /></span>
            <small>{parMois || colonnes.length <= 8 ? nom(x.cle, true) : `${x.cle.slice(2)}`}</small>
          </button>
        ))}
      </div>
      <p aria-live="polite" className="barres-detail"><strong>{nom(c.cle)} : {formaterTemps(c.minutes)}</strong><br />{pluriel(c.films, "film")} · {pluriel(c.episodes, "épisode")}</p>
    </div>
  );
}
