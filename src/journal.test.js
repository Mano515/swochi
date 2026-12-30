import { anneesDe, formaterTemps, parJour, statistiques, visionnages } from './journalDonnees';

jest.mock('./firebase', () => ({ auth: {}, db: {} }));

const listes = { aVoir: [], pasInteresse: [], enCours: [{ id: 2, title: 'B', mediaType: 'tv' }], dejavu: [{ id: 1, title: 'A' }, { id: 1, title: 'A' }, { id: 3, title: 'C' }] };
const entrees = {
  'movie:1': { type: 'movie', vuLe: '2026-03-02' },
  'tv:2': { type: 'tv', vus: { 1: { 1: '', 2: '2026-03-02', 3: '2026-03-02', 5: '2026-03-02' }, 2: { 1: '2025-12-31' } } },
  'movie:99': { type: 'movie', vuLe: '2026-01-01' },
};
const metas = { 'movie:1': { d: 100 }, 'tv:2': { d: 0, e: 50 } };

test('journal groupé par jour, titres retirés ignorés', () => {
  const v = visionnages(listes, entrees);
  expect(anneesDe(v)).toEqual([2026, 2025]);
  expect(parJour(v).map(j => [j.date, j.lignes.map(l => `${l.film.title} ${l.texte}`)])).toEqual([
    ['2026-03-02', ['A Film', 'B S1 E2 à E3, E5']], ['2025-12-31', ['B S2 E1']]]);
});

test('statistiques : par année et total avec les visionnages sans date', () => {
  const v = visionnages(listes, entrees);
  const a = statistiques(v, listes, entrees, metas, 2026);
  expect(a.total).toMatchObject({ films: 1, episodes: 3, minutes: 250, inconnus: 0 });
  expect(a.colonnes).toHaveLength(12);
  expect(a.colonnes[2].minutes).toBe(250);
  const t = statistiques(v, listes, entrees, metas, null);
  expect(t.total).toMatchObject({ films: 2, episodes: 5, minutes: 350, inconnus: 1 });
  expect(t.colonnes.map(c => [c.cle, c.minutes])).toEqual([['2025', 50], ['2026', 250]]);
  expect([45, 90, 60 * 50].map(formaterTemps)).toEqual(['45 min', '2 h', '2 j 2 h']);
});
