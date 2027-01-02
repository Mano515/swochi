/* Petits bugs du lot 2, un test par comportement corrigé. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import Recherche from './Recherche';
import Login from './Login';
import { FILTRES_DEFAUT, compterResultats, paramsDiscover, simplifier } from './filtres';
import { placer } from './listes';
import { regrouper } from './lectureImport';
import { fusionnerImport, titresDeSauvegarde } from './importDonnees';
import { regrouperPlateformes } from './detailsMedia';

jest.mock('./firebase', () => ({ auth: {}, db: {} }));
jest.mock('firebase/auth', () => ({}));
jest.mock('firebase/firestore', () => ({}));

const rendre = () => render(<Recherche onFermer={() => {}} listes={{}} onAVoir={() => {}} onEnCours={() => {}} onPasInteresse={() => {}} onDejaVu={() => {}} retourEnfantRef={{ current: null }} />);
const taper = async texte => {
  fireEvent.change(screen.getByPlaceholderText('Film, série…'), { target: { value: texte } });
  await act(async () => { jest.advanceTimersByTime(400); });
};
const reponse = (results, total_pages = 1) => Promise.resolve({ ok: true, json: async () => ({ results, total_pages }) });

beforeEach(() => jest.useFakeTimers());
afterEach(() => { jest.useRealTimers(); delete window.IntersectionObserver; });

test('SW-203 : une panne n est pas « Aucun résultat », et Réessayer relance', async () => {
  global.fetch = () => Promise.resolve({ ok: false, status: 500, json: async () => ({}) });
  rendre();
  await taper('dune');
  expect(screen.getByRole('alert')).toHaveTextContent('La recherche ne répond pas');
  expect(screen.queryByText('Aucun résultat')).not.toBeInTheDocument();
  global.fetch = () => reponse([]);
  fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
  await act(async () => { jest.advanceTimersByTime(400); });
  expect(screen.getByText('Aucun résultat')).toBeInTheDocument();
});

test('SW-209 et SW-210 : titres sans affiche en dernier, page suivante sans doublon', async () => {
  let approcher;
  window.IntersectionObserver = class { constructor(f) { approcher = () => f([{ isIntersecting: true }]); } observe() {} disconnect() {} };
  const film = (id, title, poster_path = '/a.jpg') => ({ id, title, poster_path, media_type: 'movie' });
  global.fetch = url => (/page=1$/.test(url) ? reponse([film(1, 'Sans', null), film(2, 'Avec')], 2) : reponse([film(2, 'Avec'), film(3, 'Suivant')], 2));
  rendre();
  await taper('a');
  const titres = () => screen.getAllByText(/^(Sans|Avec|Suivant)$/).map(e => e.textContent);
  expect(titres()).toEqual(['Avec', 'Sans']);
  await act(async () => { await approcher(); });
  expect(titres()).toEqual(['Avec', 'Sans', 'Suivant']);
  expect(screen.getByText('3 résultats')).toBeInTheDocument();
});

test('SW-204 : une réponse en erreur ne vaut pas « 0 titre »', async () => {
  global.fetch = () => Promise.resolve({ ok: false, status: 429, json: async () => ({}) });
  await expect(compterResultats(FILTRES_DEFAUT, 'cle')).rejects.toThrow('429');
});

test('SW-206 : « Créer un compte » ouvre la création, pas la connexion', () => {
  render(<Login inscription onLogin={() => {}} onGuest={() => {}} onFermer={() => {}} />);
  expect(screen.getByRole('button', { name: 'Créer le compte' })).toBeInTheDocument();
});

test('SW-207 : après minuit, « aujourd hui » est le jour d ici', () => {
  jest.setSystemTime(new Date(2026, 6, 15, 0, 30)); // 14 juillet en heure universelle à Paris
  expect(new URLSearchParams(paramsDiscover(FILTRES_DEFAUT, 1, 'cle', 'movie').toString()).get('primary_release_date.lte')).toBe('2026-07-15');
});

test('SW-208 : « amelie » trouve « Amélie »', () => {
  expect(simplifier("Le Fabuleux Destin d'Amélie Poulain")).toContain(simplifier('destin d amelie'));
});

test('un titre n est que dans une liste à la fois', () => {
  const f = id => ({ id }), l = { aVoir: [f(1), f(2)], dejavu: [f(1)] };
  expect(placer(l, f(1), 'dejavu')).toEqual({ aVoir: [f(2)], dejavu: [f(1)] });
  expect(placer(l, f(1), null)).toEqual({ aVoir: [f(2)], dejavu: [] });
});

test('SW-211 : les revisionnages importés sont gardés, sans doublon au second import', () => {
  const l = { aVoir: [], enCours: [], dejavu: [], pasInteresse: [] };
  const film = date => ({ type: 'movie', titre: 'Alien', ids: {}, vu: true, date, note: null });
  const serie = date => ({ type: 'tv', titre: 'Dark', ids: {}, note: null, episodes: [{ saison: 1, episode: 1, date }] });
  const [a, d] = regrouper([film('2024-05-01'), film('2020-01-01'), serie('2023-01-01'), serie('2021-01-01'), serie('2023-01-01')]);
  expect([a.date, a.revus, d.episodes]).toEqual(['2020-01-01', ['2024-05-01'], [{ saison: 1, episode: 1, date: '2021-01-01', revus: ['2023-01-01'] }]]);
  const trouves = [{ ...a, film: { id: 1, title: 'Alien' } }, { ...d, film: { id: 2, title: 'Dark', mediaType: 'tv' } }];
  const { suivi, listes } = fusionnerImport(l, {}, trouves);
  expect(suivi['movie:1']).toMatchObject({ vuLe: '2020-01-01', revusLe: ['2024-05-01'] });
  expect(suivi['tv:2']).toMatchObject({ vus: { 1: { 1: '2021-01-01' } }, revus: { 1: { 1: ['2023-01-01'] } } });
  expect(fusionnerImport(listes, suivi, trouves).suivi).toEqual({});
  // Importé avant cette correction : seule la dernière date était retenue.
  expect(fusionnerImport(listes, { 'movie:1': { vuLe: '2024-05-01', maj: 1 } }, trouves.slice(0, 1)).suivi['movie:1']).toMatchObject({ vuLe: '2020-01-01', revusLe: ['2024-05-01'] });
});

test('SW-214 : une sauvegarde modifiée ne laisse entrer que la forme connue', () => {
  const t = titresDeSauvegarde({
    listes: {
      aVoir: [{ id: 1, title: 'Alien', poster_path: 'https://pirate.test/x.png', inconnu: 'x'.repeat(9999), vote_average: 99 }, { id: '2', title: 'Texte' }, null, { id: 3 }],
      dejavu: [{ id: 4, title: 'Dark', mediaType: 'tv', avis: 'adore' }], autre: [{ id: 5, title: 'Ailleurs' }], enCours: 'non',
    },
    suivi: { 'tv:4': { vus: { 1: { 1: '2024-01-01', 2: '<b>', x: '' } }, notes: { 1: { 1: 'pirate', 2: 'bof' } }, revusLe: 'non' } },
  });
  expect(t.map(x => x.titre)).toEqual(['Alien', 'Dark']);
  expect(t[0].film).toEqual({ id: 1, title: 'Alien', poster_path: null, release_date: '', vote_average: 0 });
  expect(t[1].episodes).toEqual([{ saison: 1, episode: 1, date: '2024-01-01' }, { saison: 1, episode: 2, date: '' }]);
  expect(t[1].extras).toEqual({ notes: { 1: { 2: 'bof' } } });
});

test('SW-215 : une plateforme et son offre avec pub ne font qu une', () => {
  const p = (provider_id, provider_name) => ({ provider_id, provider_name, logo_path: `/${provider_id}` });
  expect(regrouperPlateformes([p(1796, 'Netflix Standard with Ads'), p(8, 'Netflix'), p(2100, 'Amazon Prime Video with Ads'), p(381, 'Canal+')]).map(x => [x.id, x.nom, x.mention]))
    .toEqual([[8, 'Netflix', 'aussi avec pub'], [2100, 'Amazon Prime Video', 'avec pub'], [381, 'Canal+', '']]);
});
