import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import {
  SuiviContext, ajouterVus, estDiffuse, etatSerie, formaterJour, fusionnerDistant, fusionnerInvite,
  jourLocal, plusAvance, retirerVus, useSuivi,
} from './suiviDonnees';
import Suivi from './EcranSuivi';

jest.mock('./firebase', () => ({ auth: {}, db: {} }));
jest.mock('firebase/firestore', () => ({
  collection: () => ({}), doc: () => ({}), onSnapshot: () => () => {}, runTransaction: () => Promise.resolve({}),
}));

const AUJ = '2026-12-30';
const ep = (saison, episode, date = '2020-01-01') => ({ saison, episode, nom: `N${episode}`, date });
const SAISONS = { 1: [ep(1, 1), ep(1, 2)], 2: [ep(2, 3), ep(2, 4), ep(2, 5, '2027-01-12')] };
const charger = async (id, s) => SAISONS[s];
const details = {
  saisonsListe: [{ numero: 1, nbEpisodes: 2 }, { numero: 2, nbEpisodes: 3 }, { numero: 0, nbEpisodes: 4 }],
  finie: false,
};
const etat = (vus, d = details) => etatSerie(1, d, vus, charger, AUJ);

test('jourLocal rend le jour local, même juste après minuit', () => {
  expect(jourLocal(new Date(2026, 0, 5, 0, 10))).toBe('2026-01-05');
  expect(formaterJour('2026-01-05')).toContain('2026');
});

test('cocher garde les dates existantes, décocher nettoie la saison vide', () => {
  const vus = ajouterVus({ 1: { 1: '2025-01-01' } }, [ep(1, 1), ep(1, 2)], '');
  expect(vus).toEqual({ 1: { 1: '2025-01-01', 2: '' } });
  expect(retirerVus(vus, [ep(1, 1), ep(1, 2)])).toEqual({});
});

test('plusAvance compare des nombres et ignore les épisodes spéciaux', () => {
  expect(plusAvance({ 0: { 99: '' }, 2: { 9: '', 10: '' }, 1: { 50: '' } })).toEqual({ saison: 2, episode: 10 });
  expect(plusAvance({})).toBeNull();
});

test('reprise : début, changement de saison, numérotation continue, départ en cours de route', async () => {
  expect(await etat(undefined)).toMatchObject({ statut: 'a_regarder', episode: { saison: 1, episode: 1 } });
  expect(await etat({ 1: { 1: '', 2: '' } })).toMatchObject({ statut: 'a_regarder', episode: { saison: 2, episode: 3 } });
  expect(await etat({ 2: { 3: '' } })).toMatchObject({ episode: { saison: 2, episode: 4 }, vusSaison: 1, totalSaison: 3 });
});

test('reprise : à jour quand la suite n est pas sortie, terminée quand la série est finie', async () => {
  expect(await etat({ 2: { 4: '' } })).toMatchObject({ statut: 'a_jour', episode: { episode: 5 } });
  expect((await etat({ 2: { 5: '' } })).statut).toBe('a_jour');
  expect((await etat({ 2: { 5: '' } }, { ...details, finie: true })).statut).toBe('terminee');
});

test('estDiffuse se rabat sur le dernier épisode diffusé quand la date manque', () => {
  expect(estDiffuse(ep(1, 2, null), { saison: 1, episode: 2 }, AUJ)).toBe(true);
  expect(estDiffuse(ep(1, 3, null), { saison: 1, episode: 2 }, AUJ)).toBe(false);
  expect(estDiffuse(ep(1, 1, AUJ), null, AUJ)).toBe(true);
});

test('synchro : la version la plus récente gagne, le suivi invité s ajoute au compte', () => {
  const local = { 'tv:1': { maj: 5, vus: { 1: { 1: '' } }, attente: true } };
  const envoye = { 'tv:1': { maj: 5, vus: { 1: { 1: '' } } } };
  expect(fusionnerDistant(envoye, { 'tv:1': { maj: 4 } })).toBe(envoye);
  expect(fusionnerDistant(envoye, { 'tv:1': { maj: 6 } })['tv:1'].maj).toBe(6);
  expect(fusionnerDistant(local, { 'tv:1': { maj: 6, vus: { 1: { 2: '' } } } })['tv:1']).toMatchObject({ maj: 7, attente: true, vus: { 1: { 1: '', 2: '' } } });
  const f = fusionnerInvite({ 'tv:1': { type: 'tv', maj: 5, vus: { 1: { 1: '2025-01-01' } } } },
    { 'tv:1': { type: 'tv', maj: 9, vus: { 1: { 1: '', 2: '' } } } });
  expect(f['tv:1']).toMatchObject({ vus: { 1: { 1: '2025-01-01', 2: '' } }, attente: true });
});

test('écran Suivi : cocher avance d un épisode, un double appui n en coche qu un, Annuler revient', async () => {
  localStorage.clear();
  const serie = { id: 777, mediaType: 'tv', title: 'Ma série', poster_path: null };
  global.fetch = url => Promise.resolve({
    ok: true,
    json: async () => (url.includes('/season/')
      ? { episodes: [1, 2, 3].map(n => ({ episode_number: n, name: `Titre ${n}`, air_date: '2020-01-01' })) }
      : { status: 'Ended', videos: { results: [{ site: 'YouTube', type: 'Trailer', key: 'x' }] }, seasons: [{ season_number: 1, name: 'Saison 1', episode_count: 3 }] }),
  });
  process.env.REACT_APP_TMDB_KEY = 'test';
  function Banc() {
    const suivi = useSuivi(null);
    return <SuiviContext.Provider value={suivi}><Suivi listes={{ enCours: [serie] }} /></SuiviContext.Provider>;
  }
  render(<Banc />);
  const bouton = n => screen.findByRole('button', { name: `Marquer vu : Ma série, saison 1 épisode ${n}` });
  fireEvent.click(await bouton(1));
  fireEvent.click(await bouton(2));   // trop rapproché : ignoré
  expect(Object.keys(JSON.parse(localStorage.getItem('swochi_suivi_invite'))['tv:777'].vus[1])).toEqual(['1']);
  fireEvent.click(screen.getByText('Annuler'));
  expect(await bouton(1)).toBeInTheDocument();
  await waitFor(() => expect(JSON.parse(localStorage.getItem('swochi_suivi_invite'))['tv:777'].vus).toEqual({}));
});
