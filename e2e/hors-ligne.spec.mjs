import { test, expect } from "@playwright/test";
import { installerInterception } from "./tmdb-mock.js";
import { ouvrir } from "./outils.mjs";

test("SW-1002 : le site se rouvre sans réseau, avec ses listes", async ({ browser }) => {
  const contexte = await browser.newContext({ viewport: { width: 375, height: 812 } });
  await installerInterception(contexte);
  const page = await ouvrir(contexte);
  await page.getByRole("button", { name: "À voir", exact: true }).click();
  // La version d'essai n'active pas le mode hors ligne toute seule.
  await page.evaluate(async () => { await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready; });
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

  await contexte.setOffline(true);
  await page.goto("/listes");
  await expect(page.getByRole("button", { name: "Voir les détails de Inception" })).toBeVisible();
  await contexte.close();
});

test("SW-701, SW-709 : abonnements choisis une fois, utilisables dans les filtres", async ({ browser }) => {
  const contexte = await browser.newContext({ viewport: { width: 375, height: 812 } });
  const appelsProd = await installerInterception(contexte);
  const page = await ouvrir(contexte);
  const nav = nom => page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: nom, exact: true }).click();
  await nav("Profil");
  await page.getByRole("button", { name: "Netflix" }).click();
  await nav("Découvrir");
  await page.getByRole("button", { name: /^Filtres/ }).click();
  const feuille = page.getByRole("dialog", { name: "Filtres de découverte" });
  await feuille.getByRole("button", { name: "★ Mes abonnements" }).click();
  await expect(feuille.getByRole("button", { name: "Netflix" })).toHaveAttribute("aria-pressed", "true");
  await feuille.getByText("Genres à masquer").click();
  await feuille.getByRole("button", { name: "Masquer Romance" }).click();
  const demande = page.waitForRequest(r => /discover\/movie/.test(r.url()) && /without_genres=10749/.test(r.url()) && /with_watch_providers=8/.test(r.url()));
  await feuille.getByRole("button", { name: /^Voir \d/ }).click();
  await demande;
  expect(appelsProd).toEqual([]);
  await contexte.close();
});
