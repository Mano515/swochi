import { bilanAnnee } from './bilan';
import { creerSauvegarde, fusionnerImport, titresDeSauvegarde } from './importDonnees';
import { parJour, statistiques, visionnages } from './journalDonnees';
import { fusionnerListesPerso } from './listesPerso';
import { fileEpisodes } from './widget';
import { fusionnerExtras, fusionnerInvite, poser } from './suiviDonnees';

jest.mock('./firebase', () => ({ auth: {}, db: {} }));

const film = { id: 1, title: 'A', avis: 'adore', genre_ids: [18], poster_path: '/a.jpg' };
const serie = { id: 2, title: 'B', mediaType: 'tv', genre_ids: [18, 35], poster_path: '/b.jpg' };
const listes = { aVoir: [], pasInteresse: [], enCours: [serie], dejavu: [film] };
const entrees = {
  'movie:1': { id: 1, type: 'movie', vuLe: '2026-03-02', revusLe: ['2026-12-25'], maj: 1 },
  'tv:2': { id: 2, type: 'tv', maj: 1, vus: { 1: { 1: '2026-03-02', 2: '' } }, revus: { 1: { 1: ['2026-12-25'], 9: ['2026-01-01'] } }, notes: { 1: { s: 'aime', 1: 'adore' } } },
};
const metas = { 'movie:1': { d: 100, e: 0 }, 'tv:2': { d: 0, e: 50 } };

test('poser ajoute, remplace et retire sans toucher au reste', () => {
  const a = poser(undefined, 1, 2, 'aime');
  expect(a).toEqual({ 1: { 2: 'aime' } });
  expect(poser(a, 1, 's', 'bof')).toEqual({ 1: { 2: 'aime', s: 'bof' } });
  expect(poser(a, 1, 2, null)).toEqual({});
  expect(poser({ 1: { 2: ['x'] }, 3: { 1: ['y'] } }, 1, 2, [])).toEqual({ 3: { 1: ['y'] } });
  expect(a).toEqual({ 1: { 2: 'aime' } });
});

test('un revisionnage compte dans le journal et le temps ; pas celui d\'un épisode décoché', () => {
  const v = visionnages(listes, entrees);
  expect(parJour(v).map(j => [j.date, j.lignes.map(l => `${l.film.title} ${l.texte}`)])).toEqual([
    ['2026-12-25', ['A Film, revu', 'B S1 E1, revu']], ['2026-03-02', ['A Film', 'B S1 E1']]]);
  expect(statistiques(v, listes, entrees, metas, 2026).total.minutes).toBe(300);
});

test('avis et dates de deux appareils se complètent', () => {
  expect(fusionnerExtras({ notes: { 1: { 1: 'bof' } }, revusLe: ['2026-02-01'] }, { notes: { 1: { 1: 'adore', 2: 'aime' } }, revusLe: ['2026-01-01', '2026-02-01'] }))
    .toEqual({ notes: { 1: { 1: 'bof', 2: 'aime' } }, revusLe: ['2026-01-01', '2026-02-01'] });
  expect(fusionnerInvite({ 'tv:2': { type: 'tv', maj: 5, vus: {} } }, { 'tv:2': entrees['tv:2'] })['tv:2'].notes).toEqual(entrees['tv:2'].notes);
});

test('sauvegarde puis import : avis, revisionnages et listes perso reviennent', () => {
  const s = JSON.parse(JSON.stringify(creerSauvegarde('x', listes, entrees, [{ id: 'l1', nom: 'Noël', titres: [film] }])));
  const vides = { aVoir: [], pasInteresse: [], enCours: [], dejavu: [] };
  const { suivi } = fusionnerImport(vides, {}, titresDeSauvegarde(s));
  expect(suivi['tv:2']).toMatchObject({ notes: entrees['tv:2'].notes, revus: entrees['tv:2'].revus, vus: entrees['tv:2'].vus });
  expect(suivi['movie:1']).toMatchObject({ vuLe: '2026-03-02', revusLe: ['2026-12-25'] });
  // Réimporter la même sauvegarde ne change rien.
  expect(fusionnerImport(listes, entrees, titresDeSauvegarde(s)).suivi).toEqual({});

  const crees = fusionnerListesPerso({}, s.listesPerso);
  const [id] = Object.keys(crees);
  expect(crees[id]).toMatchObject({ nom: 'Noël', attente: true });
  expect(crees[id].titres).toHaveLength(1);
  expect(crees[id].titres[0].avis).toBeUndefined();
  expect(fusionnerListesPerso(crees, s.listesPerso)).toEqual({});
  const complete = fusionnerListesPerso(crees, [{ nom: 'Noël', titres: [film, serie] }]);
  expect(complete[id].titres.map(f => f.id)).toEqual([1, 2]);
});

test('bilan de l\'année', () => {
  const sansRevu = { ...entrees, 'movie:1': { ...entrees['movie:1'], revusLe: undefined } };
  const b = bilanAnnee(visionnages(listes, sansRevu), metas, [{ id: 18, name: 'Drame' }], 2026);
  expect(b).toMatchObject({ minutes: 200, films: 1, episodes: 2, nbSeries: 1, genre: 'Drame', mois: 'mars', marathon: null });
  expect(b.affiches.map(a => a.film.id)).toEqual([2, 1]);
});

test('file du widget : épisodes sortis ou datés, sans ceux déjà vus', () => {
  const ep = (saison, episode, date) => ({ saison, episode, nom: `N${episode}`, date });
  const saisons = [[ep(1, 1, '2026-01-01'), ep(1, 2, '2026-01-08'), ep(1, 3, null)], [ep(2, 1, '2027-01-01'), ep(2, 2, null), ep(2, 3, '2027-02-01')]];
  const file = fileEpisodes(saisons, { saison: 1, episode: 2 }, { 1: { 1: '' } }, { saison: 1, episode: 3 }, '2026-12-30');
  expect(file.map(e => [e.s, e.e, e.date])).toEqual([[1, 2, '2026-01-08'], [1, 3, '0000-00-00'], [2, 1, '2027-01-01']]);
});
