// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';

// Les appels TMDB sont simulés : une clé factice suffit, sans dépendre du .env du poste.
process.env.REACT_APP_TMDB_KEY = process.env.REACT_APP_TMDB_KEY || "essai";

// Les écrans retiennent onglets, tris et filtres : chaque test repart de zéro.
afterEach(() => require("./memoire").oublierMemoire());
