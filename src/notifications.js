/* ══════════════════════════════════════════════════
   Rappels du calendrier (Android uniquement, éteints par défaut).

   Notifications locales : programmées par l'appareil, sans serveur.
   Une seule par jour, à 10 h, seulement les jours où quelque chose sort.
   Reprogrammées à chaque ouverture, pour les 60 jours suivants.
══════════════════════════════════════════════════ */

import { LocalNotifications } from "@capacitor/local-notifications";
import { grouperParJour } from "./calendrierDonnees";
import { estNatif } from "./native";

const CLE = "swochi_rappels";
const HEURE = 10;
const JOURS_MAX = 60;

export const rappelsDisponibles = estNatif;

export function rappelsActifs() {
  try { return localStorage.getItem(CLE) === "1"; } catch { return false; }
}

/** Notifications à programmer : une par jour de sortie, jamais dans le passé. */
export function rappelsAProgrammer(evenements, estDejaVu = () => false, maintenant = new Date()) {
  const limite = maintenant.getTime() + JOURS_MAX * 24 * 60 * 60 * 1000;
  return grouperParJour(evenements.filter(e => !estDejaVu(e))).map(({ date, lignes }) => {
    const [a, m, j] = date.split("-").map(Number);
    const textes = lignes.map(l => `${l.film.title}, ${l.texte.replace(" · ", " : ")}`);
    return {
      id: a * 10000 + m * 100 + j,
      title: lignes.length === 1 ? lignes[0].film.title : `${lignes.length} sorties aujourd'hui`,
      body: lignes.length === 1 ? lignes[0].texte : textes.slice(0, 4).join("\n") + (textes.length > 4 ? `\net ${textes.length - 4} de plus` : ""),
      schedule: { at: new Date(a, m - 1, j, HEURE), allowWhileIdle: true },
    };
  }).filter(n => n.schedule.at > maintenant && n.schedule.at.getTime() <= limite);
}

async function vider() {
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) });
}

export async function programmerRappels(evenements, estDejaVu) {
  if (!estNatif || !rappelsActifs()) return 0;
  await vider();
  const notifications = rappelsAProgrammer(evenements, estDejaVu);
  if (notifications.length) await LocalNotifications.schedule({ notifications });
  return notifications.length;
}

/** Rend false si Android refuse les notifications. */
export async function activerRappels() {
  let { display } = await LocalNotifications.checkPermissions();
  if (display !== "granted") ({ display } = await LocalNotifications.requestPermissions());
  if (display !== "granted") return false;
  localStorage.setItem(CLE, "1");
  return true;
}

export async function couperRappels() {
  try { localStorage.removeItem(CLE); } catch { /* stockage indisponible */ }
  if (estNatif) await vider().catch(() => {});
}

/** Appui sur une notification : `ouvrir` affiche le calendrier. */
export function ecouterRappels(ouvrir) {
  if (!estNatif) return () => {};
  const ecouteur = LocalNotifications.addListener("localNotificationActionPerformed", ouvrir);
  return () => { ecouteur.then(l => l.remove()); };
}
