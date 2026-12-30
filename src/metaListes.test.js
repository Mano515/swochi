import { render, screen, fireEvent } from '@testing-library/react';
import { FILTRES_LISTE_DEFAUT, compter, correspondListe, extraireMeta, nbFiltresListe } from './metaListes';
import MesFilms from './MesFilms';

jest.mock('./firebase', () => ({ auth: {}, db: {} }));
jest.mock('firebase/firestore', () => ({}));

const F = FILTRES_LISTE_DEFAUT;
const film = { id: 1, title: 'A', release_date: '1999', vote_average: 8.4, genre_ids: [18], avis: 'adore' };
const meta = { p: [8], r: ['David Fincher'], d: 139, g: [18], t: 1 };

test('extraireMeta garde les réalisateurs et les abonnements français, sans doublon', () => {
  const d = {
    runtime: 139, genres: [{ id: 18 }],
    credits: { crew: [{ job: 'Director', name: 'X' }, { job: 'Writer', name: 'Y' }, { job: 'Director', name: 'X' }] },
    'watch/providers': { results: { FR: { flatrate: [{ provider_id: 8 }, { provider_id: 99999 }], rent: [{ provider_id: 337 }] }, US: { flatrate: [{ provider_id: 119 }] } } },
  };
  expect(extraireMeta(d, 'movie')).toMatchObject({ p: [8], r: ['X'], d: 139, g: [18] });
  expect(extraireMeta({ created_by: [{ name: 'Z' }] }, 'tv')).toMatchObject({ p: [], r: ['Z'], d: 0 });
});

test('correspondListe : OU dans un critère, ET entre critères, infos manquantes exclues', () => {
  const ok = (f, m = meta, t = film) => correspondListe(t, m, { ...F, ...f });
  expect(ok({}, null)).toBe(true);
  expect(ok({ plateformes: [337, 8] })).toBe(true);
  expect(ok({ plateformes: [8], realisateurs: ['Autre'] })).toBe(false);
  expect(ok({ plateformes: [8] }, null)).toBe(false);
  expect(ok({ genres: [18] }, null)).toBe(true);
  expect(ok({ genres: [18] }, meta, { ...film, genre_ids: undefined })).toBe(true);
  expect(ok({ annees: [1990, 1999] })).toBe(true);
  expect(ok({ annees: [2000, F.annees[1]] })).toBe(false);
  expect(ok({ noteMin: 8.5 })).toBe(false);
  expect(ok({ duree: [0, 120] })).toBe(false);
  expect(ok({ duree: [120, F.duree[1]] })).toBe(true);
  expect(ok({ duree: [0, 120] }, meta, { ...film, mediaType: 'tv' })).toBe(false);
  expect(ok({ avis: ['bof'] })).toBe(false);
  expect(nbFiltresListe({ ...F, plateformes: [8], noteMin: 5 })).toBe(2);
  expect(compter([1, 2, 3], n => (n > 1 ? ['b', 'b'] : ['a']))).toEqual([['b', 2], ['a', 1]]);
});

test('Mes listes : filtre par plateforme puis par réalisateur, et retire une pastille', async () => {
  localStorage.clear();
  const infos = {
    1: { credits: { crew: [{ job: 'Director', name: 'Agnès Varda' }] }, 'watch/providers': { results: { FR: { flatrate: [{ provider_id: 8 }] } } } },
    2: { credits: { crew: [{ job: 'Director', name: 'Bong Joon-ho' }] }, 'watch/providers': { results: {} } },
  };
  global.fetch = url => Promise.resolve({ ok: true, json: async () => infos[url.match(/movie\/(\d+)/)[1]] });
  const listes = { aVoir: [{ id: 1, title: 'Film Un' }, { id: 2, title: 'Film Deux' }], enCours: [], dejavu: [], pasInteresse: [] };
  render(<MesFilms listes={listes} onDeplacer={() => {}} onSupprimer={() => {}} />);
  const affiche = t => screen.queryByRole('button', { name: `Voir les détails de ${t}` });

  fireEvent.click(screen.getByRole('button', { name: 'Filtres' }));
  expect(await screen.findByRole('button', { name: /Agnès Varda/ })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /Netflix/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Voir 1 titre' }));
  expect(affiche('Film Un')).toBeInTheDocument();
  expect(affiche('Film Deux')).toBeNull();

  fireEvent.click(screen.getByRole('button', { name: 'Retirer le filtre Netflix' }));
  expect(affiche('Film Deux')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Filtres' }));
  fireEvent.change(screen.getByLabelText('Chercher un réalisateur'), { target: { value: 'agnes' } });
  expect(screen.queryByRole('button', { name: /Bong/ })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Agnès Varda/ }));
  expect(screen.getByText('1 sur 2')).toBeInTheDocument();
});

test('un titre en double dans une liste ne laisse pas d affiche fantôme en changeant de liste', () => {
  const double = { id: 7, title: 'Doublon' };
  const listes = { aVoir: [{ id: 1, title: 'Seul' }], enCours: [], dejavu: [], pasInteresse: [double, { id: 8, title: 'Autre' }, double] };
  render(<MesFilms listes={listes} onDeplacer={() => {}} onSupprimer={() => {}} />);
  const nb = () => screen.queryAllByRole('button', { name: /Voir les détails de/ }).length;
  fireEvent.click(screen.getByRole('tab', { name: /Ignorés/ }));
  expect(nb()).toBe(2);
  fireEvent.click(screen.getByRole('tab', { name: /À voir/ }));
  expect(nb()).toBe(1);
});
