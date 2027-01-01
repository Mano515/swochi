/* Petits bugs du lot 2, un test par comportement corrigé. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import Recherche from './Recherche';
import Login from './Login';
import { FILTRES_DEFAUT, compterResultats, paramsDiscover, simplifier } from './filtres';
import { placer } from './listes';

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
