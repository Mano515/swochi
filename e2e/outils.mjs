// Gestes communs aux parcours.
import { expect } from "@playwright/test";

/** Comptes propres à chaque essai : les parcours tournent en parallèle sur les mêmes émulateurs. */
export const suffixe = () => Math.random().toString(36).slice(2, 9);

export async function passerAccueil(page) {
  const btn = page.getByRole("button", { name: "Découvrir des films" });
  try {
    await btn.waitFor({ state: "visible", timeout: 5000 });
    await btn.click();
  } catch {
    // déjà passé
  }
}

export async function creerCompte(page, email, motDePasse, pseudo) {
  // Ouvre la connexion depuis la bannière/bloc invité ou le bouton Profil
  const btnConnect = page.getByRole("button", { name: /Se connecter|Créer un compte/i }).first();
  await btnConnect.click();
  await page.getByRole("button", { name: /Pas de compte \? S'inscrire/i }).click();
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(motDePasse);
  await page.getByRole("button", { name: "Créer le compte" }).click();
  await page.getByLabel("Ton pseudo").fill(pseudo);
  await page.getByRole("button", { name: "Confirmer" }).click();
  await expect(page.getByRole("button", { name: "Profil" })).toBeVisible();
}

export async function ouvrir(context) {
  const page = await context.newPage();
  await page.goto("/");
  await passerAccueil(page);
  return page;
}

export async function connecter(page, email, motDePasse) {
  await page.getByRole("button", { name: /Se connecter/ }).first().click();
  await page.getByLabel("Adresse e-mail").fill(email);
  await page.getByLabel("Mot de passe").fill(motDePasse);
  await page.getByLabel("Mot de passe").press("Enter");
  await expect(page.getByRole("button", { name: "Se déconnecter" })).toBeVisible();
}
