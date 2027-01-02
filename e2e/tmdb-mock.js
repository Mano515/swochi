// Réponses TMDB enregistrées + pare-feu anti-production pour les tests E2E.

const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64"
);

export const FILMS_CATALOGUE = [
  {
    id: 27205,
    title: "Inception",
    original_title: "Inception",
    poster_path: "/inception.jpg",
    backdrop_path: "/inception_bg.jpg",
    release_date: "2010-07-16",
    vote_average: 8.4,
    genre_ids: [28, 878],
    overview: "Un voleur s'infiltre dans les reves.",
    runtime: 148,
    director: "Christopher Nolan",
    providers: [{ provider_id: 8, provider_name: "Netflix", logo_path: "/netflix.png" }],
  },
  {
    id: 550,
    title: "Fight Club",
    original_title: "Fight Club",
    poster_path: "/fightclub.jpg",
    backdrop_path: "/fightclub_bg.jpg",
    release_date: "1999-10-15",
    vote_average: 8.4,
    genre_ids: [18],
    overview: "Un employe insomniaque rencontre Tyler Durden.",
    runtime: 139,
    director: "David Fincher",
    providers: [{ provider_id: 337, provider_name: "Disney+", logo_path: "/disney.png" }],
  },
  {
    id: 157336,
    title: "Interstellar",
    original_title: "Interstellar",
    poster_path: "/interstellar.jpg",
    backdrop_path: "/interstellar_bg.jpg",
    release_date: "2014-11-05",
    vote_average: 8.5,
    genre_ids: [18, 878],
    overview: "Une expedition a travers un trou de ver.",
    runtime: 169,
    director: "Christopher Nolan",
    providers: [{ provider_id: 119, provider_name: "Prime Video", logo_path: "/prime.png" }],
  },
  {
    id: 194,
    title: "Le Fabuleux Destin d'Amélie Poulain",
    original_title: "Le Fabuleux Destin d'Amélie Poulain",
    poster_path: "/amelie.jpg",
    backdrop_path: "/amelie_bg.jpg",
    release_date: "2001-04-25",
    vote_average: 7.9,
    genre_ids: [35, 10749],
    overview: "Une jeune serveuse a Montmartre.",
    runtime: 122,
    director: "Jean-Pierre Jeunet",
    providers: [{ provider_id: 8, provider_name: "Netflix", logo_path: "/netflix.png" }],
  },
];

export const SERIES_CATALOGUE = [
  {
    id: 1396,
    name: "Breaking Bad",
    original_name: "Breaking Bad",
    poster_path: "/bb.jpg",
    backdrop_path: "/bb_bg.jpg",
    first_air_date: "2008-01-20",
    last_air_date: "2013-09-29",
    vote_average: 8.9,
    genre_ids: [18, 80],
    overview: "Un professeur de chimie bascule dans le trafic.",
    status: "Ended",
    number_of_seasons: 1,
    number_of_episodes: 3,
    seasons: [{ season_number: 1, episode_count: 3, name: "Saison 1" }],
    last_episode_to_air: { season_number: 1, episode_number: 3, air_date: "2008-02-10" },
    episodes: [
      { season_number: 1, episode_number: 1, name: "Chute libre", air_date: "2008-01-20", runtime: 58 },
      { season_number: 1, episode_number: 2, name: "Le Choix", air_date: "2008-01-27", runtime: 48 },
      { season_number: 1, episode_number: 3, name: "Dérapage", air_date: "2008-02-10", runtime: 48 },
    ],
    providers: [{ provider_id: 8, provider_name: "Netflix", logo_path: "/netflix.png" }],
  },
];

const GENRES_FILM = [
  { id: 28, name: "Action" },
  { id: 18, name: "Drame" },
  { id: 35, name: "Comédie" },
  { id: 878, name: "Science-Fiction" },
  { id: 10749, name: "Romance" },
];

const GENRES_TV = [
  { id: 18, name: "Drame" },
  { id: 80, name: "Crime" },
];

