/* Bloc « Mes données » du profil : importer, exporter, supprimer son compte. */

import { useEffect, useRef, useState } from "react";
import { connexionParMotDePasse, supprimerCompte } from "./compte";
import AssocierTitre from "./AssocierTitre";
import { assainirListesPerso, creerSauvegarde, resoudreTitres, resumer, titresDeSauvegarde } from "./importDonnees";
import { oublierImport, ouvrirMemoireImport } from "./memoireImport";
import { lireFichiers, ouvrirFichiers } from "./lectureImport";
import { estNatif } from "./native";
import { epinglerWidget } from "./widget";
import { useListesPersoContexte } from "./listesPerso";
import { partagerFichier } from "./partagerFichier";
import Signaler from "./Signaler";
import { jourLocal, useSuiviContexte } from "./suiviDonnees";

const s = n => (n > 1 ? "s" : "");

export default function MesDonnees({ user, username, listes, onImporter }) {
  return (
    <section aria-label="Mes données" className="donnees">
      <h2 className="suivi-titre">Mes données</h2>
      <Import onImporter={onImporter} />
      <Export username={username} listes={listes} />
      {user && <Suppression user={user} username={username} />}
      {estNatif && <Widget />}
      <h2 className="suivi-titre">À propos</h2>
      <Signaler />
      <a className="donnees-lien" href="https://swochi.vercel.app/confidentialite.html" target="_blank" rel="noreferrer">Politique de confidentialité</a>
      <img className="logo-tmdb" src="/logo_tmdb.svg" alt="The Movie Database (TMDB)" width="130" height="17" loading="lazy" />
      <p className="suivi-note">Ce produit utilise l'API TMDB mais n'est ni approuvé ni certifié par TMDB. Plateformes : JustWatch.</p>
    </section>
  );
}

function Widget() {
  const [refuse, setRefuse] = useState(false);
  return (
    <div className="donnees-bloc">
      <h3>Widget</h3>
      <p>Tes prochains épisodes sur l'écran d'accueil, à cocher sans ouvrir Swochi.</p>
      {refuse
        ? <p role="status"><strong>Appuie longuement sur l'écran d'accueil, puis choisis Widgets et Swochi.</strong></p>
        : <button type="button" className="suivi-btn" onClick={async () => setRefuse(!(await epinglerWidget()))}>Ajouter le widget</button>}
    </div>
  );
}

