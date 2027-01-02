import { correspond, FILTRES_DEFAUT, lireFiltres, nbFiltresActifs, paramsDiscover } from './filtres';
import { titresDeSauvegarde } from './importDonnees';

jest.mock('./firebase', () => ({ auth: {}, db: {} })); // pas de clé chez GitHub

test('genres : au moins un, tous, et genres masqués', () => {
  const f = { ...FILTRES_DEFAUT, genres: ['18', '80'], sansGenres: ['27'] };
  expect(paramsDiscover(f, 1, 'x').get('with_genres')).toBe('18|80');
  expect(paramsDiscover({ ...f, tousGenres: true }, 1, 'x').get('with_genres')).toBe('18,80');
  expect(paramsDiscover(f, 1, 'x').get('without_genres')).toBe('27');
  expect(nbFiltresActifs(f)).toBe(3);
  const film = genre_ids => ({ release_date: '2000-01-01', vote_average: 8, genre_ids });
  expect(correspond(film([18]), f)).toBe(true);
  expect(correspond(film([18]), { ...f, tousGenres: true })).toBe(false);
  expect(correspond(film([18, 27]), f)).toBe(false);
});

test('filtres enregistrés avant ces options : toujours lisibles', () => {
  localStorage.setItem('swochi_filtres', JSON.stringify({ genres: [18], pays: [] }));
  expect(lireFiltres()).toMatchObject({ genres: ['18'], sansGenres: [], tousGenres: false });
  localStorage.clear();
});

test('une sauvegarde garde les séries en pause, sans valeur inconnue', () => {
  const s = etat => titresDeSauvegarde({ listes: { enCours: [{ id: 1, title: 'A', mediaType: 'tv' }] }, suivi: { 'tv:1': { etat } } })[0].extras?.etat;
  expect(s('pause')).toBe('pause');
  expect(s('nimporte')).toBeUndefined();
});
