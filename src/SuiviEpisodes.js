/* Épisodes cochables d'une série, affichés dans FicheFilm. */

import { useEffect, useState } from "react";
import { cleMedia } from "./filtres";
import { IconeCoche, IconeFleche } from "./Icones";
import { vibrer } from "./native";
import {
  chargerSaison, estDiffuse, estVu, formaterJour, jourLocal, nbVusSaison, plusAvance, useSuiviContexte,
} from "./suiviDonnees";

/** Date modifiable : le champ natif couvre le libellé, donc l'appui ouvre le calendrier du téléphone. */
export function ChampDate({ valeur, onChange, etiquette, vide = "Ajouter la date" }) {
  return (
    <span className="champ-date">
      <span aria-hidden="true">{valeur ? formaterJour(valeur) : vide}</span>
      <input
        type="date"
        aria-label={etiquette}
        value={valeur || ""}
        max={jourLocal()}
        onClick={e => { try { e.currentTarget.showPicker?.(); } catch { /* déjà ouvert */ } }}
        onChange={e => onChange(e.target.value)}
      />
    </span>
  );
}

export default function SuiviEpisodes({ serie, details }) {
  const suivi = useSuiviContexte();
  const vus = suivi?.entrees[cleMedia(serie)]?.vus;
  const saisons = (details.saisonsListe || []).filter(s => s.nbEpisodes > 0);

  // La saison à reprendre est ouverte d'office.
  const [ouverte, setOuverte] = useState(() =>
    plusAvance(vus)?.saison ?? saisons.find(s => s.numero > 0)?.numero ?? null);
  const [episodes, setEpisodes] = useState({});
  const [erreur, setErreur] = useState(false);
  const [essai, setEssai] = useState(0);
  const [propose, setPropose] = useState(null);   // épisode coché alors que d'autres le précèdent
  const [occupe, setOccupe] = useState(false);

  useEffect(() => {
    if (ouverte === null) return undefined;
    let annule = false;
    setErreur(false);
    chargerSaison(serie.id, ouverte)
      .then(eps => { if (!annule) setEpisodes(p => ({ ...p, [ouverte]: eps })); })
      .catch(() => { if (!annule) setErreur(true); });
    return () => { annule = true; };
  }, [serie.id, ouverte, essai]);

  if (!suivi || saisons.length === 0) return null;

  const diffuses = eps => eps.filter(e => estDiffuse(e, details.dernierDiffuse));

  function nbAvant(ep) {
    if (ep.saison === 0) return 0;
    const memeSaison = (episodes[ep.saison] || [])
      .filter(e => e.episode < ep.episode && !estVu(vus, e.saison, e.episode)).length;
    return saisons
      .filter(s => s.numero > 0 && s.numero < ep.saison)
      .reduce((n, s) => n + Math.max(0, s.nbEpisodes - nbVusSaison(vus, s.numero)), memeSaison);
  }

  function basculer(ep) {
    vibrer("leger");
    if (estVu(vus, ep.saison, ep.episode)) {
      suivi.demarquer(serie, [ep]);
      setPropose(null);
      return;
    }
    suivi.marquer(serie, [ep], jourLocal());
    const n = nbAvant(ep);
    setPropose(n > 0 ? { ep, n } : null);
  }

  async function marquerAvant() {
    const { ep } = propose;
    setOccupe(true);
    try {
      const listes = await Promise.all(
        saisons.filter(s => s.numero > 0 && s.numero <= ep.saison).map(s => chargerSaison(serie.id, s.numero)));
      suivi.marquer(serie, diffuses(listes.flat())
        .filter(e => e.saison < ep.saison || e.episode < ep.episode), "");
      setPropose(null);
    } catch {
      setErreur(true);
    }
    setOccupe(false);
  }

  return (
    <section aria-label="Épisodes" style={{ marginBottom: "24px" }}>
      <p style={{ margin: "0 0 8px", fontSize: "var(--t-xs)", fontWeight: "700", letterSpacing: "0.8px", color: "var(--text-3)" }}>ÉPISODES</p>

      {propose && (
        <div role="status" className="suivi-propose">
          <p>{propose.n > 1 ? `Marquer aussi les ${propose.n} épisodes précédents\u00a0?` : "Marquer aussi l'épisode précédent\u00a0?"}</p>
          <div>
            <button type="button" className="suivi-btn suivi-btn--plein" disabled={occupe} onClick={marquerAvant}>Oui, déjà vus</button>
            <button type="button" className="suivi-btn" onClick={() => setPropose(null)}>Non</button>
          </div>
        </div>
      )}

      {saisons.map(s => {
        const estOuverte = ouverte === s.numero;
        const eps = episodes[s.numero];
        const nbVus = nbVusSaison(vus, s.numero);
        const aCocher = eps ? diffuses(eps).filter(e => !estVu(vus, e.saison, e.episode)) : [];
        return (
          <div key={s.numero} className="suivi-saison">
            <button type="button" aria-expanded={estOuverte} className="suivi-saison-tete"
              onClick={() => setOuverte(estOuverte ? null : s.numero)}>
              <span style={{ flex: 1, minWidth: 0 }}>{s.nom}</span>
              <span style={{ color: nbVus >= s.nbEpisodes ? "var(--green-txt)" : "var(--text-2)" }}>{nbVus}/{s.nbEpisodes}</span>
              <IconeFleche vers={estOuverte ? "haut" : "bas"} taille={16} />
            </button>

            {estOuverte && !eps && !erreur && <p role="status" className="suivi-note">Chargement des épisodes…</p>}
            {estOuverte && erreur && (
              <div className="suivi-note">
                Épisodes indisponibles.{" "}
                <button type="button" className="suivi-btn" onClick={() => setEssai(n => n + 1)}>Réessayer</button>
              </div>
            )}
            {estOuverte && eps && (
              <>
                {aCocher.length > 1 && (
                  <button type="button" className="suivi-btn" style={{ margin: "4px 0 8px" }}
                    onClick={() => { vibrer("leger"); suivi.marquer(serie, aCocher, ""); setPropose(null); }}>
                    Tout marquer vu ({aCocher.length})
                  </button>
                )}
                {eps.map(ep => {
                  const vu = estVu(vus, ep.saison, ep.episode);
                  const sorti = estDiffuse(ep, details.dernierDiffuse);
                  return (
                    <div key={ep.episode} className="suivi-episode">
                      <button type="button" role="checkbox" aria-checked={vu} disabled={!sorti && !vu}
                        aria-label={`Épisode ${ep.episode} : ${ep.nom}`}
                        className="suivi-episode-coche" onClick={() => basculer(ep)}>
                        <span className={`suivi-case${vu ? " suivi-case--vue" : ""}`}>{vu && <IconeCoche taille={16} />}</span>
                        <span style={{ minWidth: 0 }}>
                          <strong>{ep.episode}.</strong> {ep.nom}
                          {!sorti && <small>{ep.date ? `Sort le ${formaterJour(ep.date)}` : "Date de sortie inconnue"}</small>}
                        </span>
                      </button>
                      {vu && (
                        <ChampDate
                          valeur={vus[ep.saison][ep.episode]}
                          etiquette={`Date de visionnage de l'épisode ${ep.episode}`}
                          onChange={d => suivi.daterEpisode(serie, ep.saison, ep.episode, d)}
                        />
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
