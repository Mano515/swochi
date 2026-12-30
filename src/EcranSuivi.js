/* Écran Suivi : séries à reprendre, calendrier des sorties, journal. */

import { useEffect, useRef, useState } from "react";
import FicheFilm, { chargerDetailsMedia } from "./FicheFilm";
import Calendrier from "./EcranCalendrier";
import Journal from "./EcranJournal";
import { cleMedia, typeDe } from "./filtres";
import { IconeCoche } from "./Icones";
import { vibrer } from "./native";
import { etatSerie, formaterJour, jourLocal, useSuiviContexte } from "./suiviDonnees";

const SECTIONS = [
  { statut: "a_regarder", titre: "À regarder" },
  { statut: "a_jour",     titre: "À jour" },
  { statut: "terminee",   titre: "Terminées" },
  { statut: "erreur",     titre: "Informations indisponibles" },
];

const VUES = [
  { cle: "reprendre",  libelle: "À reprendre" },
  { cle: "calendrier", libelle: "Calendrier" },
  { cle: "journal",    libelle: "Journal" },
];

export default function Suivi({ vue, onVue, listes, genres, onRanger, onRechercher, onDecouvrir, retourEnfantRef }) {
  return (
    <div style={{ width: "100%" }}>
      <div role="group" aria-label="Vues du suivi" className="segments">
        {VUES.map(v => (
          <button key={v.cle} type="button" aria-pressed={vue === v.cle} onClick={() => onVue(v.cle)}>{v.libelle}</button>
        ))}
      </div>
      {vue === "calendrier"
        ? <Calendrier listes={listes} onRechercher={onRechercher} retourEnfantRef={retourEnfantRef} />
        : vue === "journal"
        ? <Journal listes={listes} genres={genres} retourEnfantRef={retourEnfantRef} />
        : <AReprendre series={listes.enCours} onRanger={onRanger} onRechercher={onRechercher} onDecouvrir={onDecouvrir} retourEnfantRef={retourEnfantRef} />}
    </div>
  );
}

