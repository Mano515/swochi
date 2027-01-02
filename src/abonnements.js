/* Plateformes auxquelles la personne est abonnée, sur cet appareil. */

import { useSyncExternalStore } from "react";
import { PLATEFORMES } from "./filtres";

const CLE = "swochi_abonnements";
const connues = new Set(PLATEFORMES.map(p => p.id));
const abonnes = new Set();
let brut, valeur = [];

/** Même tableau tant que rien ne change : React compare par référence. */
function lire() {
  const actuel = localStorage.getItem(CLE);
  if (actuel === brut) return valeur;
  brut = actuel;
  try { valeur = JSON.parse(actuel || "[]").filter(id => connues.has(id)); } catch { valeur = []; }
  return valeur;
}

export function basculerAbonnement(id) {
  const avant = lire();
  const suite = avant.includes(id) ? avant.filter(x => x !== id) : [...avant, id];
  try { localStorage.setItem(CLE, JSON.stringify(suite)); } catch { /* stockage plein */ }
  abonnes.forEach(f => f());
}

const ecouter = f => { abonnes.add(f); return () => abonnes.delete(f); };
export const useAbonnements = () => useSyncExternalStore(ecouter, lire);
