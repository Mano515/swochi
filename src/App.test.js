import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';
import MesFilms from './MesFilms';
import GenreScroll from './GenreScroll';
import MovieCard from './MovieCard';
import { construireGalerie } from './mediaImages';
import {
  FILTRES_DEFAUT,
  cleMedia,
  nbFiltresActifs,
  normaliserMedia,
  paramsDiscover,
  correspond,
  lireFiltres,
} from './filtres';

jest.mock('./firebase', () => ({
  auth: {},
  db: {},
}));

jest.mock('firebase/auth', () => ({
  // App attend une fonction de désabonnement en retour : sans elle,
  // le démontage lève « unsubscribe is not a function ». Fonction simple et
  // non jest.fn() : `resetMocks`, activé par défaut chez CRA, effacerait
  // l'implémentation d'un mock avant chaque test.
  onAuthStateChanged: () => () => {},
  signOut: jest.fn(),
  GoogleAuthProvider: jest.fn(),
  signInWithPopup: jest.fn(),
  signInWithCredential: jest.fn(),
}));

jest.mock('firebase/firestore', () => ({
  doc: jest.fn(),
  setDoc: jest.fn(),
  getDoc: jest.fn(),
  updateDoc: jest.fn(),
  runTransaction: jest.fn(),
}));

test('affiche le titre SWOCHI', () => {
  render(<App />);
  expect(screen.getByText(/swochi/i)).toBeInTheDocument();
});

test('MesFilms ouvre FicheFilm avec icônes SVG, tirage au sort et avis Déjà vu', () => {
  const film1 = {
    id: 550,
    title: 'Fight Club',
    poster_path: '/poster.jpg',
    release_date: '1999',
    vote_average: 8.4,
  };
  const film2 = {
    id: 27205,
    title: 'Inception',
    poster_path: '/poster2.jpg',
    release_date: '2010',
    vote_average: 8.3,
  };
  const onDeplacer = jest.fn();
  const onSupprimer = jest.fn();
  const onNoter = jest.fn();

  render(
    <MesFilms
      listes={{ aVoir: [film1, film2], dejavu: [film1], pasInteresse: [] }}
      onDeplacer={onDeplacer}
      onSupprimer={onSupprimer}
      onNoter={onNoter}
      isGuest={true}
    />
  );

  // Tirage au sort solo sur « À voir »
  fireEvent.click(screen.getByRole('button', { name: /ce soir je regarde quoi/i }));
  expect(screen.getByText(/tirage du soir/i)).toBeInTheDocument();

  // Ouvrir FicheFilm et déplacer
  fireEvent.click(screen.getByLabelText(/voir les détails de fight club/i));
  const btnDejaVu = screen.getByRole('button', { name: /déjà vu/i });
  expect(btnDejaVu.innerHTML).toContain('<svg');
  fireEvent.click(btnDejaVu);
  expect(onDeplacer).toHaveBeenCalledWith(film1, 'aVoir', 'dejavu');

  // Onglet Déjà vu : noter un film
  fireEvent.click(screen.getByRole('tab', { name: /déjà vu/i }));
  fireEvent.click(screen.getByLabelText(/voir les détails de fight club/i));
  fireEvent.click(screen.getByRole('button', { name: /coup de cœur/i }));
  expect(onNoter).toHaveBeenCalledWith('movie:550', 'adore');
});

