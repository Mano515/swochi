import { adresseTitre, lireAdresse } from './adresses';

test('adresses : écrans, titres partagés, invitations, et rien pour le reste', () => {
  expect(lireAdresse('/')).toEqual({});
  expect(lireAdresse('/listes/')).toEqual({ onglet: 'mesfilms' });
  expect(lireAdresse('/serie/1396-breaking-bad')).toEqual({ titre: { id: 1396, mediaType: 'tv' } });
  expect(lireAdresse('/film/abc')).toEqual({});
  expect(lireAdresse('/ajouter/@Zoe_1')).toEqual({ onglet: 'match', pseudo: 'zoe_1' });
  expect(lireAdresse('/ajouter/%E0%A4%A')).toEqual({ onglet: 'match' });
  expect(lireAdresse('/ajouter/a%2Fb')).toEqual({ onglet: 'match' });
  expect(lireAdresse('/constructor')).toEqual({});
  expect(adresseTitre({ id: 5, mediaType: 'movie' })).toBe('/film/5');
});
