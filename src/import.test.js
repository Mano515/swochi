import { alignerEpisodes, choisirResultat, creerSauvegarde, fusionnerImport, resumer, titresDeSauvegarde } from './importDonnees';
import { jourDe, lireCsv, lireFichiers } from './lectureImport';

jest.mock('./firebase', () => ({ auth: {}, db: {} }));
jest.mock('firebase/firestore', () => ({}));

const lire = (...f) => lireFichiers(f.map(([nom, texte]) => ({ nom, texte })));
const VIDES = { aVoir: [], enCours: [], pasInteresse: [], dejavu: [] };

test('CSV : guillemets, virgules, retours à la ligne, BOM', () => {
  const { entetes, lignes } = lireCsv('\uFEFFa,b\r\n"x, ""y""","l1\nl2"\r\n\r\n1,\n');
  expect(entetes).toEqual(['a', 'b']);
  expect(lignes).toEqual([{ a: 'x, "y"', b: 'l1\nl2' }, { a: '1', b: '' }]);
});

test('dates : jour simple conservé, heure UTC passée en heure locale, valeurs fantaisistes ignorées', () => {
  expect(jourDe('2024-02-10')).toBe('2024-02-10');
  expect(jourDe('0001-01-01')).toBe('');
  expect(jourDe('unknown')).toBe('');
  const d = new Date('2024-02-10T23:30:00Z');
  const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  expect(jourDe('2024-02-10 23:30:00')).toBe(local);
  expect(jourDe('2024-02-10T23:30:00Z')).toBe(local);
});

