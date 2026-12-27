/* ══════════════════════════════════════════════════
   SWOCHI — Couche native (Capacitor / Android)

   Tout ce fichier est inerte sur le web : `estNatif`
   est faux dans un navigateur, chaque fonction sort
   immédiatement. Le build Vercel est donc inchangé.
══════════════════════════════════════════════════ */

import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { App as AppNatif } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";
import { Haptics, ImpactStyle } from "@capacitor/haptics";

export const estNatif = Capacitor.isNativePlatform();

// Couleurs des barres système — alignées sur --bg dans index.css
const COULEUR_BARRE = { dark: "#15181d", light: "#f2f2f7" };

let dernierTheme = "dark";

/** Aligne la barre de statut (fond + icônes) sur le thème courant. */
export async function synchroniserBarreStatut(theme) {
  dernierTheme = theme || dernierTheme;
  if (!estNatif) return;
  try {
    // Style.Light = icônes sombres (fond clair), Style.Dark = icônes claires.
    await StatusBar.setStyle({ style: dernierTheme === "light" ? Style.Light : Style.Dark });
    await StatusBar.setBackgroundColor({ color: COULEUR_BARRE[dernierTheme] || COULEUR_BARRE.dark });
  } catch {
    // Barre indisponible (vieux Android, mode immersif) : sans gravité.
  }
}

/** Masque le splash natif puis réapplique le style de barre de statut :
    sur Android 15 / One UI, la fermeture du splash réinitialise le style
    de la barre sur la valeur de capacitor.config.json ("DARK"). */
export async function masquerSplash() {
  if (!estNatif) return;
  try { await SplashScreen.hide(); } catch { /* déjà masqué */ }
  await synchroniserBarreStatut(dernierTheme);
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
    }).then(l => {
      listenerReprise = l;
      if (!monte) l.remove();
    });

    return () => { monte = false; listenerRetour?.remove(); listenerReprise?.remove(); };
  }, []);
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
