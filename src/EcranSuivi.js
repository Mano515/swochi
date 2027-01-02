/* Écran Suivi : séries à reprendre, calendrier des sorties, journal. */

import { useEffect, useMemo, useRef, useState } from "react";
import FicheFilm from "./FicheFilm";
import { chargerDetailsMedia } from "./detailsMedia";
import Calendrier from "./EcranCalendrier";
import Journal from "./EcranJournal";
import { cleMedia, typeDe } from "./filtres";
import { IconeCoche } from "./Icones";
import { vibrer } from "./native";
import { creerFile } from "./file";
import { useNouvellesSaisons } from "./nouvellesSaisons";
import { chargerSaison, etatSerie, formaterJour, jourLocal, useJour, useSuiviContexte } from "./suiviDonnees";

const enFile = creerFile(4); // quatre séries interrogées à la fois

const SECTIONS = [
  { statut: "a_regarder", titre: "À regarder" },
  { statut: "a_jour",     titre: "À jour" },
  { statut: "terminee",   titre: "Terminées" },
  { statut: "erreur",     titre: "Informations indisponibles" },
];

const ARRETS = [
  { etat: "pause",   titre: "En pause" },
  { etat: "abandon", titre: "Abandonnées" },
];

const VUES = [
  { cle: "reprendre",  libelle: "À reprendre" },
  { cle: "calendrier", libelle: "Calendrier" },
  { cle: "journal",    libelle: "Journal" },
];

export default function Suivi({ vue, onVue, listes, genres, onRanger, onReprendre, onRechercher, onDecouvrir, retourEnfantRef }) {
  const jour = useJour(); // passé minuit, « Aujourd'hui » et « à regarder » changent
  return (
    <div style={{ width: "100%" }}>
      <div role="group" aria-label="Vues du suivi" className="segments">
        {VUES.map(v => (
          <button key={v.cle} type="button" aria-pressed={vue === v.cle} onClick={() => onVue(v.cle)}>{v.libelle}</button>
        ))}
      </div>
      {vue === "calendrier"
        ? <Calendrier key={jour} listes={listes} onRechercher={onRechercher} retourEnfantRef={retourEnfantRef} />
        : vue === "journal"
        ? <Journal listes={listes} genres={genres} retourEnfantRef={retourEnfantRef} />
        : <AReprendre jour={jour} series={listes.enCours} vues={listes.dejavu} onRanger={onRanger} onReprendre={onReprendre} onRechercher={onRechercher} onDecouvrir={onDecouvrir} retourEnfantRef={retourEnfantRef} />}
    </div>
  );
}

