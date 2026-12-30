import { differences, ecrireAttente, lireAttente, rejouer } from './partage';

jest.mock('./firebase', () => ({ auth: {}, db: {} }));
jest.mock('firebase/firestore', () => ({}));

const f = (id, avis) => ({ id, title: `T${id}`, ...(avis ? { avis } : {}) });
const L = (o = {}) => ({ aVoir: [], enCours: [], dejavu: [], pasInteresse: [], ...o });

test('hors ligne : ajout, déplacement, avis et retrait sont rejoués sur les listes du compte', () => {
  const avant = L({ aVoir: [f(1), f(2)], dejavu: [f(3)] });
  const apres = L({ aVoir: [f(2)], enCours: [{ ...f(9), mediaType: 'tv' }], dejavu: [f(3, 'adore'), f(1)] });
  const ops = differences(avant, apres);
  expect(ops).toHaveLength(3);
  // Entre-temps, un autre appareil a ajouté le titre 5 : il ne doit pas être perdu.
  const res = rejouer(L({ aVoir: [f(1), f(2), f(5)], dejavu: [f(3)] }), ops);
  expect(res.aVoir.map(x => x.id)).toEqual([2, 5]);
  expect(res.enCours.map(x => x.id)).toEqual([9]);
  expect(res.dejavu.map(x => [x.id, x.avis])).toEqual([[3, 'adore'], [1, undefined]]);
  expect(rejouer(avant, differences(avant, L({ aVoir: [f(2)] })))).toEqual(L({ aVoir: [f(2)] }));
});

test('un film et une série de même numéro restent distincts, rien à rejouer sans changement', () => {
  const tv = { ...f(1), mediaType: 'tv' };
  expect(differences(L({ aVoir: [f(1)] }), L({ aVoir: [f(1), tv] }))).toEqual([{ cle: 'tv:1', liste: 'aVoir', film: tv }]);
  const l = L({ aVoir: [f(1), f(1)] });
  expect(differences(l, l)).toEqual([]);
  expect(rejouer(l, [])).toBe(l);
});

test('la file d attente est propre à chaque compte et résiste à un contenu illisible', () => {
  ecrireAttente('a', [{ cle: 'movie:1', liste: null }]);
  expect(lireAttente('a')).toHaveLength(1);
  expect(lireAttente('b')).toEqual([]);
  ecrireAttente('a', []);
  expect(localStorage.getItem('swochi_listes_attente_a')).toBeNull();
  localStorage.setItem('swochi_listes_attente_b', '{non');
  expect(lireAttente('b')).toEqual([]);
});
