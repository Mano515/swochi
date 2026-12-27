import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';
import MesFilms from './MesFilms';
import GenreScroll from './GenreScroll';
import {
  FILTRES_DEFAUT,
  nbFiltresActifs,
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
  expect(onNoter).toHaveBeenCalledWith(550, 'adore');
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