function AReprendre({ jour, series, vues, onRanger, onReprendre, onRechercher, onDecouvrir, retourEnfantRef }) {
  const suivi = useSuiviContexte();
  const [etats, setEtats] = useState({});
  const [detailCle, setDetailCle] = useState(null);
  const [annulable, setAnnulable] = useState(null);
  const [essai, setEssai] = useState(0);
  const verrous = useRef({});
  const minuteur = useRef(null);

  const toutes = useMemo(() => series.filter(s => typeDe(s) === "tv"), [series]);
  const arretees = toutes.filter(s => suivi.entrees[cleMedia(s)]?.etat);
  const enCours = toutes.filter(s => !suivi.entrees[cleMedia(s)]?.etat);
  const cles = enCours.map(cleMedia).join(",");
  const seriesVues = useMemo(() => (vues || []).filter(s => typeDe(s) === "tv"), [vues]);
  const { nouvelles, ecarter } = useNouvellesSaisons(seriesVues, suivi.entrees);

  // Seule la série dont les épisodes ont changé est recalculée.
  const calculs = useRef({});
  const parti = useRef(false);
  useEffect(() => { parti.current = false; return () => { parti.current = true; }; }, []);
  useEffect(() => {
    for (const s of enCours) {
      const cle = cleMedia(s), episodes = suivi.entrees[cle]?.vus, avant = calculs.current[cle];
      if (avant && avant.episodes === episodes && avant.jour === jour && avant.essai === essai) continue;
      const ceci = calculs.current[cle] = { episodes, jour, essai };
      enFile(async () => {
        if (parti.current || calculs.current[cle] !== ceci) return;
        const etat = await chargerDetailsMedia(s).then(d => etatSerie(s.id, d, episodes)).catch(() => ({ statut: "erreur" }));
        if (!parti.current && calculs.current[cle] === ceci) setEtats(p => ({ ...p, [cle]: etat }));
      });
    }
  }, [cles, suivi.entrees, essai, jour]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Série de Déjà vu sans épisode coché : ce qui précède la nouvelle saison est tenu pour vu. */
  async function reprendre(serie, saison) {
    vibrer("leger");
    try {
      if (!Object.keys(suivi.entrees[cleMedia(serie)]?.vus || {}).length) {
        const { saisonsListe } = await chargerDetailsMedia(serie);
        const avant = await Promise.all((saisonsListe || []).filter(s => s.numero > 0 && s.numero < saison).map(s => chargerSaison(serie.id, s.numero)));
        if (avant.length) suivi.marquer(serie, avant.flat(), "");
      }
      onReprendre(serie);
    } catch (e) {
      console.error("Reprise d'une série :", e);
      onReprendre(serie);
    }
  }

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

  const detail = [...toutes, ...seriesVues].find(s => cleMedia(s) === detailCle) || null;
  const recence = s => suivi.entrees[cleMedia(s)]?.maj || 0;
  const triees = [...enCours].reverse().sort((a, b) => recence(b) - recence(a));
  const enAttente = enCours.some(s => !etats[cleMedia(s)]);

  if (toutes.length === 0 && nouvelles.length === 0) return (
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

      {nouvelles.length > 0 && (
        <section aria-label="Nouvelles saisons" style={{ marginBottom: "26px" }}>
          <h2 className="suivi-titre">Nouvelles saisons</h2>
          {nouvelles.map(({ serie, saison }) => (
            <div key={cleMedia(serie)} className="suivi-carte">
              <CorpsCarte serie={serie} onOuvrir={() => setDetailCle(cleMedia(serie))}>
                <small>La saison {saison} est sortie</small>
              </CorpsCarte>
              <div className="suivi-actions" style={{ margin: 0 }}>
                <button type="button" className="suivi-btn suivi-btn--plein" onClick={() => reprendre(serie, saison)}>Reprendre</button>
                <button type="button" className="suivi-btn" aria-label={`Pas maintenant : ${serie.title}`} onClick={() => ecarter(serie)}>Pas maintenant</button>
              </div>
            </div>
          ))}
        </section>
      )}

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
                  <CorpsCarte serie={serie} onOuvrir={() => setDetailCle(cle)}>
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
                  </CorpsCarte>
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

      {ARRETS.map(({ etat, titre }) => {
        const liste = arretees.filter(s => suivi.entrees[cleMedia(s)].etat === etat);
        if (!liste.length) return null;
        return (
          <details key={etat} className="suivi-arretees">
            <summary>{titre} ({liste.length})</summary>
            {liste.map(serie => (
              <div key={cleMedia(serie)} className="suivi-carte">
                <CorpsCarte serie={serie} onOuvrir={() => setDetailCle(cleMedia(serie))} />
                <button type="button" className="suivi-btn" onClick={() => { vibrer("leger"); suivi.changerEtat(serie, ""); }}>Reprendre</button>
              </div>
            ))}
          </details>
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

function CorpsCarte({ serie, onOuvrir, children }) {
  return (
    <button type="button" className="suivi-carte-corps" aria-label={`Ouvrir ${serie.title}`} onClick={onOuvrir}>
      {serie.poster_path
        ? <img src={`https://image.tmdb.org/t/p/w185${serie.poster_path}`} alt="" loading="lazy" decoding="async" />
        : <span className="suivi-carte-sans-affiche">📺</span>}
      <span className="suivi-carte-texte"><strong>{serie.title}</strong>{children}</span>
    </button>
  );
}
