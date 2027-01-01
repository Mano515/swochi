/* Deux appareils sur la même entrée, avec un faux serveur partagé. */
import { act, render } from '@testing-library/react';
import { reunir, useSynchro } from './synchro';

const mockDocs = new Map();
const mockEcoutes = new Set();
const mockReseau = { coupe: false };
const mockInstantane = (retires = []) => ({
  metadata: {}, forEach: f => mockDocs.forEach((v, id) => f({ id, data: () => v })),
  docChanges: () => retires.map(id => ({ type: 'removed', doc: { id } })),
});
jest.mock('./firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  collection: () => ({}), doc: (_, ...c) => c[c.length - 1], writeBatch: () => ({ set() {}, commit: () => Promise.reject(new Error('hors ligne')) }),
  onSnapshot: (_, options, suite) => { mockEcoutes.add(suite); suite(mockInstantane()); return () => mockEcoutes.delete(suite); },
  runTransaction: async (_, faire) => {
    if (mockReseau.coupe) throw new Error('hors ligne');
    let ecrit;
    const r = await faire({ get: async id => ({ exists: () => mockDocs.has(id), data: () => mockDocs.get(id) }), set: (id, v) => { ecrit = [id, v]; } });
    mockDocs.set(...ecrit);
    return r;
  },
}));

const sansInvite = c => c;
function Appareil({ refe }) { refe.current = useSynchro('suivi', 'u1', sansInvite); return null; }
const ouvrir = () => { const refe = {}; render(<Appareil refe={refe} />); return refe; };
const cocher = e => b => ({ vus: { 1: { ...(b.vus?.[1] || {}), [e]: '' } } });
const diffuser = retires => act(async () => { mockEcoutes.forEach(s => s(mockInstantane(retires))); });

beforeEach(() => { mockDocs.clear(); mockEcoutes.clear(); mockReseau.coupe = false; localStorage.clear(); jest.spyOn(console, 'error').mockImplementation(() => {}); });

test('SW-108 : un épisode coché sur chaque appareil hors ligne, les deux restent ; un décoché aussi', async () => {
  mockDocs.set('tv_1', { id: 1, maj: 1, vus: { 1: { 1: '' } } });
  const a = ouvrir(); localStorage.clear(); const b = ouvrir();
  mockReseau.coupe = true;
  await act(async () => a.current.modifier('tv:1', {}, cocher(2)));
  await act(async () => b.current.modifier('tv:1', {}, () => ({ vus: { 1: { 3: '' } } }))); // décoche 1, coche 3
  expect([a.current.nbAttente(), b.current.nbAttente()]).toEqual([1, 1]);
  mockReseau.coupe = false;
  await act(async () => a.current.renvoyer());
  await act(async () => b.current.renvoyer());
  await diffuser();
  expect(mockDocs.get('tv_1').vus).toEqual({ 1: { 2: '', 3: '' } });
  expect(mockDocs.get('tv_1')).not.toHaveProperty('attente');
  expect(mockDocs.get('tv_1')).not.toHaveProperty('origine');
  for (const x of [a, b]) expect([x.current.entrees['tv:1'].vus, x.current.nbAttente()]).toEqual([{ 1: { 2: '', 3: '' } }, 0]);
});

test('SW-109 : un appareil dont l horloge retarde n est pas ignoré', async () => {
  mockDocs.set('tv_1', { maj: Date.now() + 1e9, vus: { 1: { 1: '' } } });
  const a = ouvrir();
  await act(async () => a.current.modifier('tv:1', {}, cocher(2)));
  expect(mockDocs.get('tv_1').vus).toEqual({ 1: { 1: '', 2: '' } });
});

test('SW-110 : une entrée effacée ailleurs part d ici, pas un geste en attente', async () => {
  mockDocs.set('tv_1', { maj: 1 }); mockDocs.set('tv_2', { maj: 1 });
  const a = ouvrir();
  mockReseau.coupe = true;
  await act(async () => a.current.modifier('tv:2', {}, cocher(1)));
  mockDocs.clear();
  await diffuser(['tv_1', 'tv_2']);
  expect(Object.keys(a.current.entrees)).toEqual(['tv:2']);
});

test('un import interrompu reste sur l appareil et repart', async () => {
  const a = ouvrir();
  await act(async () => a.current.importer({ 'tv:5': { maj: 3, vus: {}, attente: true } }));
  expect([a.current.nbAttente(), mockDocs.size]).toEqual([1, 0]);
  await act(async () => { window.dispatchEvent(new Event('online')); });
  expect([a.current.nbAttente(), mockDocs.get('tv_5')]).toEqual([0, { maj: 3, vus: {} }]);
});

test('réunir : saison vidée ici et complétée ailleurs, titres ajoutés et retirés de chaque côté', () => {
  expect(reunir({ 1: { 1: '' } }, {}, { 1: { 1: '', 2: '' } })).toEqual({ 1: { 2: '' } });
  expect(reunir({ 1: { 1: '' } }, {}, { 1: { 1: '' } })).toEqual({});
  const t = id => ({ id });
  expect(reunir([t(1), t(2)], [t(2), t(3)], [t(1), t(2), t(4)])).toEqual([t(2), t(4), t(3)]);
  expect(reunir({ nom: 'a', supprimee: undefined }, { nom: 'b' }, { nom: 'a', supprimee: true })).toEqual({ nom: 'b', supprimee: true });
});
