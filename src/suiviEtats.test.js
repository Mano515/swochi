import { titresDuCalendrier } from './calendrierDonnees';
import { creerFile } from './file';
import { trierTitres } from './MesFilms';
import { noterReleve, saisonNouvelle } from './nouvellesSaisons';

const serie = id => ({ id, mediaType: 'tv', title: `Série ${id}` });

test('nouvelle saison : comparée aux épisodes cochés, sinon au premier relevé', () => {
  expect(saisonNouvelle({ 2: { 8: '' } }, { s: 3 })).toBe(3);
  expect(saisonNouvelle({ 3: { 1: '' } }, { s: 3 })).toBeNull();
  const premier = noterReleve(undefined, undefined, 4, 'j1');
  expect(saisonNouvelle(undefined, premier)).toBeNull(); // rangée dans Déjà vu sans rien cocher
  const suivant = noterReleve(premier, undefined, 5, 'j2');
  expect(saisonNouvelle(undefined, suivant)).toBe(5);
  expect(saisonNouvelle(undefined, { ...suivant, base: suivant.s })).toBeNull(); // écartée
});

test('calendrier : séries en pause écartées, séries finies surveillées pour leur retour', () => {
  const t = titresDuCalendrier({ enCours: [serie(1), serie(2)], dejavu: [serie(3)] }, { 'tv:2': { etat: 'pause' } });
  expect(t.map(x => (x.film || x.serie || x.titre).id).sort()).toEqual([1, 3]);
});

test('tris de Mes listes, et sens inverse', () => {
  const films = [
    { id: 1, title: 'Éden', vote_average: 5, release_date: '2001', avis: 'bof' },
    { id: 2, title: 'Alien 10', vote_average: 9, release_date: '1999' },
    { id: 3, title: 'Alien 2', vote_average: 7, release_date: '2020', avis: 'adore' },
  ];
  const ordre = (par, inverse = false, e) => trierTitres(films, { par, inverse }, e).map(f => f.id);
  expect(ordre('recents')).toEqual([1, 2, 3]);
  expect(ordre('titre')).toEqual([3, 2, 1]);
  expect(ordre('note')).toEqual([2, 3, 1]);
  expect(ordre('annee', true)).toEqual([2, 1, 3]);
  expect(ordre('avis')).toEqual([3, 1, 2]);
  expect(ordre('vu', false, { 'movie:2': { vuLe: '2026-01-01' }, 'movie:1': { vuLe: '2026-05-01' } })).toEqual([1, 2, 3]);
});

test('file : jamais plus que le maximum à la fois, un échec ne bloque pas la suite', async () => {
  const enFile = creerFile(2);
  let actives = 0, pic = 0;
  const tache = i => async () => {
    pic = Math.max(pic, ++actives);
    await Promise.resolve();
    actives--;
    if (i === 1) throw new Error('raté');
    return i;
  };
  const r = await Promise.allSettled([0, 1, 2, 3, 4].map(i => enFile(tache(i))));
  expect(r.map(x => x.status)).toEqual(['fulfilled', 'rejected', 'fulfilled', 'fulfilled', 'fulfilled']);
  expect(pic).toBe(2);
});
