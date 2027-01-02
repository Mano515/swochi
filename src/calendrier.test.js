import { datesFilm, evenementsAVenir, grouperParJour, libelleJour, titresDuCalendrier } from './calendrierDonnees';
import { rappelsAProgrammer } from './notifications';

jest.mock('./firebase', () => ({ auth: {}, db: {} }));
jest.mock('firebase/firestore', () => ({}));

const film  = (id, annee) => ({ id, title: `Film ${id}`, release_date: annee });
const serie = (id, title = `Série ${id}`) => ({ id, title, mediaType: 'tv', release_date: '2020' });
const ep = (date, saison, episode) => ({ date, genre: 'episode', saison, episode, nom: `Épisode ${episode}` });

test('seuls les titres qui peuvent encore sortir sont vérifiés, sans doublon', () => {
  const t = titresDuCalendrier({ enCours: [serie(1), film(2, '2026')], aVoir: [serie(1), serie(3), film(4, '1999'), film(5, '2025'), film(6, ''), film(7, '2027')] }, {}, 2026);
  expect(t.map(x => [x.film.id, x.debutSeul])).toEqual([[1, false], [3, true], [5, false], [6, false], [7, false]]);
});

test('dates françaises en salle et en numérique, sinon la date générale', () => {
  const r = (iso, l) => ({ iso_3166_1: iso, release_dates: l.map(([type, d]) => ({ type, release_date: `${d}T00:00:00.000Z` })) });
  expect(datesFilm({ release_date: '2026-12-01', release_dates: { results: [r('US', [[3, '2026-12-01']]), r('FR', [[1, '2027-01-02'], [3, '2027-01-13'], [4, '2027-05-13']])] } }))
    .toEqual([{ date: '2027-01-13', genre: 'cinema' }, { date: '2027-05-13', genre: 'numerique' }]);
  expect(datesFilm({ release_date: '2027-02-01' })).toEqual([{ date: '2027-02-01', genre: 'sortie' }]);
  expect(datesFilm({})).toEqual([]);
});

test('à venir : passé exclu, série à voir limitée au début de saison, saison entière regroupée', () => {
  const titres = [{ film: serie(1, 'B'), debutSeul: false }, { film: serie(2, 'A'), debutSeul: true }];
  const connus = {
    'tv:1': { ev: [ep('2026-12-29', 3, 1), ep('2026-12-30', 3, 2), ep('2027-01-02', 3, 3), ep('2027-01-02', 3, 4)] },
    'tv:2': { ev: [ep('2027-01-02', 1, 1), ep('2027-01-09', 1, 2)] },
  };
  const jours = grouperParJour(evenementsAVenir(titres, connus, '2026-12-30'));
  expect(jours.map(j => [j.date, j.lignes.map(l => `${l.film.title} ${l.texte}`)])).toEqual([
    ['2026-12-30', ['B S3 E2']],
    ['2027-01-02', ['A S1 E1', 'B S3 E3 à E4 · 2 épisodes']],
  ]);
});

test('libellés de jours', () => {
  expect(libelleJour('2026-12-31', '2026-12-31')).toBe("Aujourd'hui");
  expect(libelleJour('2027-01-01', '2026-12-31')).toBe('Demain');
  expect(libelleJour('2027-01-02', '2026-12-31')).toBe('Samedi 2 janvier 2027');
});

test('rappels : un par jour, à 10 h, ni dans le passé, ni au-delà de 60 jours, ni pour un épisode vu', () => {
  const e = (date, titre, n) => ({ ...ep(date, 1, n), cle: titre, film: serie(1, titre) });
  const r = rappelsAProgrammer(
    [e('2026-12-30', 'Ce matin', 1), e('2027-01-02', 'A', 1), e('2027-01-02', 'B', 2), e('2027-01-03', 'Vu', 1), e('2027-06-01', 'Loin', 1)],
    x => x.cle === 'Vu', new Date(2026, 11, 30, 14));
  expect(r).toHaveLength(1);
  expect(r[0]).toMatchObject({ id: 20270102, title: "2 sorties aujourd'hui", body: 'A, S1 E1\nB, S1 E2' });
  expect(r[0].schedule.at).toEqual(new Date(2027, 0, 2, 10));
});