test('Letterboxd : la date de saisie n est pas une date de visionnage, dossiers annexes ignorés', () => {
  const r = lire(
    ['x/watched.csv', 'Date,Name,Year,Letterboxd URI\n2023-01-01,"Crouching Tiger, Hidden Dragon",2000,u\n2023-01-01,Heat,1995,u'],
    ['x/diary.csv', 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2023-05-02,Heat,1995,u,4.5,,,2023-05-01'],
    ['x/watchlist.csv', 'Date,Name,Year,Letterboxd URI\n2023-01-01,Akira,1988,u'],
    ['x/deleted/diary.csv', 'Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2023-05-02,Nope,2022,u,4.5,,,2023-05-01'],
  );
  expect(r.sources).toEqual(['Letterboxd']);
  expect(r.titres.map(t => [t.titre, t.vu, t.date, t.aVoir, t.note])).toEqual([
    ['Crouching Tiger, Hidden Dragon', true, '', false, null], ['Heat', true, '2023-05-01', false, 9], ['Akira', false, '', true, null]]);
});

test('TV Time, demande RGPD et export de l appli', () => {
  const v2 = 'created_at,key,s_id,is_for_later,s_no,ep_no,ep_id,series_name,season_number,episode_number\n'
    + '2021-11-12 12:00:00,tracking-stats,,,,,,,,\n2024-11-02 12:00:00,watch-episode-1,413526,,1,5,9,Treason,1,5\n'
    + '2024-12-02 12:00:00,rewatch-episode-1,413526,,1,5,9,Treason,1,5\n2024-11-02 12:00:00,user-series-2,99,true,,,,Later,,\n2024-11-02 12:00:00,user-series-3,413526,false,,,,Treason,,';
  const v1 = 'type,entity_type,movie_name,created_at\nwatch,movie,Heat,2020-01-02 12:00:00\ntowatch,movie,Akira,2020-01-02 12:00:00\nfollow,user,,2020-01-02 12:00:00';
  const r = lire(['tracking-prod-records-v2.csv', v2], ['tracking-prod-records.csv', v1]);
  expect(r.titres).toMatchObject([
    { type: 'tv', titre: 'Treason', ids: { tvdb: 413526 }, episodes: [{ saison: 1, episode: 5, date: '2024-11-02' }], aVoir: false },
    { type: 'tv', titre: 'Later', episodes: [], aVoir: true },
    { type: 'movie', titre: 'Heat', vu: true, date: '2020-01-02' }, { type: 'movie', titre: 'Akira', vu: false, aVoir: true }]);

  const r2 = lire(
    ['a.csv', 'series_tvdb_id,series_imdb_id,series_uuid,title,season,episode,tvdb_id,is_watched,watched_at,rewatch_count,special\n346328,,u,Elite,1,1,6,true,2019-10-04 12:00:00,0,false\n346328,,u,Elite,6,1,9,false,,0,false'],
    ['b.csv', 'uuid,tvdb_id,imdb_id,title,year,created_at,watched_at,is_watched,rewatch_count\nu,1,tt1396484,It,2017,2019-09-10T08:01:29Z,2019-09-10T12:01:29Z,true,0\nu,2,-1,Dune,2021,2019-09-10T08:01:29Z,,false,0'],
    ['c.csv', 'uuid,tvdb_id,imdb_id,title,status,created_at\nu,346328,,Elite,continuing,x\nu,5,,Carter,not_started_yet,x'],
    ['d.json', JSON.stringify([{ id: { tvdb: 7, imdb: null }, title: 'Divorce', status: 'continuing', seasons: [{ number: 1, episodes: [{ number: 1, is_watched: true, watched_at: null }, { number: 2, is_watched: false }] }] }])],
  );
  expect(r2.titres.map(t => [t.titre, t.ids, t.vu ?? t.episodes.length, t.aVoir])).toEqual([
    ['Elite', { tvdb: 346328 }, 1, false], ['It', { imdb: 'tt1396484' }, true, false], ['Dune', {}, false, true], ['Carter', { tvdb: 5 }, 0, true], ['Divorce', { tvdb: 7 }, 1, false]]);
});

test('Trakt : historique, séries vues, liste à voir, notes', () => {
  const show = { title: 'Dark', year: 2017, ids: { trakt: 1, tmdb: 70523 } };
  const movie = { title: 'Heat', year: 1995, ids: { tmdb: 949 } };
  const r = lire(
    ['history.json', JSON.stringify([{ id: 5, watched_at: '2024-01-05T12:00:00.000Z', action: 'watch', type: 'episode', show, episode: { season: 1, number: 2 } }, { watched_at: '2024-01-06T12:00:00.000Z', type: 'movie', movie }])],
    ['watched-shows.json', JSON.stringify([{ plays: 2, last_watched_at: 'x', show, seasons: [{ number: 1, episodes: [{ number: 1, last_watched_at: '2024-01-04T12:00:00.000Z' }, { number: 2, last_watched_at: '2024-02-05T12:00:00.000Z' }] }] }])],
    ['ratings-movies.json', JSON.stringify([{ rated_at: '2024-01-06T12:00:00.000Z', rating: 10, type: 'movie', movie }])],
    ['watchlist.json', JSON.stringify([{ listed_at: '2024-01-06T12:00:00.000Z', type: 'show', show: { title: 'Lost', year: 2004, ids: { tmdb: 4607 } } }])],
  );
  expect(r.titres).toMatchObject([
    { titre: 'Dark', ids: { tmdb: 70523 }, episodes: [{ saison: 1, episode: 1, date: '2024-01-04' }, { saison: 1, episode: 2, date: '2024-01-05' }] },
    { titre: 'Heat', vu: true, note: 10 }, { titre: 'Lost', aVoir: true }]);
  expect(lire(['notes.csv', 'a,b\n1,2'], ['x.json', '{"a":1}'])).toMatchObject({ reconnus: 0, titres: [] });
});

test('recherche : titre exact et année proche, sinon rien plutôt qu un titre au hasard', () => {
  const R = [{ id: 1, title: 'It Follows', release_date: '2014-01-01' }, { id: 2, title: 'It', release_date: '1990-01-01' }, { id: 3, title: 'It', release_date: '2017-01-01' }];
  expect(choisirResultat(R, 'It', 2017).id).toBe(3);
  expect(choisirResultat(R, 'It', 2016).id).toBe(3);
  expect(choisirResultat(R, 'Autre', null)).toBeNull();
  expect(choisirResultat([{ id: 4, name: 'Élite !', first_air_date: '2018-01-01' }], 'Elite', null).id).toBe(4);
});

test('numéros d épisodes : identiques, continus chez TMDB, ou absents', () => {
  const s = (...n) => n.map(episode => ({ episode }));
  const e = (...n) => n.map(episode => ({ saison: 3, episode, date: '' }));
  expect(alignerEpisodes(e(1, 2), s(1, 2, 3))).toMatchObject({ episodes: [{ episode: 1 }, { episode: 2 }], perdus: 0 });
  expect(alignerEpisodes(e(1, 2), s(78, 79, 80))).toMatchObject({ episodes: [{ episode: 78 }, { episode: 79 }], perdus: 0 });
  expect(alignerEpisodes(e(3, 4), s(1, 2, 3))).toMatchObject({ episodes: [{ episode: 3 }], perdus: 1 });
});

test('fusion : rien n est écrasé, un titre vu quitte À voir, une série finie va dans Déjà vu', () => {
  const film = (id, x = {}) => ({ id, title: `F${id}`, ...x });
  const listes = { ...VIDES, aVoir: [film(1), film(2)], dejavu: [film(3, { avis: 'bof' })], enCours: [film(9, { mediaType: 'tv' })] };
  const entrees = { 'movie:3': { id: 3, type: 'movie', vuLe: '2020-01-01', maj: 5 }, 'tv:9': { id: 9, type: 'tv', vus: { 1: { 1: '2020-02-02' } }, maj: 7 } };
  const m = (id, x) => ({ type: 'movie', film: film(id), vu: true, date: '2024-01-01', note: 10, aVoir: false, ...x });
  const tv = (id, x) => ({ type: 'tv', film: film(id, { mediaType: 'tv' }), episodes: [{ saison: 1, episode: 1, date: '2024-01-01' }, { saison: 1, episode: 2, date: '' }], aVoir: false, ...x });
  const r = fusionnerImport(listes, entrees, [m(1), m(3), m(4, { vu: false, aVoir: true }), m(5, { vu: false, note: 8 }), tv(9), tv(10, { terminee: true })], 1000);
  expect(r.listes.aVoir.map(f => f.id)).toEqual([2, 4]);
  expect(r.listes.dejavu.map(f => [f.id, f.avis])).toEqual([[3, 'bof'], [1, 'adore'], [10, undefined]]);
  expect(r.suivi['movie:3']).toBeUndefined();
  expect(r.suivi['movie:1']).toMatchObject({ vuLe: '2024-01-01', attente: true, maj: 1000 });
  expect(r.suivi['tv:9'].vus).toEqual({ 1: { 1: '2020-02-02', 2: '' } });
  // Réimporter la même chose ne change plus rien
  const e2 = { ...entrees, ...r.suivi };
  expect(Object.keys(fusionnerImport(r.listes, e2, [m(1), tv(9), tv(10, { terminee: true })], 2000).suivi)).toEqual([]);
});

test('sauvegarde Swochi : aller-retour complet dans un compte vide', () => {
  const f = x => ({ poster_path: '/a.jpg', release_date: '2020', vote_average: 7.5, ...x }); // comme compacterFilm les range
  const listes = { ...VIDES, dejavu: [f({ id: 1, title: 'A', avis: 'aime' })], enCours: [f({ id: 2, title: 'B', mediaType: 'tv' })], pasInteresse: [f({ id: 3, title: 'C' })] };
  const entrees = { 'movie:1': { id: 1, type: 'movie', vuLe: '2024-01-01', maj: 1, attente: true }, 'tv:2': { id: 2, type: 'tv', vus: { 1: { 1: '2024-01-02', 2: '' } }, maj: 1 } };
  const lu = lire(['swochi.json', JSON.stringify(creerSauvegarde('x', listes, entrees))]);
  const trouves = titresDeSauvegarde(lu.sauvegarde);
  expect(resumer(trouves)).toMatchObject({ films: 1, series: 1, episodes: 2 });
  const r = fusionnerImport(VIDES, {}, trouves);
  expect(r.listes).toEqual(listes);
  expect(r.suivi['tv:2'].vus).toEqual(entrees['tv:2'].vus);
  expect(r.suivi['movie:1'].vuLe).toBe('2024-01-01');
});
