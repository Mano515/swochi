/* Passage d'un compte aux blocs, sur un faux serveur de documents partagé. */
import { NB_BLOCS, lireListes } from './blocsListes';
import { creerSynchroListes } from './listesSynchro';
import { normaliserListes } from './listes';

const mockDocs = new Map(), mockEcoutes = new Set();
const mockEtat = { refuseBlocs: false, ecrits: [] };
const mockSnap = ref => ({ id: ref.split('/').pop(), exists: () => mockDocs.has(ref), data: () => mockDocs.get(ref) });
const mockLire = ref => {
  if (ref.split('/').length % 2 === 0) return { ...mockSnap(ref), metadata: {} };
  const docs = [...mockDocs.keys()].filter(k => k.startsWith(`${ref}/`) && k.split('/').length === ref.split('/').length + 1).map(mockSnap);
  return { docs, size: docs.length, metadata: {} };
};
jest.mock('./firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  doc: (_, ...c) => c.join('/'),
  collection: (_, ...c) => c.join('/'),
  deleteField: () => '__retirer',
  getDocsFromServer: async ref => mockLire(ref),
  onSnapshot: (ref, _o, suite) => {
    const e = { ref, suite };
    mockEcoutes.add(e);
    Promise.resolve().then(() => mockEcoutes.has(e) && suite(mockLire(ref)));
    return () => mockEcoutes.delete(e);
  },
  runTransaction: async (_, faire) => {
    const ecrits = [];
    const res = await faire({
      get: async ref => mockSnap(ref),
      set: (ref, v) => ecrits.push([ref, () => v]),
      update: (ref, v) => ecrits.push([ref, () => Object.fromEntries(Object.entries({ ...mockDocs.get(ref), ...v }).filter(([, x]) => x !== '__retirer'))]),
    });
    if (mockEtat.refuseBlocs && ecrits.some(([r]) => /titres|sauvegarde/.test(r))) throw Object.assign(new Error('refus'), { code: 'permission-denied' });
    mockEtat.ecrits = ecrits.map(([r]) => r);
    for (const [ref, v] of ecrits) mockDocs.set(ref, JSON.parse(JSON.stringify(v())));
    for (const e of [...mockEcoutes]) if (ecrits.some(([r]) => r === e.ref || r.startsWith(`${e.ref}/`))) e.suite(mockLire(e.ref));
    return res;
  },
}));

const f = id => ({ id, media_type: id % 3 ? 'movie' : 'tv', title: `Un titre de longueur ordinaire ${id}`, poster_path: `/affiche-de-longueur-normale-${id}.jpg`, release_date: '2000-01-01', vote_average: 7.1, genre_ids: [18, 35] });
const serie = (de, n) => Array.from({ length: n }, (_, i) => f(de + i));
const L = o => ({ ...normaliserListes(null), ...o });
const ids = l => l.map(x => x.id);
const tour = async () => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
const serveur = () => lireListes('u1', mockDocs.get('users/u1'));
let ouverts = [];
async function ouvrir(options = {}) {
  const base = await serveur();
  const s = creerSynchroListes({ uid: 'u1', username: 'zoe', base, surDistant: () => {}, ...options });
  ouverts.push(s);
  s.joindre(base);
  await tour();
  return s;
}

beforeEach(() => {
  mockDocs.clear(); mockEcoutes.clear(); mockEtat.refuseBlocs = false; localStorage.clear();
  mockDocs.set('users/u1', { username: 'zoe', listes: L({}) });
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { ouverts.forEach(s => s.arreter()); ouverts = []; });

test('un compte ordinaire garde son format', async () => {
  const s = await ouvrir();
  s.modifier(L({ aVoir: serie(1, 1800) })); await tour();
  expect(mockDocs.get('users/u1').format).toBeUndefined();
  expect((await serveur()).aVoir).toHaveLength(1800);
});

test('6 000 titres : passage aux blocs sans rien perdre, ordre compris, puis un geste ne touche qu un bloc', async () => {
  mockDocs.set('users/u1', { username: 'zoe', listes: L({ dejavu: serie(1, 2000) }) });
  const s = await ouvrir();
  const grandes = L({ aVoir: serie(3000, 1000), dejavu: serie(1, 2000), pasInteresse: serie(5000, 3000) });
  s.modifier(grandes); await tour();
  const compte = mockDocs.get('users/u1');
  expect([compte.format, compte.listes]).toEqual([2, undefined]);
  expect(mockDocs.get('users/u1/sauvegarde/listes').listes.dejavu).toHaveLength(2000);
  let lues = await serveur();
  for (const l of Object.keys(grandes)) expect(ids(lues[l])).toEqual(ids(grandes[l]));
  expect(Math.max(...Array.from({ length: NB_BLOCS }, (_, i) => JSON.stringify(mockDocs.get(`users/u1/titres/${i}`)).length))).toBeLessThan(200000);

  s.modifier({ ...grandes, dejavu: [...grandes.dejavu, f(9001)] }); await tour();
  expect(mockEtat.ecrits).toEqual([`users/u1/titres/${9001 % NB_BLOCS}`]);
  lues = await serveur();
  expect(ids(lues.dejavu).slice(-1)).toEqual([9001]);
  expect(s.nbAttente()).toBe(0);
});

test('deux appareils : l un passe aux blocs, l autre suit et garde ses ajouts', async () => {
  const a = await ouvrir(), b = await ouvrir();
  a.modifier(L({ dejavu: serie(1, 4000) })); await tour();
  expect(b.listes().dejavu).toHaveLength(4000);
  b.modifier({ ...b.listes(), aVoir: [f(8000)] }); await tour();
  expect(ids(a.listes().aVoir)).toEqual([8000]);
  a.modifier({ ...a.listes(), aVoir: [], dejavu: a.listes().dejavu.slice(1) }); await tour();
  const lues = await serveur();
  expect([lues.aVoir.length, lues.dejavu.length, b.listes().dejavu.length]).toEqual([0, 3999, 3999]);
  expect(mockDocs.get('partage/u1').aVoir).toEqual([]);
});

test('les ajouts d une ancienne version après le passage sont repris', async () => {
  const s = await ouvrir();
  s.modifier(L({ dejavu: serie(1, 4000) })); await tour();
  mockDocs.set('users/u1', { ...mockDocs.get('users/u1'), listes: L({ aVoir: [f(7000)] }) });
  s.arreter();
  const suivant = await ouvrir(); await tour();
  expect(ids(suivant.listes().aVoir)).toEqual([7000]);
  const lues = await serveur();
  expect([ids(lues.aVoir), lues.dejavu.length, mockDocs.get('users/u1').listes]).toEqual([[7000], 4000, undefined]);
});

test('règles du serveur pas encore à jour : l ancien format continue', async () => {
  mockEtat.refuseBlocs = true;
  const surEchec = jest.fn();
  const s = await ouvrir({ surEchec });
  s.modifier(L({ dejavu: serie(1, 4000) })); await tour();
  expect(mockDocs.get('users/u1').listes.dejavu).toHaveLength(4000);
  expect([s.nbAttente(), surEchec.mock.calls.length]).toEqual([0, 0]);
});