function Import({ onImporter }) {
  const [etape, setEtape] = useState({ nom: "choix" });
  const champ = useRef(null);
  const ctrl = useRef(null);
  useEffect(() => () => ctrl.current?.abort(), []);

  async function analyser(fichiers) {
    if (!fichiers.length) return;
    ctrl.current = new AbortController();
    const { signal } = ctrl.current;
    setEtape({ nom: "lecture", fait: 0, total: 0 });
    try {
      const lus = lireFichiers(await ouvrirFichiers(fichiers));
      if (lus.sauvegarde) {
        const trouves = titresDeSauvegarde(lus.sauvegarde);
        setEtape({ nom: "apercu", sources: lus.sources, trouves, perso: assainirListesPerso(lus.sauvegarde.listesPerso), introuvables: [], echecs: [] });
        return;
      }
      if (!lus.titres.length) {
        setEtape({ nom: "choix", erreur: lus.reconnus ? "Ces fichiers ne contiennent aucun titre vu ou à voir." : "Fichier non reconnu. Choisis le zip ou les fichiers CSV et JSON fournis par TV Time, Trakt ou Letterboxd." });
        return;
      }
      let dernier = 0;
      setEtape({ nom: "lecture", fait: 0, total: lus.titres.length });
      const memoire = await ouvrirMemoireImport();
      const r = await resoudreTitres(lus.titres, signal, (fait, total) => {
        if (signal.aborted || Date.now() - dernier < 300) return;
        dernier = Date.now();
        setEtape({ nom: "lecture", fait, total });
      }, memoire).finally(memoire.fermer);
      if (!signal.aborted) setEtape({ nom: "apercu", sources: lus.sources, ...r });
    } catch (e) {
      console.error("Import :", e);
      if (!signal.aborted) setEtape({ nom: "choix", erreur: "Lecture impossible. Vérifie le fichier et ta connexion, puis réessaie." });
    }
  }

  async function reessayer() {
    const { trouves, introuvables, echecs, sources } = etape;
    ctrl.current = new AbortController();
    setEtape({ nom: "lecture", fait: 0, total: echecs.length });
    const r = await resoudreTitres(echecs, ctrl.current.signal);
    if (!ctrl.current.signal.aborted) setEtape({ nom: "apercu", sources, trouves: [...trouves, ...r.trouves], introuvables: [...introuvables, ...r.introuvables], echecs: r.echecs });
  }

  const annuler = () => { ctrl.current?.abort(); setEtape({ nom: "choix" }); };
  const r = etape.nom === "apercu" ? resumer(etape.trouves) : null;

  return (
    <div className="donnees-bloc">
      <h3>Importer mon historique</h3>
      {etape.nom === "choix" && (
        <>
          <p>Depuis TV Time, Trakt, Letterboxd ou une sauvegarde Swochi. Choisis le zip reçu, ou ses fichiers CSV et JSON.</p>
          {etape.erreur && <p role="alert"><strong>{etape.erreur}</strong></p>}
          <input ref={champ} type="file" multiple hidden accept=".zip,.csv,.json,application/zip,text/csv,application/json"
            onChange={e => { const f = [...e.target.files]; e.target.value = ""; analyser(f); }} />
          <button type="button" className="suivi-btn" onClick={() => champ.current.click()}>Choisir les fichiers</button>
        </>
      )}
      {etape.nom === "lecture" && (
        <div role="status" className="filtre-etat">
          <span>{etape.total ? `Recherche des titres, ${etape.fait} sur ${etape.total}…` : "Lecture du fichier…"}</span>
          {etape.total > 0 && <span className="suivi-jauge" aria-hidden="true"><span style={{ width: `${(etape.fait / etape.total) * 100}%` }} /></span>}
          {etape.total > 200 && <span>Tu peux fermer l'application : redonne le même fichier plus tard, la recherche reprendra où elle en était.</span>}
          <button type="button" className="suivi-btn" onClick={annuler}>Annuler</button>
        </div>
      )}
      {r && (
        <>
          <p><strong>{etape.sources.join(", ")} :</strong> {r.films} film{s(r.films)} vu{s(r.films)}, {r.episodes} épisode{s(r.episodes)} de {r.series} série{s(r.series)}, {r.aVoir} titre{s(r.aVoir)} à voir.</p>
          <p>Rien n'est effacé : tes dates, tes avis et tes épisodes déjà cochés restent.</p>
          {r.perdus > 0 && <p>{r.perdus} épisode{s(r.perdus)} n'existe{r.perdus > 1 ? "nt" : ""} pas sous ce numéro sur TMDB et ne ser{r.perdus > 1 ? "ont" : "a"} pas repris.</p>}
          {etape.introuvables.length > 0 && (
            <details>
              <summary>{etape.introuvables.length} titre{s(etape.introuvables.length)} introuvable{s(etape.introuvables.length)}</summary>
              <ul className="introuvables">{etape.introuvables.map(t => (
                <AssocierTitre key={`${t.type} ${t.titre} ${t.annee}`} titre={t} onAssocie={trouve => setEtape(e => ({
                  ...e, trouves: [...e.trouves, trouve], introuvables: e.introuvables.filter(x => x !== t),
                }))} />
              ))}</ul>
            </details>
          )}
          {etape.echecs.length > 0 && (
            <p role="alert">{etape.echecs.length} titre{s(etape.echecs.length)} non vérifié{s(etape.echecs.length)} à cause du réseau. <button type="button" className="suivi-btn" onClick={reessayer}>Réessayer</button></p>
          )}
          <div className="donnees-actions">
            <button type="button" className="suivi-btn suivi-btn--plein" disabled={!etape.trouves.length && !etape.perso?.length} onClick={() => { onImporter(etape.trouves, etape.perso); oublierImport(); setEtape({ nom: "fini", r }); }}>Importer</button>
            <button type="button" className="suivi-btn" onClick={annuler}>Annuler</button>
          </div>
        </>
      )}
      {etape.nom === "fini" && (
        <>
          <p role="status"><strong>Import terminé.</strong> Retrouve tes titres dans Mes listes et tes dates dans Suivi, Journal.</p>
          <button type="button" className="suivi-btn" onClick={() => setEtape({ nom: "choix" })}>Importer autre chose</button>
        </>
      )}
    </div>
  );
}

function Export({ username, listes }) {
  const { entrees } = useSuiviContexte();
  const perso = useListesPersoContexte();
  const [erreur, setErreur] = useState(false);

  async function exporter() {
    setErreur(false);
    const nom = `swochi-${jourLocal()}.json`;
    const texte = JSON.stringify(creerSauvegarde(username, listes, entrees, perso.listes), null, 1);
    try {
      await partagerFichier(nom, new Blob([texte], { type: "application/json" }));
    } catch (e) {
      console.error("Export :", e);
      setErreur(true);
    }
  }

  return (
    <div className="donnees-bloc">
      <h3>Exporter mes données</h3>
      <p>Un fichier avec toutes tes listes, tes avis, tes épisodes et tes dates. Tu peux le réimporter ici.</p>
      {erreur && <p role="alert"><strong>L'export a échoué, réessaie.</strong></p>}
      <button type="button" className="suivi-btn" onClick={exporter}>Exporter</button>
    </div>
  );
}

function Suppression({ user, username }) {
  const parMotDePasse = connexionParMotDePasse(user);
  const [ouvert, setOuvert] = useState(false);
  const [motDePasse, setMotDePasse] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");

  async function supprimer(e) {
    e.preventDefault();
    setErreur("");
    setEnCours(true);
    try {
      await supprimerCompte(username, motDePasse); // l'app repasse seule en mode invité
    } catch (err) {
      console.error("Suppression du compte :", err?.code || err);
      setEnCours(false);
      if (/cancel|annul|closed/i.test(`${err?.code} ${err?.message}`)) return;
      setErreur(/wrong-password|invalid-credential|missing-password/.test(err?.code || "")
        ? "Mot de passe incorrect. Rien n'a été supprimé."
        : /user-mismatch/.test(err?.code || "")
          ? "Ce n'est pas le compte Google de ce profil. Rien n'a été supprimé."
          : "La suppression n'est pas allée au bout. Vérifie ta connexion et recommence.");
    }
  }

  return (
    <div className="donnees-bloc">
      <h3>Supprimer mon compte</h3>
      {!ouvert ? (
        <button type="button" className="suivi-btn" onClick={() => setOuvert(true)}>Supprimer mon compte…</button>
      ) : (
        <form onSubmit={supprimer}>
          <p><strong>Définitif :</strong> ton pseudo, tes listes, ton suivi, tes amis et ton adresse e-mail seront effacés. Pense à exporter tes données avant.</p>
          {parMotDePasse && (
            <label>Ton mot de passe, pour confirmer
              <input type="password" autoComplete="current-password" required value={motDePasse} onChange={e => setMotDePasse(e.target.value)} />
            </label>
          )}
          {erreur && <p role="alert"><strong>{erreur}</strong></p>}
          <div className="donnees-actions">
            <button type="submit" className="suivi-btn donnees-danger" disabled={enCours}>{enCours ? "Suppression…" : parMotDePasse ? "Supprimer définitivement" : "Confirmer avec Google et supprimer"}</button>
            <button type="button" className="suivi-btn" disabled={enCours} onClick={() => { setOuvert(false); setMotDePasse(""); setErreur(""); }}>Annuler</button>
          </div>
        </form>
      )}
    </div>
  );
}
