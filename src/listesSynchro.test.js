/* Faux serveur : un document `listes` que l'on peut changer « ailleurs », couper ou ralentir. */
import { creerSynchroListes } from './listesSynchro';
import { effacerCopies, lireAttente } from './partage';

const mockServeur = { listes: null, partage: null, coupe: false, porte: null, ecouter: null, envois: 0 };
jest.mock('./firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
  doc: (_, ...chemin) => chemin.join('/'),
  onSnapshot: (ref, options, suite) => { mockServeur.ecouter = suite; return () => { mockServeur.ecouter = null; }; },
  runTransaction: async (_, faire) => {
    mockServeur.envois += 1;
    if (mockServeur.coupe) throw new Error('hors ligne');
    const lu = { exists: () => true, data: () => ({ listes: mockServeur.listes }) };
    const ecrits = [];
    const res = await faire({ get: async () => lu, update: (_r, v) => ecrits.push(() => { mockServeur.listes = v.listes; }), set: (_r, v) => ecrits.push(() => { mockServeur.partage = v.aVoir; }) });
    if (mockServeur.porte) await mockServeur.porte;
    ecrits.forEach(e => e());
    return res;
  },
}));

const f = (id, avis) => ({ id, title: `T${id}`, poster_path: null, release_date: '2000', vote_average: 7, ...(avis ? { avis } : {}) });
const L = (o = {}) => ({ aVoir: [], enCours: [], dejavu: [], pasInteresse: [], ...o });
const ids = l => l.map(x => x.id).sort();
const tour = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
const recevoir = listes => mockServeur.ecouter({ metadata: {}, exists: () => true, data: () => ({ listes }) });
let synchros = [];
const ouvrir = (base, options = {}) => {
  const s = creerSynchroListes({ uid: 'u1', username: 'zoe', base, surDistant: options.surDistant || (() => {}), ...options });
  synchros.push(s);
  return s;
};

beforeEach(() => {
  Object.assign(mockServeur, { listes: L(), partage: null, coupe: false, porte: null, envois: 0 });
  localStorage.clear();
  jest.useFakeTimers();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { synchros.forEach(s => s.arreter()); synchros = []; jest.useRealTimers(); });

test('deux appareils ouverts sur le même état gardent les ajouts de chacun', async () => {
  const a = ouvrir(L()), b = ouvrir(L());
  a.joindre(L()); b.joindre(L());
  a.modifier(L({ aVoir: [f(1)] })); await tour();
  b.modifier(L({ dejavu: [f(2)] })); await tour();
  expect([ids(mockServeur.listes.aVoir), ids(mockServeur.listes.dejavu)]).toEqual([[1], [2]]);
  expect(ids(b.listes().aVoir)).toEqual([1]);
  expect(ids(mockServeur.partage)).toEqual([1]);
});

test('un changement venu d ailleurs arrive sans effacer ce qui attend', async () => {
  const surDistant = jest.fn();
  const s = ouvrir(L({ aVoir: [f(1)] }), { surDistant });
  s.joindre(L({ aVoir: [f(1)] }));
  mockServeur.coupe = true;
  s.modifier(L({ aVoir: [f(1), f(2)] })); await tour();
  recevoir(L({ aVoir: [f(3)] })); // 1 retiré et 3 ajouté ailleurs
  expect(ids(s.listes().aVoir)).toEqual([2, 3]);
  expect(surDistant).toHaveBeenCalledTimes(1);
  expect(lireAttente('u1').map(o => o.cle)).toEqual(['movie:2']);
});

test('un envoi raté repart tout seul, sans attendre un nouveau geste', async () => {
  const surEchec = jest.fn();
  mockServeur.coupe = true;
  const s = ouvrir(L(), { surEchec });
  s.joindre(L());
  s.modifier(L({ aVoir: [f(1)] })); await tour();
  expect(surEchec).toHaveBeenCalledTimes(1);
  jest.advanceTimersByTime(5000); await tour(); // toujours coupé : un seul message
  expect([mockServeur.envois, surEchec.mock.calls.length]).toEqual([2, 1]);
  mockServeur.coupe = false;
  window.dispatchEvent(new Event('online')); await tour();
  expect(ids(mockServeur.listes.aVoir)).toEqual([1]);
  expect([s.nbAttente(), lireAttente('u1')]).toEqual([0, []]);
});

test('un geste fait pendant un envoi part juste après', async () => {
  let ouvrirPorte;
  mockServeur.porte = new Promise(r => { ouvrirPorte = r; });
  const s = ouvrir(L());
  s.joindre(L());
  s.modifier(L({ aVoir: [f(1)] })); await tour();
  s.modifier(L({ dejavu: [f(1, 'adore')] }));
  expect(mockServeur.envois).toBe(1);
  ouvrirPorte(); mockServeur.porte = null; await tour(); await tour();
  expect(mockServeur.listes.aVoir).toEqual([]);
  expect(mockServeur.listes.dejavu.map(x => [x.id, x.avis])).toEqual([[1, 'adore']]);
});

test('un envoi sans réponse est abandonné puis refait', async () => {
  mockServeur.porte = new Promise(() => {});
  const s = ouvrir(L());
  s.joindre(L());
  s.modifier(L({ aVoir: [f(1)] })); await tour();
  mockServeur.porte = null;
  jest.advanceTimersByTime(45000); await tour();
  jest.advanceTimersByTime(5000); await tour();
  expect(ids(mockServeur.listes.aVoir)).toEqual([1]);
});

test('rien ne part avant d avoir joint le compte, ni après l arrêt', async () => {
  const s = ouvrir(L(), { ops: [{ cle: 'movie:9', liste: 'aVoir', film: f(9) }] });
  s.modifier(L({ aVoir: [f(9), f(1)] })); await tour();
  expect(mockServeur.envois).toBe(0);
  s.arreter();
  s.envoyer(); await tour();
  expect(mockServeur.envois).toBe(0);
  expect(lireAttente('u1').map(o => o.cle)).toEqual(['movie:9', 'movie:1']);
});

test('déconnexion : tout part, sauf ce qui attend quand elle n est pas voulue', () => {
  const remplir = () => {
    localStorage.setItem('swochi_compte_u1', '{}');
    localStorage.setItem('swochi_listes_attente_u1', '[1]');
    localStorage.setItem('swochi_suivi_u1', '{"tv:1":{"maj":1}}');
    localStorage.setItem('swochi_listesPerso_u1', '{"l1":{"maj":1,"attente":true}}');
    localStorage.setItem('swochi_suivi_invite', '{}');
    localStorage.setItem('swochi_theme', 'dark');
  };
  const restantes = () => Object.keys(localStorage).sort();
  remplir(); effacerCopies(true);
  expect(restantes()).toEqual(['swochi_listesPerso_u1', 'swochi_listes_attente_u1', 'swochi_suivi_invite', 'swochi_theme']);
  remplir(); effacerCopies();
  expect(restantes()).toEqual(['swochi_suivi_invite', 'swochi_theme']);
});
