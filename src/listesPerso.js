/* ══════════════════════════════════════════════════
   Listes personnelles (« Noël », « Avec Paul »…), privées.

   Un document par liste dans users/{uid}/listesPerso/{id} :
     { nom, titres: [film compact], creee, maj }
   Une liste supprimée garde { supprimee: true, titres: [] } pour que
   l'autre appareil l'apprenne aussi.
   Un titre peut être dans plusieurs listes, classé ou non dans Mes listes.
══════════════════════════════════════════════════ */

import { createContext, useContext, useMemo, useState } from "react";
import { IconeCoche, IconePlus } from "./Icones";
import { cleMedia, compacterFilm } from "./filtres";
import { vibrer } from "./native";
import { useSynchro } from "./synchro";

export const NOM_MAX = 40;
const nouvelId = () => `l${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
// Les identifiants sont tirés au hasard : aucune liste ne se recouvre.
const fusionnerInvite = (compte, invite) => ({
  ...compte, ...Object.fromEntries(Object.entries(invite).map(([id, l]) => [id, { ...l, attente: true }])),
});

export const ajouterTitre = (titres, film) => {
  const { avis, ...compact } = compacterFilm(film); // l'avis vit dans Mes listes
  return [...titres.filter(f => cleMedia(f) !== cleMedia(film)), compact];
};

/** Listes d'une sauvegarde : même nom, on complète ; sinon on crée. */
export function fusionnerListesPerso(entrees, importees, maintenant = Date.now()) {
  const res = {};
  for (const l of Array.isArray(importees) ? importees : []) {
    const nom = String(l?.nom || "").trim().slice(0, NOM_MAX);
    if (!nom || !Array.isArray(l.titres)) continue;
    const tout = { ...entrees, ...res };
    const id = Object.keys(tout).find(i => !tout[i].supprimee && tout[i].nom === nom) || nouvelId();
    const avant = tout[id] || { nom, titres: [], creee: maintenant };
    const connus = new Set(avant.titres.map(cleMedia));
    const nouveaux = l.titres.filter(f => f?.id && !connus.has(cleMedia(f)));
    if (tout[id] && !nouveaux.length) continue;
    res[id] = { ...avant, titres: nouveaux.reduce(ajouterTitre, avant.titres), maj: Math.max(maintenant, (avant.maj || 0) + 1), attente: true };
  }
  return res;
}

export function useListesPerso(uid, surErreur) {
  const { entrees, modifier, importer, renvoyer, nbAttente } = useSynchro("listesPerso", uid, fusionnerInvite, surErreur);
  return useMemo(() => {
    const listes = Object.entries(entrees).filter(([, l]) => !l.supprimee)
      .map(([id, l]) => ({ id, nom: l.nom, titres: l.titres || [], creee: l.creee || 0 }))
      .sort((a, b) => a.creee - b.creee);
    return {
      listes, renvoyer, nbAttente,
      creer(nom, film) {
        const id = nouvelId();
        modifier(id, { nom: nom.trim().slice(0, NOM_MAX), titres: [], creee: Date.now() }, l => ({ titres: film ? ajouterTitre(l.titres, film) : [] }));
        return id;
      },
      renommer: (id, nom) => modifier(id, {}, () => ({ nom: nom.trim().slice(0, NOM_MAX) })),
      supprimer: id => modifier(id, {}, () => ({ supprimee: true, titres: [] })),
      basculer: (id, film) => modifier(id, {}, l => ({
        titres: l.titres.some(f => cleMedia(f) === cleMedia(film)) ? l.titres.filter(f => cleMedia(f) !== cleMedia(film)) : ajouterTitre(l.titres, film),
      })),
      importer: importees => importer(fusionnerListesPerso(entrees, importees)),
    };
  }, [entrees, modifier, importer, renvoyer, nbAttente]);
}

export const ListesPersoContext = createContext(null);
export const useListesPersoContexte = () => useContext(ListesPersoContext);

export function FormulaireNom({ depart = "", action, onValider, onAnnuler }) {
  const [nom, setNom] = useState(depart);
  return (
    <form className="perso-form" onSubmit={e => { e.preventDefault(); if (nom.trim()) onValider(nom); }}>
      <input autoFocus value={nom} maxLength={NOM_MAX} onChange={e => setNom(e.target.value)} placeholder="Noël, Avec Paul…" aria-label="Nom de la liste" enterKeyHint="done" />
      <button type="submit" className="suivi-btn suivi-btn--plein" disabled={!nom.trim()}>{action}</button>
      <button type="button" className="suivi-btn" onClick={onAnnuler}>Annuler</button>
    </form>
  );
}

/** Dans une fiche : range le titre dans une ou plusieurs listes perso. */
export function RangerDansListes({ film }) {
  const perso = useListesPersoContexte();
  const [creation, setCreation] = useState(false);
  if (!perso) return null;
  return (
    <section aria-label="Listes perso" className="perso-ranger">
      <p className="suivi-etiquette">MES LISTES PERSO</p>
      {creation ? (
        <FormulaireNom action="Créer" onAnnuler={() => setCreation(false)} onValider={nom => { perso.creer(nom, film); setCreation(false); }} />
      ) : (
        <div className="perso-puces">
          {perso.listes.map(l => {
            const dedans = l.titres.some(f => cleMedia(f) === cleMedia(film));
            return (
              <button key={l.id} type="button" className="suivi-btn" aria-pressed={dedans} onClick={() => { vibrer("leger"); perso.basculer(l.id, film); }}>
                {dedans && <IconeCoche taille={15} />}{l.nom}
              </button>
            );
          })}
          <button type="button" className="suivi-btn" onClick={() => setCreation(true)}><IconePlus taille={15} />Nouvelle liste</button>
        </div>
      )}
    </section>
  );
}