function repondreTmdb(urlStr) {
  const u = new URL(urlStr);
  const p = u.pathname.replace(/^\/3\//, "");

  if (p === "genre/movie/list") return { genres: GENRES_FILM };
  if (p === "genre/tv/list") return { genres: GENRES_TV };
  if (p === "discover/movie") return { page: 1, total_results: FILMS_CATALOGUE.length, results: FILMS_CATALOGUE };
  if (p === "discover/tv" || p === "trending/tv/week") return { page: 1, total_results: SERIES_CATALOGUE.length, results: SERIES_CATALOGUE };

  if (p === "search/multi" || p === "search/movie" || p === "search/tv") {
    const q = (u.searchParams.get("query") || "").toLowerCase();
    const films = p !== "search/tv"
      ? FILMS_CATALOGUE.filter(f => f.title.toLowerCase().includes(q)).map(f => ({ ...f, media_type: "movie" }))
      : [];
    const series = p !== "search/movie"
      ? SERIES_CATALOGUE.filter(s => s.name.toLowerCase().includes(q)).map(s => ({ ...s, media_type: "tv" }))
      : [];
    return { page: 1, results: [...films, ...series] };
  }

  const mImages = p.match(/^(movie|tv)\/(\d+)\/images$/);
  if (mImages) {
    return { backdrops: [{ file_path: "/scene1.jpg", iso_639_1: null, vote_count: 10 }], posters: [] };
  }

  const mReco = p.match(/^(movie|tv)\/(\d+)\/recommendations$/);
  if (mReco) {
    return { results: mReco[1] === "tv" ? SERIES_CATALOGUE : FILMS_CATALOGUE };
  }

  const mSeason = p.match(/^tv\/(\d+)\/season\/(\d+)$/);
  if (mSeason) {
    const s = SERIES_CATALOGUE.find(x => x.id === Number(mSeason[1])) || SERIES_CATALOGUE[0];
    return { season_number: Number(mSeason[2]), episodes: s.episodes };
  }

  const mFilm = p.match(/^movie\/(\d+)$/);
  if (mFilm) {
    const f = FILMS_CATALOGUE.find(x => x.id === Number(mFilm[1])) || FILMS_CATALOGUE[0];
    return {
      ...f,
      genres: f.genre_ids.map(id => GENRES_FILM.find(g => g.id === id)).filter(Boolean),
      credits: { crew: [{ job: "Director", id: 525, name: f.director }], cast: [{ id: 6193, name: "Acteur Test", character: "Cobb", profile_path: "/a.jpg" }] },
      videos: { results: [] },
      recommendations: { results: FILMS_CATALOGUE.filter(x => x !== f) },
      "watch/providers": { results: { FR: {
        flatrate: f.providers, rent: [{ provider_id: 2, provider_name: "Apple TV", logo_path: "/a.png" }],
        link: `https://www.themoviedb.org/movie/${f.id}/watch?locale=FR`,
      } } },
    };
  }

  if (/^person\/\d+$/.test(p)) {
    return {
      name: "Christopher Nolan", birthday: "1970-07-30", place_of_birth: "Londres", biography: "Réalisateur britannique.", known_for_department: "Directing",
      combined_credits: { cast: [], crew: FILMS_CATALOGUE.filter(f => f.director === "Christopher Nolan").map(f => ({ ...f, job: "Director", media_type: "movie" })) },
    };
  }

  const mTv = p.match(/^tv\/(\d+)$/);
  if (mTv) {
    const s = SERIES_CATALOGUE.find(x => x.id === Number(mTv[1])) || SERIES_CATALOGUE[0];
    return {
      ...s,
      genres: s.genre_ids.map(id => GENRES_TV.find(g => g.id === id)).filter(Boolean),
      created_by: [{ name: "Vince Gilligan" }],
      credits: { crew: [], cast: [{ name: "Bryan Cranston" }] },
      videos: { results: [] },
      "watch/providers": { results: { FR: { flatrate: s.providers } } },
    };
  }

  return { results: [] };
}

/** Installe les bouchons TMDB et le blocage strict de tout appel vers la production. */
export async function installerInterception(context) {
  const appelsProd = [];
  await context.route("**/*", route => {
    const url = route.request().url();
    const host = new URL(url).hostname;
    if (host === "127.0.0.1" || host === "localhost") {
      return route.continue();
    }
    if (host === "api.themoviedb.org") {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(repondreTmdb(url)),
      });
    }
    if (host === "image.tmdb.org" || host === "i.ytimg.com" || host === "www.gstatic.com") {
      return route.fulfill({ status: 200, contentType: "image/png", body: PNG_1X1 });
    }
    // Sonde de connexion du SDK Firebase quand le réseau tombe : sans donnée, coupée elle aussi.
    if (url.startsWith("https://www.google.com/images/cleardot.gif")) return route.abort("blockedbyclient");
    // Tout le reste est refusé : un hôte oublié ne doit pas passer inaperçu.
    appelsProd.push(url);
    return route.abort("blockedbyclient");
  });
  return appelsProd;
}
