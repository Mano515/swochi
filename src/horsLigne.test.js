/* Démarrage sans réseau : ouverture sur la copie locale, aucune écriture en
   ligne avant d'avoir relu le compte, puis fusion avec ce qui a changé ailleurs. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import * as firestore from 'firebase/firestore';

const mockEcrits = [];
jest.mock('./firebase', () => ({ auth: {}, db: {} }));
jest.mock('firebase/auth', () => ({
  onAuthStateChanged: (_, suite) => { suite({ uid: 'u1', email: 'x@exemple.test' }); return () => {}; },
  signOut: () => {}, GoogleAuthProvider: function G() {}, signInWithPopup: () => {}, signInWithCredential: () => {},
}));
jest.mock('firebase/firestore', () => ({
  doc: (_, ...chemin) => chemin.join('/'), collection: () => ({}), query: () => ({}), where: () => ({}),
  getDoc: jest.fn(), getDocsFromServer: () => Promise.reject(new Error('hors ligne')), onSnapshot: () => () => {},
  runTransaction: async (_, faire) => {
    const { getDoc } = require('firebase/firestore');
    return faire({ get: getDoc, update: (ref, v) => mockEcrits.push([ref, v]), set: (ref, v) => mockEcrits.push([ref, v]) });
  },
  setDoc: () => Promise.resolve(), updateDoc: () => Promise.resolve(),
  writeBatch: () => ({
    update: (ref, v) => mockEcrits.push([ref, v]), set: (ref, v) => mockEcrits.push([ref, v]), commit: () => Promise.resolve(),
  }),
}));

const film = (id, title) => ({ id, title, poster_path: null, release_date: '2000', vote_average: 7 });
const listes = aVoir => ({ aVoir, enCours: [], dejavu: [], pasInteresse: [] });
const ids = l => l.map(f => f.id).sort();

beforeEach(() => {
  mockEcrits.length = 0;
  localStorage.clear();
  localStorage.setItem('swochi_onboarded', '1');
  window.scrollTo = () => {};
  global.fetch = () => Promise.reject(new Error('hors ligne'));
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

test('sans réseau, les listes de la copie s ouvrent ; au retour, rien d un autre appareil n est perdu', async () => {
  localStorage.setItem('swochi_compte_u1', JSON.stringify({ username: 'zoe', listes: listes([film(1, 'Alien'), film(2, 'Brazil')]) }));
  // Ajout fait hors ligne pendant une session précédente
  localStorage.setItem('swochi_listes_attente_u1', JSON.stringify([{ cle: 'movie:3', liste: 'aVoir', film: film(3, 'Cube') }]));
  firestore.getDoc.mockImplementation(() => Promise.reject(new Error('client is offline')));
  render(<App />);

  expect(await screen.findByText(/^Hors ligne\./)).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button', { name: 'Mes listes' })[0]);
  expect(await screen.findByText('Cube')).toBeInTheDocument();

  // Alien passe en « Déjà vu » sans réseau : noté sur l'appareil, rien n'est envoyé.
  fireEvent.click(screen.getByLabelText(/voir les détails de alien/i));
  fireEvent.click(screen.getByRole('button', { name: /déjà vu/i }));
  expect(mockEcrits).toEqual([]);
  expect(JSON.parse(localStorage.getItem('swochi_listes_attente_u1')).map(o => o.cle).sort()).toEqual(['movie:1', 'movie:3']);

  // Entre-temps, un autre appareil a ajouté Dune et retiré Brazil.
  firestore.getDoc.mockImplementation(() => Promise.resolve({
    exists: () => true, data: () => ({ username: 'zoe', amis: [], listes: listes([film(1, 'Alien'), film(4, 'Dune')]) }),
  }));
  await act(async () => { window.dispatchEvent(new Event('online')); });

  expect(screen.queryByText(/^Hors ligne\./)).not.toBeInTheDocument();
  const envoi = mockEcrits.find(([ref]) => ref === 'users/u1')[1].listes;
  expect(ids(envoi.aVoir)).toEqual([3, 4]);
  expect(ids(envoi.dejavu)).toEqual([1]);
  expect(localStorage.getItem('swochi_listes_attente_u1')).toBeNull();
  const copie = JSON.parse(localStorage.getItem('swochi_compte_u1')).listes;
  expect([ids(copie.aVoir), ids(copie.dejavu)]).toEqual([[3, 4], [1]]);
});

test('sans réseau et sans copie, l écran « Réessayer » reste affiché', async () => {
  firestore.getDoc.mockImplementation(() => Promise.reject(new Error('client is offline')));
  render(<App />);
  expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument();
  expect(mockEcrits).toEqual([]);
});
