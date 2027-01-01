import { test, expect } from "@playwright/test";
import { installerInterception, viderEmulateurs } from "./tmdb-mock.js";
import { connecter, creerCompte, ouvrir } from "./outils.mjs";

const COMPTE = ["deux@demo.test", "secret123"];
const affiche = (page, titre) => page.getByRole("button", { name: `Voir les détails de ${titre}` });

test.beforeEach(viderEmulateurs);

test.fail("SW-101 : deux appareils ouverts gardent les ajouts de chacun", async ({ browser }) => {
  const [ctxA, ctxB] = [await browser.newContext(), await browser.newContext()];
  const sorties = [await installerInterception(ctxA), await installerInterception(ctxB)];
  const a = await ouvrir(ctxA), b = await ouvrir(ctxB);
  await creerCompte(a, ...COMPTE, "deux_appareils");
  await connecter(b, ...COMPTE);

  // Les deux sont ouverts sur un compte vide : chacun ajoute un titre différent.
  await expect(a.getByRole("article", { name: /Inception/ })).toBeVisible();
  await expect(b.getByRole("article", { name: /Inception/ })).toBeVisible();
  await a.getByRole("button", { name: "À voir" }).click();
  await expect(a.getByRole("article", { name: /Fight Club/ })).toBeVisible();
  await b.getByRole("button", { name: /Rechercher/ }).first().click();
  await b.getByPlaceholder("Film, série…").fill("Amélie");
  await b.getByRole("button", { name: /Ajouter .*Amélie Poulain à voir/ }).click();
  await b.waitForTimeout(2500);

  // Un troisième appareil lit ce que le compte contient vraiment.
  const ctxC = await browser.newContext();
  sorties.push(await installerInterception(ctxC));
  const c = await ouvrir(ctxC);
  await connecter(c, ...COMPTE);
  await c.getByRole("button", { name: "Mes listes" }).click();
  await expect(affiche(c, "Le Fabuleux Destin d'Amélie Poulain")).toBeVisible();
  await expect(affiche(c, "Inception")).toBeVisible();

  // Et l'appareil resté ouvert reçoit l'ajout de l'autre, sans recharger.
  await a.getByRole("button", { name: "Mes listes" }).click();
  await expect(affiche(a, "Le Fabuleux Destin d'Amélie Poulain")).toBeVisible();

  expect(sorties.flat()).toEqual([]);
  for (const x of [ctxA, ctxB, ctxC]) await x.close();
});
