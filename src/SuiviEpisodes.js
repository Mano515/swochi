/* Épisodes cochables d'une série, affichés dans FicheFilm. */

import { useEffect, useState } from "react";
import { ChoixAvis, EMOJI_AVIS } from "./avis";
import { cleMedia } from "./filtres";
import { IconeCoche, IconeCroix, IconeFleche } from "./Icones";
import { vibrer } from "./native";
import {
  chargerSaison, estDiffuse, estVu, formaterJour, jourLocal, nbVusSaison, plusAvance, useSuiviContexte,
} from "./suiviDonnees";

const ETATS = [
  { cle: "",        libelle: "Je la suis" },
  { cle: "pause",   libelle: "En pause" },
  { cle: "abandon", libelle: "Abandonnée" },
];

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

/** Visionnages suivants : une ligne par date, et un bouton pour aujourd'hui. */
export function Revisionnages({ dates = [], vuLe, quoi, onChange }) {
  return (
    <>
      {dates.map((d, i) => (
        <div key={d} className="suivi-date">
          <span>Revu le</span>
          <ChampDate valeur={d} etiquette={`Date de revisionnage de ${quoi}`} onChange={x => onChange(x ? dates.map((y, j) => (j === i ? x : y)) : dates.filter((_, j) => j !== i))} />
          <button type="button" className="suivi-retirer" aria-label={`Retirer le revisionnage du ${formaterJour(d)}`} onClick={() => onChange(dates.filter((_, j) => j !== i))}><IconeCroix taille={14} /></button>
        </div>
      ))}
      {vuLe !== jourLocal() && !dates.includes(jourLocal()) && (
        <button type="button" className="suivi-btn" onClick={() => { vibrer("leger"); onChange([...dates, jourLocal()]); }}>Revu aujourd'hui</button>
      )}
    </>
  );
}