function AReprendre({ series, onRanger, onRechercher, onDecouvrir, retourEnfantRef }) {
  const suivi = useSuiviContexte();
  const [etats, setEtats] = useState({});
  const [detailCle, setDetailCle] = useState(null);
  const [annulable, setAnnulable] = useState(null);
  const [essai, setEssai] = useState(0);
  const verrous = useRef({});
  const minuteur = useRef(null);

  const enCours = series.filter(s => typeDe(s) === "tv");
  const cles = enCours.map(cleMedia).join(",");

  useEffect(() => {
    let annule = false;
    enCours.forEach(async s => {
      const cle = cleMedia(s);
      let etat;
      try {
        etat = await etatSerie(s.id, await chargerDetailsMedia(s), suivi.entrees[cle]?.vus);
      } catch {
        etat = { statut: "erreur" };
      }
      if (!annule) setEtats(p => ({ ...p, [cle]: etat }));
    });
    return () => { annule = true; };
  }, [cles, suivi.entrees, essai]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => clearTimeout(minuteur.current), []);

  function cocher(serie, ep) {
    const cle = cleMedia(serie);
    // Un double appui ne doit pas cocher aussi l'épisode suivant.
    if (Date.now() - (verrous.current[cle] || 0) < 700) return;
    verrous.current[cle] = Date.now();
    vibrer("leger");
    suivi.marquer(serie, [ep], jourLocal());
    clearTimeout(minuteur.current);
    setAnnulable({ serie, ep });
    minuteur.current = setTimeout(() => setAnnulable(null), 6000);
  }

  const detail = enCours.find(s => cleMedia(s) === detailCle) || null;
  const recence = s => suivi.entrees[cleMedia(s)]?.maj || 0;
  const triees = [...enCours].reverse().sort((a, b) => recence(b) - recence(a));
  const enAttente = enCours.some(s => !etats[cleMedia(s)]);

  if (enCours.length === 0) return (
    <div className="suivi-vide">
      <p style={{ fontSize: "var(--t-lg)", fontWeight: "800" }}>Aucune série en cours</p>
      <p>Cherche une série et coche ton dernier épisode vu : elle apparaîtra ici, prête à reprendre.</p>
      <button type="button" className="suivi-btn suivi-btn--plein" onClick={onRechercher}>Chercher une série</button>
      <button type="button" className="suivi-btn" onClick={onDecouvrir}>Découvrir</button>
    </div>
  );

  return (
    <div style={{ width: "100%" }}>
      <FicheFilm film={detail} suiviEpisodes onClose={() => setDetailCle(null)} retourEnfantRef={retourEnfantRef} />

      {enCours.some(s => !Object.keys(suivi.entrees[cleMedia(s)]?.vus || {}).length) && (
        <p className="suivi-note">Tu en es plus loin dans une série ? Touche-la, puis coche ton dernier épisode vu.</p>
      )}

      {enAttente && <p role="status" className="suivi-note">Chargement de tes séries…</p>}

      {SECTIONS.map(({ statut, titre }) => {
        const liste = triees.filter(s => etats[cleMedia(s)]?.statut === statut);
        if (liste.length === 0) return null;
        return (
          <section key={statut} aria-label={titre} style={{ marginBottom: "26px" }}>
            <h2 className="suivi-titre">{titre}</h2>
            {statut === "erreur" && (
              <button type="button" className="suivi-btn" style={{ marginBottom: "10px" }} onClick={() => setEssai(n => n + 1)}>Réessayer</button>
            )}
            {liste.map(serie => {
              const cle = cleMedia(serie);
              const { episode: ep, vusSaison, totalSaison } = etats[cle];
              return (
                <div key={cle} className="suivi-carte">
                  <button type="button" className="suivi-carte-corps" aria-label={`Ouvrir ${serie.title}`} onClick={() => setDetailCle(cle)}>
                    {serie.poster_path
                      ? <img src={`https://image.tmdb.org/t/p/w185${serie.poster_path}`} alt="" loading="lazy" decoding="async" />
                      : <span className="suivi-carte-sans-affiche">📺</span>}
                    <span className="suivi-carte-texte">
                      <strong>{serie.title}</strong>
                      {statut === "a_regarder" && (
                        <>
                          <span className="suivi-carte-ep">S{ep.saison} E{ep.episode} · {ep.nom}</span>
                          <span className="suivi-jauge" aria-hidden="true"><span style={{ width: `${(vusSaison / totalSaison) * 100}%` }} /></span>
                          <small>{vusSaison} sur {totalSaison} dans la saison</small>
                        </>
                      )}
                      {statut === "a_jour" && (
                        <small>{ep?.date ? `S${ep.saison} E${ep.episode} le ${formaterJour(ep.date)}` : "Pas de nouvel épisode annoncé"}</small>
                      )}
                      {statut === "terminee" && <small>Tu as vu le dernier épisode</small>}
                    </span>
                  </button>
                  {statut === "a_regarder" && (
                    <button type="button" className="suivi-cocher" onClick={() => cocher(serie, ep)}
                      aria-label={`Marquer vu : ${serie.title}, saison ${ep.saison} épisode ${ep.episode}`}>
                      <IconeCoche taille={24} />
                    </button>
                  )}
                  {statut === "terminee" && (
                    <button type="button" className="suivi-btn" onClick={() => onRanger(serie)}>Ranger dans Déjà vu</button>
                  )}
                </div>
              );
            })}
          </section>
        );
      })}

      {annulable && (
        <div role="status" className="suivi-annuler">
          <span>{annulable.serie.title} S{annulable.ep.saison} E{annulable.ep.episode} vu</span>
          <button type="button" onClick={() => { suivi.demarquer(annulable.serie, [annulable.ep]); setAnnulable(null); }}>Annuler</button>
        </div>
      )}
    </div>
  );
}