test('MesFilms gère les séries, l onglet En cours, le filtre Tous/Films/Séries et les collisions d ID TMDB', () => {
  const film = {
    id: 1396,
    title: 'Film homonyme',
    poster_path: '/f.jpg',
    release_date: '2005',
    vote_average: 7.2,
  };
  const serie = {
    id: 1396,
    mediaType: 'tv',
    title: 'Breaking Bad',
    poster_path: '/bb.jpg',
    release_date: '2008',
    vote_average: 8.9,
  };
  const onNoter = jest.fn();

  render(
    <MesFilms
      listes={{ aVoir: [film, serie], enCours: [serie], dejavu: [], pasInteresse: [] }}
      onDeplacer={() => {}}
      onSupprimer={() => {}}
      onNoter={onNoter}
      isGuest={false}
    />
  );

  // Les deux apparaissent dans « Tous » malgré le même ID TMDB
  expect(screen.getByText('Film homonyme')).toBeInTheDocument();
  expect(screen.getByText('Breaking Bad')).toBeInTheDocument();

  // Filtrer sur Séries uniquement
  fireEvent.click(screen.getByRole('button', { name: /^séries$/i }));
  expect(screen.queryByText('Film homonyme')).not.toBeInTheDocument();
  expect(screen.getByText('Breaking Bad')).toBeInTheDocument();

  // Basculer sur l'onglet En cours et noter la série
  fireEvent.click(screen.getByRole('tab', { name: /en cours/i }));
  fireEvent.click(screen.getByLabelText(/voir les détails de breaking bad/i));
  fireEvent.click(screen.getByRole('button', { name: /coup de cœur/i }));
  expect(onNoter).toHaveBeenCalledWith('tv:1396', 'adore');
});

test('filtres TV : paramsDiscover TV, cleMedia et pastille statutTv dans GenreScroll', () => {
  const fTv = {
    ...FILTRES_DEFAUT,
    statutTv: '3',
    annees: [2015, 2024],
    noteMin: 8,
    duree: [90, 120],
    prix: ['oscars'],
  };
  // Sur TV, duree et prix ne sont pas comptés ni envoyés à TMDB
  expect(nbFiltresActifs(fTv, 'tv')).toBe(3);

  const params = paramsDiscover(fTv, 1, 'CLE_TEST', 'tv');
  expect(params.get('with_status')).toBe('3');
  expect(params.get('first_air_date.gte')).toBe('2015-01-01');
  expect(params.get('first_air_date.lte')).toBe('2024-12-31');
  expect(params.get('with_runtime.gte')).toBeNull();
  expect(params.get('vote_count.gte')).toBe('150');

  const tvItem = normaliserMedia({ id: 1396, name: 'Breaking Bad', first_air_date: '2008-01-20', poster_path: '/bb.jpg' }, 'tv');
  expect(tvItem.title).toBe('Breaking Bad');
  expect(cleMedia(tvItem)).toBe('tv:1396');
  expect(cleMedia({ id: 1396, title: 'Film' })).toBe('movie:1396');

  const onRetirer = jest.fn();
  render(
    <GenreScroll
      genres={[{ id: 18, name: 'Drame' }]}
      genresChoisis={[]}
      filtres={fTv}
      mediaType="tv"
      onBasculer={() => {}}
      onRetirerFiltre={onRetirer}
    />
  );
  const chipStatut = screen.getByRole('button', { name: /retirer le filtre terminées/i });
  expect(chipStatut).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /oscars/i })).not.toBeInTheDocument();
  fireEvent.click(chipStatut);
  expect(onRetirer.mock.calls[0][0](fTv).statutTv).toBe('');
});

test('GenreScroll affiche les pastilles de filtres actifs et les retire en un clic', () => {
  const filtres = {
    ...FILTRES_DEFAUT,
    plateformes: ['8'],
    noteMin: 7.5,
  };
  const onRetirerFiltre = jest.fn();

  render(
    <GenreScroll
      genres={[{ id: 28, name: 'Action' }]}
      genresChoisis={[]}
      filtres={filtres}
      onBasculer={() => {}}
      onRetirerFiltre={onRetirerFiltre}
    />
  );

  const chipNetflix = screen.getByRole('button', { name: /retirer le filtre netflix/i });
  expect(chipNetflix).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /retirer le filtre ★ 7\.5\+/i })).toBeInTheDocument();

  fireEvent.click(chipNetflix);
  expect(onRetirerFiltre).toHaveBeenCalledTimes(1);
  const next = onRetirerFiltre.mock.calls[0][0](filtres);
  expect(next.plateformes).toEqual([]);
  expect(next.noteMin).toBe(7.5);
});

