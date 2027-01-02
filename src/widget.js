/* Widget Android « Prochains épisodes » : l'appli lui laisse une file d'épisodes
   par série, il rend les épisodes cochés. Il marche donc sans réseau. Inerte sur le web. */

import { registerPlugin } from "@capacitor/core";
import { chargerDetailsMedia } from "./detailsMedia";
import { cleMedia, typeDe } from "./filtres";
import { estNatif } from "./native";
import { chargerSaison, estDiffuse, estVu, etatSerie, jourLocal } from "./suiviDonnees";

const Natif = registerPlugin("WidgetSuivi");
const SERIES_MAX = 6;
const FILE_MAX = 12;

/** Prochains épisodes dans l'ordre, sortis ou datés, à partir de celui à reprendre. */
export function fileEpisodes(saisons, depart, vus, dernierDiffuse, aujourdhui = jourLocal()) {
  const res = [];
  for (const e of saisons.flat()) {
    if (e.saison === depart.saison && e.episode < depart.episode) continue;
    if (estVu(vus, e.saison, e.episode)) continue;
    // Sans date : sorti, le widget le propose ; pas sorti, on s'arrête là.
    const date = e.date || (estDiffuse(e, dernierDiffuse, aujourdhui) ? "0000-00-00" : null);
    if (!date) break;
    res.push({ s: e.saison, e: e.episode, nom: e.nom, date });
    if (res.length >= FILE_MAX) break;
  }
  return res;
}

async function contenuWidget(enCours, entrees, compte) {
  const recence = s => entrees[cleMedia(s)]?.maj || 0;
  const series = enCours.filter(s => typeDe(s) === "tv" && !entrees[cleMedia(s)]?.etat).reverse().sort((a, b) => recence(b) - recence(a));
  const res = [];
  for (const s of series) {
    if (res.length >= SERIES_MAX) break;
    const cle = cleMedia(s), vus = entrees[cle]?.vus;
    const details = await chargerDetailsMedia(s);
    const { episode } = await etatSerie(s.id, details, vus);
    if (!episode) continue;
    const saisons = [await chargerSaison(s.id, episode.saison)];
    const suivante = details.saisonsListe.find(x => x.numero === episode.saison + 1 && x.nbEpisodes > 0);
    if (suivante) saisons.push(await chargerSaison(s.id, suivante.numero));
    const file = fileEpisodes(saisons, episode, vus, details.dernierDiffuse);
    // Une série « à jour » n'occupe une place que si son prochain épisode est daté.
    if (file.length) res.push({ cle, titre: s.title, affiche: s.poster_path || "", file });
  }
  return { compte, series: res };
}

let numero = 0;
/** `compte` : uid, ou « invite ». Sans réseau, le widget garde ce qu'il a. */
export async function majWidget(enCours, entrees, compte) {
  if (!estNatif) return;
  const moi = ++numero;
  try {
    const contenu = await contenuWidget(enCours, entrees, compte);
    if (moi === numero) await Natif.definir({ contenu });
  } catch (e) {
    console.error("Widget :", e);
  }
}

/** Hors connexion : plus rien du compte sur l'écran d'accueil. */
export async function viderWidget() {
  if (!estNatif) return;
  numero += 1; // une mise à jour déjà partie ne doit pas le remplir à nouveau
  await Natif.definir({ contenu: { compte: "invite", series: [] } }).catch(e => console.error("Widget :", e));
}

/** Demande à l'écran d'accueil d'ajouter le widget ; faux s'il ne sait pas le faire. */
export async function epinglerWidget() {
  try { return (await Natif.epingler()).propose; } catch { return false; }
}

let releve = false; // deux relevés à la fois retireraient des coches non lues
/** Reprend les épisodes cochés dans le widget. Ceux d'un autre compte sont abandonnés. */
export async function releverCoches(compte, marquer) {
  if (!estNatif || releve) return;
  releve = true;
  try {
    const { coches } = await Natif.lireCoches();
    if (!coches.length) return;
    for (const c of coches) if (c.compte === compte) marquer(c.cle, { saison: c.s, episode: c.e }, c.date);
    await Natif.retirerCoches({ nombre: coches.length }); // seulement une fois gardées par l'appli
  } catch (e) {
    console.error("Coches du widget :", e);
  } finally {
    releve = false;
  }
}
