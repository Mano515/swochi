/* Journal et statistiques, calculés sur le suivi et les listes. Aucun appel réseau. */

import { cleMedia } from "./filtres";

/** Un visionnage daté par épisode ou par film, du plus récent au plus ancien. */
export function visionnages(listes, entrees) {
  const films = new Map();
  for (const l of Object.values(listes)) for (const f of l) films.set(cleMedia(f), f);
  const res = [];
  for (const [cle, e] of Object.entries(entrees)) {
    const film = films.get(cle);
    if (!film) continue; // titre retiré des listes
    if (e.type === "movie") { if (e.vuLe) res.push({ date: e.vuLe, cle, film }); for (const date of e.revusLe || []) res.push({ date, cle, film, revu: true }); continue; }
    for (const [s, eps] of Object.entries(e.vus || {})) {
      for (const [n, date] of Object.entries(eps)) {
        const v = { cle, film, saison: Number(s), episode: Number(n) };
        if (date) res.push({ date, ...v });
        for (const d of e.revus?.[s]?.[n] || []) res.push({ date: d, ...v, revu: true });
      }
    }
  }
  return res.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.cle.localeCompare(b.cle) || a.saison - b.saison || a.episode - b.episode));
}

const plage = n => {
  const t = [];
  for (const x of n) {
    const d = t[t.length - 1];
    if (d && x === d[1] + 1) d[1] = x; else t.push([x, x]);
  }
  return t.map(([a, b]) => (a === b ? `E${a}` : `E${a} à E${b}`)).join(", ");
};

/** Jours du journal : les épisodes d'une série vus le même jour tiennent sur une ligne. */
export function parJour(vues) {
  const jours = [];
  for (const v of vues) {
    let j = jours[jours.length - 1];
    if (j?.date !== v.date) jours.push(j = { date: v.date, lignes: [] });
    const cle = `${v.cle}${v.saison === undefined ? "" : `|${v.saison}`}${v.revu ? "|revu" : ""}`;
    let l = j.lignes.find(x => x.id === cle);
    if (!l) j.lignes.push(l = { id: cle, film: v.film, saison: v.saison, revu: v.revu, episodes: [] });
    if (v.episode !== undefined) l.episodes.push(v.episode);
  }
  for (const j of jours) for (const l of j.lignes) l.texte = `${l.saison === undefined ? "Film" : `S${l.saison} ${plage(l.episodes)}`}${l.revu ? ", revu" : ""}`;
  return jours;
}

/** Visionnages sans date : ils comptent dans le total, pas dans le journal. */
function sansDate(listes, entrees) {
  const res = [];
  const deja = new Set();
  for (const f of listes.dejavu || []) {
    const cle = cleMedia(f);
    if (deja.has(cle)) continue;
    deja.add(cle);
    if (f.mediaType !== "tv" && !entrees[cle]?.vuLe) res.push({ cle, film: f });
  }
  const connus = new Set(Object.values(listes).flat().map(cleMedia));
  for (const [cle, e] of Object.entries(entrees)) {
    if (!connus.has(cle)) continue;
    for (const [s, eps] of Object.entries(e.vus || {})) for (const [n, date] of Object.entries(eps)) if (!date) res.push({ cle, saison: Number(s), episode: Number(n) });
  }
  return res;
}

const minutesDe = (v, metas) => (v.saison === undefined ? metas[v.cle]?.d : metas[v.cle]?.e) || 0;

function additionner(vues, metas) {
  const r = { films: 0, episodes: 0, minutes: 0, inconnus: new Set() };
  for (const v of vues) {
    if (v.saison === undefined) r.films++; else r.episodes++;
    const m = minutesDe(v, metas);
    r.minutes += m;
    if (!m) r.inconnus.add(v.cle);
  }
  return { ...r, inconnus: r.inconnus.size };
}

/** `annee` : nombre, ou null pour tout. Colonnes : mois de l'année, ou années. */
export function statistiques(vues, listes, entrees, metas, annee) {
  const retenues = annee ? vues.filter(v => v.date.startsWith(`${annee}-`)) : vues;
  const cles = annee
    ? Array.from({ length: 12 }, (_, i) => `${annee}-${String(i + 1).padStart(2, "0")}`)
    : anneesDe(vues).reverse().map(String);
  const groupes = new Map(cles.map(c => [c, []]));
  for (const v of retenues) groupes.get(v.date.slice(0, annee ? 7 : 4))?.push(v);
  return {
    total: additionner(annee ? retenues : [...retenues, ...sansDate(listes, entrees)], metas),
    colonnes: cles.map(cle => ({ cle, ...additionner(groupes.get(cle), metas) })),
  };
}

export function anneesDe(vues) {
  return [...new Set(vues.map(v => Number(v.date.slice(0, 4))))].sort((a, b) => b - a);
}

/** Titres dont la durée est utile aux statistiques. */
export function titresAMesurer(listes, entrees) {
  const res = new Map();
  for (const f of listes.dejavu || []) if (f.mediaType !== "tv") res.set(cleMedia(f), f);
  for (const l of Object.values(listes)) for (const f of l) {
    const e = entrees[cleMedia(f)];
    if (e && (e.vuLe || e.revusLe?.length || Object.keys(e.vus || {}).length)) res.set(cleMedia(f), f);
  }
  return [...res.values()];
}

export function formaterTemps(minutes) {
  if (minutes < 60) return `${Math.round(minutes)} min`;
  const h = Math.round(minutes / 60);
  if (h < 48) return `${h} h`;
  const j = Math.floor(h / 24);
  return h % 24 ? `${j} j ${h % 24} h` : `${j} j`;
}