test('filtres : comptage, paramètres plateformes FR et filtrage palmarès', () => {
  const f = {
    ...FILTRES_DEFAUT,
    genres: ['28'],
    plateformes: ['8', '119'],
    noteMin: 7.5,
  };
  expect(nbFiltresActifs(f)).toBe(4);

  const params = paramsDiscover(f, 2, 'CLE_TEST');
  expect(params.get('with_watch_providers')).toBe('8|119');
  expect(params.get('with_watch_monetization_types')).toBe('flatrate');
  expect(params.get('watch_region')).toBe('FR');
  expect(params.get('vote_count.gte')).toBe('300');

  expect(correspond({
    release_date: '2020-05-01',
    vote_average: 8.1,
    runtime: 120,
    genre_ids: [28, 18],
    origin_country: ['FR'],
    plateformes: [8],
  }, f)).toBe(true);

  expect(correspond({
    release_date: '2020-05-01',
    vote_average: 8.1,
    runtime: 120,
    genre_ids: [28],
    origin_country: ['FR'],
    plateformes: [337],
  }, f)).toBe(false);
});

test('lireFiltres retombe sur les valeurs par défaut si le JSON est corrompu', () => {
  localStorage.setItem('swochi_filtres', '{invalide');
  expect(lireFiltres()).toEqual(FILTRES_DEFAUT);
  localStorage.removeItem('swochi_filtres');
});

test('construireGalerie priorise les scènes sans texte, déduplique et plafonne à 5 images', () => {
  const film = { id: 550, poster_path: '/p0.jpg', backdrop_path: '/b0.jpg' };
  const galerie = construireGalerie(film, {
    backdrops: [
      { file_path: '/b_texte.jpg', iso_639_1: 'en', vote_count: 100 },
      { file_path: '/b0.jpg', iso_639_1: null, vote_count: 50 },
      { file_path: '/b1.jpg', iso_639_1: null, vote_count: 40 },
      { file_path: '/b2.jpg', iso_639_1: null, vote_count: 80 },
      { file_path: '/b3.jpg', iso_639_1: null, vote_count: 10 },
      { file_path: '/b4.jpg', iso_639_1: null, vote_count: 5 },
    ],
    posters: [],
  });
  expect(galerie).toHaveLength(5);
  expect(galerie.map(g => g.path)).toEqual(['/p0.jpg', '/b0.jpg', '/b2.jpg', '/b1.jpg', '/b3.jpg']);
});

test('MovieCard permet de naviguer dans la galerie au tap droite et gauche', () => {
  const film = {
    id: 999,
    title: 'Matrix',
    poster_path: '/matrix_poster.jpg',
    backdrop_path: '/matrix_scene.jpg',
    release_date: '1999',
    vote_average: 8.7,
  };
  render(<MovieCard film={film} onSwipe={() => {}} isTop={true} />);

  const carte = screen.getByRole('article', { name: /matrix/i });
  carte.getBoundingClientRect = () => ({ left: 0, width: 300, top: 0, height: 450, right: 300, bottom: 450 });

  const img = screen.getByAltText(/affiche du film : matrix/i);
  expect(img).toHaveAttribute('src', 'https://image.tmdb.org/t/p/w780/matrix_poster.jpg');

  // Tap sur le côté droit : passe à la photo de scène
  fireEvent.pointerDown(carte, { clientX: 240, clientY: 200 });
  fireEvent.pointerUp(carte, { clientX: 240, clientY: 200 });
  expect(img).toHaveAttribute('src', 'https://image.tmdb.org/t/p/w780/matrix_scene.jpg');

  // Tap sur le côté gauche : revient à l'affiche
  fireEvent.pointerDown(carte, { clientX: 40, clientY: 200 });
  fireEvent.pointerUp(carte, { clientX: 40, clientY: 200 });
  expect(img).toHaveAttribute('src', 'https://image.tmdb.org/t/p/w780/matrix_poster.jpg');
});
