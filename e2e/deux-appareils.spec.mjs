import { test, expect } from "@playwright/test";
import { installerInterception } from "./tmdb-mock.js";
import { connecter, creerCompte, ouvrir, suffixe } from "./outils.mjs";

const affiche = (page, titre) => page.getByRole("button", { name: `Voir les détails de ${titre}` });

test("SW-101 : deux appareils ouverts gardent les ajouts de chacun", async ({ browser }) => {
  const n = suffixe(), COMPTE = [`deux${n}@demo.test`, "secret123"];
  const [ctxA, ctxB] = [await browser.newContext(), await browser.newContext()];
  const sorties = [await installerInterception(ctxA), await installerInterception(ctxB)];
  const a = await ouvrir(ctxA), b = await ouvrir(ctxB);
  await creerCompte(a, ...COMPTE, `deux_${n}`);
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

test("SW-105 : se déconnecter avec des changements non envoyés demande avant de les perdre", async ({ browser }) => {
  const n = suffixe(), ctx = await browser.newContext();
  const sorties = await installerInterception(ctx);
  const page = await ouvrir(ctx);
  await creerCompte(page, `sortie${n}@demo.test`, "secret123", `sortie_${n}`);
  await expect(page.getByRole("article", { name: /Inception/ })).toBeVisible();

  const cles = () => page.evaluate(() => {
    const uid = Object.keys(localStorage).find(c => c.startsWith("swochi_compte_"))?.slice(14);
    return uid ? Object.keys(localStorage).filter(c => c.includes(uid)) : Object.keys(localStorage).filter(c => /_(compte|attente|suivi|listesPerso)_/.test(c) && !c.endsWith("invite"));
  });
  await ctx.setOffline(true);
  await page.getByRole("button", { name: "À voir" }).click();
  await expect(page.getByRole("article", { name: /Fight Club/ })).toBeVisible();
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  const alerte = page.getByRole("alertdialog", { name: "1 changement pas encore enregistré" });
  await expect(alerte).toBeVisible();
  await alerte.getByRole("button", { name: "Rester connecté" }).click();
  expect((await cles()).some(c => c.includes("attente"))).toBe(true);

  // Le réseau revient : l'envoi reprend sans nouveau geste, puis la sortie est immédiate.
  await ctx.setOffline(false);
  await page.getByRole("button", { name: "Profil" }).click();
  await expect(page.getByText("Tout est enregistré")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: "Se déconnecter" }).click();
  await expect(page.getByText("Mode invité").first()).toBeVisible();
  expect(await cles()).toEqual([]);

  await page.getByRole("button", { name: "Découvrir" }).first().click();
  await connecter(page, `sortie${n}@demo.test`, "secret123");
  await page.getByRole("button", { name: "Mes listes" }).click();
  await expect(affiche(page, "Inception")).toBeVisible();
  expect(sorties).toEqual([]);
  await ctx.close();
});

test("SW-202 : annuler ne touche pas à un titre rangé ailleurs depuis", async ({ browser }) => {
  const ctx = await browser.newContext();
  const sorties = await installerInterception(ctx);
  const page = await ouvrir(ctx);
  const annuler = page.getByRole("button", { name: "Annuler le dernier swipe" });
  await expect(page.getByRole("article", { name: /Inception/ })).toBeVisible();
  await page.getByRole("button", { name: "À voir" }).click();
  await expect(page.getByRole("article", { name: /Fight Club/ })).toBeVisible();
  await page.getByRole("button", { name: "À voir" }).click();
  await expect(page.getByRole("article", { name: /Interstellar/ })).toBeVisible();

  await page.getByRole("button", { name: "Mes listes" }).click();
  await affiche(page, "Fight Club").click();
  await page.getByRole("button", { name: /Déjà vu/ }).last().click();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Découvrir" }).first().click();
  await annuler.click();
  await expect(page.getByRole("article", { name: /Inception/ })).toBeVisible();
  await expect(annuler).toBeDisabled();
  const listes = await page.evaluate(() => JSON.parse(localStorage.getItem("swochi_guest_listes")));
  expect([listes.aVoir.length, listes.dejavu.map(f => f.title)]).toEqual([0, ["Fight Club"]]);
  expect(sorties).toEqual([]);
  await ctx.close();
});
