/* Vue Calendrier : prochains épisodes et sorties, jour par jour. */

import { useEffect, useMemo, useState } from "react";
import FicheFilm from "./FicheFilm";
import { grouperParJour, libelleJour, useCalendrier } from "./calendrierDonnees";
import { typeDe } from "./filtres";
import { activerRappels, couperRappels, programmerRappels, rappelsActifs, rappelsDisponibles } from "./notifications";
import { estVu, useSuiviContexte } from "./suiviDonnees";

const FILTRES = [
  { cle: "tout",  libelle: "Tout" },
  { cle: "tv",    libelle: "Séries" },
  { cle: "movie", libelle: "Films" },
];

export default function Calendrier({ listes, onRechercher, retourEnfantRef }) {
  const suivi = useSuiviContexte();
  const { evenements, etat, reessayer } = useCalendrier(listes);
  const [filtre, setFiltre] = useState("tout");
  const [detail, setDetail] = useState(null);

  const jours = useMemo(() => grouperParJour(evenements.filter(e =>
    (filtre === "tout" || typeDe(e.film) === filtre)
    && !(e.genre === "episode" && estVu(suivi.entrees[e.cle]?.vus, e.saison, e.episode))
  )), [evenements, filtre, suivi.entrees]);

  return (
    <div style={{ width: "100%" }}>
      <FicheFilm film={detail} suiviEpisodes={Boolean(detail) && typeDe(detail) === "tv"} onClose={() => setDetail(null)} retourEnfantRef={retourEnfantRef} />

      {rappelsDisponibles && <Rappels evenements={evenements} pret={!etat.enCours} />}

      <div role="group" aria-label="Filtrer le calendrier" className="segments segments--discret">
        {FILTRES.map(f => (
          <button key={f.cle} type="button" aria-pressed={filtre === f.cle} onClick={() => setFiltre(f.cle)}>{f.libelle}</button>
        ))}
      </div>

      {etat.enCours && (
        <div role="status" className="filtre-etat">
          <span>{etat.total ? `Lecture des dates, ${etat.fait} sur ${etat.total}…` : "Lecture des dates…"}</span>
          {etat.total > 0 && <span className="suivi-jauge" aria-hidden="true"><span style={{ width: `${(etat.fait / etat.total) * 100}%` }} /></span>}
        </div>
      )}
      {etat.echecs > 0 && (
        <div role="alert" className="filtre-etat">
          <span>{etat.echecs} titre{etat.echecs > 1 ? "s n'ont" : " n'a"} pas pu être vérifié{etat.echecs > 1 ? "s" : ""}.</span>
          <button type="button" className="suivi-btn" onClick={reessayer}>Réessayer</button>
        </div>
      )}

      {jours.map(({ date, lignes }) => (
        <section key={date} aria-label={libelleJour(date)} style={{ marginBottom: "22px" }}>
          <h2 className="suivi-titre">{libelleJour(date)}</h2>
          {lignes.map(e => (
            <button key={`${e.cle}${e.genre}${e.saison ?? ""}`} type="button" className="suivi-carte suivi-carte-corps calendrier-ligne"
              aria-label={`Ouvrir ${e.film.title}`} onClick={() => setDetail(e.film)}>
              {e.film.poster_path
                ? <img src={`https://image.tmdb.org/t/p/w185${e.film.poster_path}`} alt="" loading="lazy" decoding="async" />
                : <span className="suivi-carte-sans-affiche">{typeDe(e.film) === "tv" ? "📺" : "🎬"}</span>}
              <span className="suivi-carte-texte">
                <strong>{e.film.title}</strong>
                <span className="suivi-carte-ep">{e.texte}</span>
              </span>
            </button>
          ))}
        </section>
      ))}

      {jours.length === 0 && !etat.enCours && (
        <div className="suivi-vide">
          <p style={{ fontSize: "var(--t-lg)", fontWeight: "800" }}>Rien d'annoncé</p>
          <p>Les prochains épisodes de tes séries en cours et les sorties des films que tu veux voir apparaîtront ici.</p>
          <button type="button" className="suivi-btn suivi-btn--plein" onClick={onRechercher}>Chercher un titre</button>
        </div>
      )}
      {jours.length > 0 && <p className="suivi-note">Les épisodes sont datés du jour de diffusion dans leur pays d'origine. Pour une série à voir, seul le début de la saison s'affiche.</p>}
    </div>
  );
}

function Rappels({ evenements, pret }) {
  const suivi = useSuiviContexte();
  const [actifs, setActifs] = useState(rappelsActifs);
  const [refus, setRefus] = useState(false);
  const { entrees } = suivi;

  useEffect(() => {
    if (!actifs || !pret) return;
    programmerRappels(evenements, e => e.genre === "episode" && estVu(entrees[e.cle]?.vus, e.saison, e.episode))
      .catch(e => console.error("Rappels :", e));
  }, [actifs, pret, evenements, entrees]);

  async function basculer() {
    setRefus(false);
    if (actifs) { setActifs(false); await couperRappels(); return; }
    const accorde = await activerRappels().catch(() => false);
    setActifs(accorde);
    setRefus(!accorde);
  }

  return (
    <div className="rappels">
      <button type="button" role="switch" aria-checked={actifs} onClick={basculer}>
        <span>
          <strong>Me prévenir le jour J</strong>
          <small>Une seule notification à 10 h, les jours de sortie</small>
        </span>
        <span className="interrupteur" aria-hidden="true" />
      </button>
      {refus && <p role="alert">Android bloque les notifications de Swochi. Autorise-les dans les réglages du téléphone, puis réessaie.</p>}
    </div>
  );
}
