import { render, screen, fireEvent } from '@testing-library/react';
import App from './App';
import MesFilms from './MesFilms';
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

test('MesFilms affiche les icônes SVG dans Déplacer vers et déclenche les actions', () => {
  const film = {
    id: 550,
    title: 'Fight Club',
    poster_path: '/poster.jpg',
    release_date: '1999-10-15',
    vote_average: 8.4,
    overview: 'Synopsis de test',
  };
  const onDeplacer = jest.fn();
  const onSupprimer = jest.fn();

  render(
    <MesFilms
      listes={{ aVoir: [film], dejavu: [], pasInteresse: [] }}
      onDeplacer={onDeplacer}
      onSupprimer={onSupprimer}
      isGuest={true}
    />
  );

  fireEvent.click(screen.getByLabelText(/voir les détails de fight club/i));
  const btnDejaVu = screen.getByRole('button', { name: /déjà vu/i });
  expect(btnDejaVu.innerHTML).toContain('<svg');

  fireEvent.click(btnDejaVu);
  expect(onDeplacer).toHaveBeenCalledWith(film, 'aVoir', 'dejavu');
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
