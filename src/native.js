/* ══════════════════════════════════════════════════
   SWOCHI — Couche native (Capacitor / Android)

   Tout ce fichier est inerte sur le web : `estNatif`
   est faux dans un navigateur, chaque fonction sort
   immédiatement. Le build Vercel est donc inchangé.
══════════════════════════════════════════════════ */

import { useEffect, useRef } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { App as AppNatif } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { Haptics, ImpactStyle } from "@capacitor/haptics";

export const estNatif = Capacitor.isNativePlatform();

const BarresSysteme = registerPlugin("BarresSysteme");

// Couleurs des barres système, alignées sur --bg dans index.css
const COULEUR_BARRE = { dark: "#15181d", light: "#f2f2f7" };

let dernierTheme = "dark";

/** Aligne les deux barres système (statut en haut + navigation en bas) sur le thème courant. */
export async function synchroniserBarreStatut(theme) {
  dernierTheme = theme || dernierTheme;
  if (!estNatif) return;
  const estClair = dernierTheme === "light";
  try {
    await StatusBar.setStyle({ style: estClair ? Style.Light : Style.Dark });
    await StatusBar.setBackgroundColor({ color: COULEUR_BARRE[dernierTheme] || COULEUR_BARRE.dark });
  } catch {
    // Barre indisponible (vieux Android, mode immersif) : sans gravité.
  }
  try {
    await BarresSysteme.setTheme({ light: estClair });
  } catch {
    // Repli silencieux hors Android natif.
  }
}

/** Masque le splash natif puis réapplique le style des barres système :
    sur Android 15 / One UI, la fermeture animée du splash réinitialise le
    style des barres sur la valeur initiale de capacitor.config.json. */
export async function masquerSplash() {
  if (!estNatif) return;
  try { await SplashScreen.hide(); } catch { /* déjà masqué */ }
  await synchroniserBarreStatut(dernierTheme);
  setTimeout(() => { synchroniserBarreStatut(dernierTheme); }, 350);
}

/**
 * Branche le bouton retour physique / le geste de retour d'Android.
 *
 * `resoudre` est rappelé à chaque retour : s'il renvoie true, le retour est
 * considéré comme consommé (on a fermé un panneau, changé d'onglet…) ;
 * s'il renvoie false, l'app se ferme — le comportement attendu sur Android.
 */
export function useBoutonRetour(resoudre) {
  // Ref pour garder le handler à jour sans réenregistrer le listener natif.
  const handlerRef = useRef(resoudre);
  handlerRef.current = resoudre;

  useEffect(() => {
    if (!estNatif) return undefined;

    let listenerRetour;
    let listenerReprise;
    let monte = true;

    AppNatif.addListener("backButton", () => {
      if (!handlerRef.current?.()) AppNatif.exitApp();
    }).then(l => {
      listenerRetour = l;
      if (!monte) l.remove();   // démonté avant la résolution
    });

    AppNatif.addListener("resume", () => {
      synchroniserBarreStatut(dernierTheme);
      setTimeout(() => { synchroniserBarreStatut(dernierTheme); }, 250);
    }).then(l => {
      listenerReprise = l;
      if (!monte) l.remove();
    });

    const onFocus = () => synchroniserBarreStatut(dernierTheme);
    window.addEventListener("focus", onFocus);

    return () => {
      monte = false;
      window.removeEventListener("focus", onFocus);
      listenerRetour?.remove();
      listenerReprise?.remove();
    };
  }, []);
}

/** Liens swochi.vercel.app et raccourcis de l'icône. `ouvrir` reçoit le chemin : « /film/27205 ». */
export function ecouterAdresses(ouvrir) {
  if (!estNatif) return undefined;
  const lire = lien => { try { ouvrir(new URL(lien.url).pathname); } catch { /* pas une adresse */ } };
  AppNatif.getLaunchUrl().then(lien => { if (lien?.url) lire(lien); }).catch(() => {});
  const ecoute = AppNatif.addListener("appUrlOpen", lire);
  return () => { ecoute.then(l => l.remove()); };
}

/* ── Retour haptique ──────────────────────────────────────────────────────────
   Le geste de swipe est le cœur de l'app : sans vibration, il reste "derrière
   la vitre". Les appels sont volontairement non attendus (fire-and-forget) —
   une vibration ne doit jamais retarder une animation.
   Sur le web, ces fonctions ne font rien.
────────────────────────────────────────────────────────────────────────────── */

const STYLES = {
  leger:  ImpactStyle.Light,
  moyen:  ImpactStyle.Medium,
  fort:   ImpactStyle.Heavy,
};

/** Petite secousse — survol d'un seuil, appui sur un bouton. */
export function vibrer(intensite = "leger") {
  if (!estNatif) return;
  Haptics.impact({ style: STYLES[intensite] || STYLES.leger }).catch(() => {});
}

/** Motif court — swipe validé. */
export function vibrerSucces() {
  if (!estNatif) return;
  Haptics.vibrate({ duration: 18 }).catch(() => {});
}