export default function SuiviEpisodes({ serie, details, listes: ranges }) {
  const suivi = useSuiviContexte();
  const entree = suivi?.entrees[cleMedia(serie)];
  const vus = entree?.vus;
  const saisons = (details.saisonsListe || []).filter(s => s.nbEpisodes > 0);

  // La saison à reprendre est ouverte d'office.
  const [ouverte, setOuverte] = useState(() =>
    plusAvance(vus)?.saison ?? saisons.find(s => s.numero > 0)?.numero ?? null);
  const [episodes, setEpisodes] = useState({});
  const [erreur, setErreur] = useState(false);
  const [essai, setEssai] = useState(0);
  const [propose, setPropose] = useState(null);   // épisode coché alors que d'autres le précèdent
  const [occupe, setOccupe] = useState(false);
  const [saisonRevue, setSaisonRevue] = useState(null);
  const [detail, setDetail] = useState(null);     // « 2:5 » pour un épisode, « 2:s » pour la saison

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

  const basculerDetail = cle => { setSaisonRevue(null); setDetail(d => (d === cle ? null : cle)); };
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

  /** Toute une saison sans l'ouvrir ; l'annulation est proposée par l'application. */
  async function marquerSaison(numero) {
    vibrer("leger");
    setOccupe(true);
    try {
      const eps = diffuses(await chargerSaison(serie.id, numero));
      if (eps.length) suivi.marquer(serie, eps, "");
      setPropose(null);
    } catch {
      setOuverte(numero); // l'erreur et « Réessayer » s'affichent dans la saison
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

      {ranges?.enCours.some(s => cleMedia(s) === cleMedia(serie)) && (
        <div role="group" aria-label="Où en est cette série" className="segments segments--discret" style={{ marginBottom: "8px" }}>
          {ETATS.map(e => (
            <button key={e.cle} type="button" aria-pressed={(entree?.etat || "") === e.cle} onClick={() => { vibrer("leger"); suivi.changerEtat(serie, e.cle); }}>{e.libelle}</button>
          ))}
        </div>
      )}

      {saisons.map(s => {
        const estOuverte = ouverte === s.numero;
        const eps = episodes[s.numero];
        const nbVus = nbVusSaison(vus, s.numero);
        const aCocher = eps ? diffuses(eps).filter(e => !estVu(vus, e.saison, e.episode)) : [];
        return (
          <div key={s.numero} className="suivi-saison">
            <div className="suivi-saison-ligne">
            <button type="button" aria-expanded={estOuverte} className="suivi-saison-tete"
              onClick={() => setOuverte(estOuverte ? null : s.numero)}>
              <span style={{ flex: 1, minWidth: 0 }}>{s.nom}</span>
              <span style={{ color: nbVus >= s.nbEpisodes ? "var(--green-txt)" : "var(--text-2)" }}>{nbVus}/{s.nbEpisodes}</span>
              <IconeFleche vers={estOuverte ? "haut" : "bas"} taille={16} />
            </button>
            {nbVus < s.nbEpisodes && (!eps || aCocher.length > 0) && (
              <button type="button" className="suivi-saison-cocher" disabled={occupe} aria-label={`Marquer vus les épisodes sortis : ${s.nom}`} onClick={() => marquerSaison(s.numero)}>
                <IconeCoche taille={18} />
              </button>
            )}
            </div>

            {estOuverte && !eps && !erreur && <p role="status" className="suivi-note">Chargement des épisodes…</p>}
            {estOuverte && erreur && (
              <div className="suivi-note">
                Épisodes indisponibles.{" "}
                <button type="button" className="suivi-btn" onClick={() => setEssai(n => n + 1)}>Réessayer</button>
              </div>
            )}
            {estOuverte && eps && (
              <>
                <div className="suivi-actions">
                  {aCocher.length > 1 && (
                    <button type="button" className="suivi-btn"
                      onClick={() => { vibrer("leger"); suivi.marquer(serie, aCocher, ""); setPropose(null); }}>
                      Tout marquer vu ({aCocher.length})
                    </button>
                  )}
                  {nbVus > 0 && (
                    <button type="button" className="suivi-btn" aria-expanded={detail === `${s.numero}:s`} onClick={() => basculerDetail(`${s.numero}:s`)}>
                      {entree.notes?.[s.numero]?.s ? `${EMOJI_AVIS[entree.notes[s.numero].s]} Mon avis` : "Donner mon avis"}
                    </button>
                  )}
                </div>
                {nbVus > 0 && detail === `${s.numero}:s` && (
                  <div className="suivi-detail">
                    <ChoixAvis valeur={entree.notes?.[s.numero]?.s} etiquette={`Avis sur ${s.nom}`} onChange={a => suivi.noter(serie, s.numero, "s", a)} />
                    {saisonRevue === s.numero
                      ? <p role="status">Revisionnage du jour ajouté à cette saison.</p>
                      : <button type="button" className="suivi-btn" onClick={() => { vibrer("leger"); suivi.revoirSaison(serie, s.numero, jourLocal()); setSaisonRevue(s.numero); }}>J'ai revu cette saison</button>}
                  </div>
                )}
                {eps.map(ep => {
                  const vu = estVu(vus, ep.saison, ep.episode);
                  const sorti = estDiffuse(ep, details.dernierDiffuse);
                  const note = entree?.notes?.[ep.saison]?.[ep.episode];
                  const revus = entree?.revus?.[ep.saison]?.[ep.episode];
                  const cleEp = `${ep.saison}:${ep.episode}`;
                  return (
                    <div key={ep.episode}>
                    <div className="suivi-episode">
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
                        <button type="button" className="suivi-infos" aria-expanded={detail === cleEp}
                          aria-label={`Date et avis de l'épisode ${ep.episode}`} onClick={() => basculerDetail(cleEp)}>
                          {note && <span aria-hidden="true">{EMOJI_AVIS[note]}</span>}
                          {revus && <span>×{revus.length + 1}</span>}
                          <span>{formaterJour(vus[ep.saison][ep.episode]) || (!note && "Détails")}</span>
                          <IconeFleche vers={detail === cleEp ? "haut" : "bas"} taille={13} />
                        </button>
                      )}
                    </div>
                    {vu && detail === cleEp && (
                      <div className="suivi-detail">
                        <ChoixAvis valeur={note} etiquette={`Avis sur l'épisode ${ep.episode}`} onChange={a => suivi.noter(serie, ep.saison, ep.episode, a)} />
                        <div className="suivi-date">
                          <span>Vu le</span>
                          <ChampDate
                            valeur={vus[ep.saison][ep.episode]}
                            etiquette={`Date de visionnage de l'épisode ${ep.episode}`}
                            onChange={d => suivi.daterEpisode(serie, ep.saison, ep.episode, d)}
                          />
                        </div>
                        <Revisionnages dates={revus} vuLe={vus[ep.saison][ep.episode]} quoi={`l'épisode ${ep.episode}`} onChange={d => suivi.changerRevus(serie, ep.saison, ep.episode, d)} />
                      </div>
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
