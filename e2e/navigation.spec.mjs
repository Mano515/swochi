import { test, expect } from "@playwright/test";
import { installerInterception } from "./tmdb-mock.js";
import { ouvrir } from "./outils.mjs";

const TELEPHONE = { viewport: { width: 375, height: 812 }, hasTouch: true };
const onglet = (page, nom) => page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: nom, exact: true });

async function ajouterSerie(page) {
  await page.getByRole("button", { name: "Rechercher un film ou une série" }).click();
  await page.getByPlaceholder("Film, série…").fill("Breaking");
  await page.getByRole("button", { name: "Ajouter Breaking Bad en cours" }).click();
  await page.getByRole("button", { name: "Annuler", exact: true }).click();
}

test("SW-401 : la barre du bas mène à chaque écran, sans couvrir les boutons de Découvrir", async ({ browser }) => {
  for (const [width, height] of [[360, 640], [375, 812], [412, 915]]) {
    const contexte = await browser.newContext({ viewport: { width, height } });
    const appelsProd = await installerInterception(contexte);
    const page = await ouvrir(contexte);
    await expect(page.getByRole("article").first()).toBeVisible();

    const barre = await page.getByRole("navigation", { name: "Navigation principale" }).boundingBox();
    const coeur = await page.getByRole("button", { name: "À voir", exact: true }).boundingBox();
    expect(Math.round(barre.y + barre.height)).toBe(height);
    expect(coeur.y + coeur.height).toBeLessThanOrEqual(barre.y);
    expect(await page.evaluate(() => { const r = document.getElementById("root"); return r.scrollHeight - r.clientHeight; })).toBe(0);

    for (const nom of ["Suivi", "Mes listes", "Amis", "Profil"]) {
      await onglet(page, nom).click();
      await expect(page.getByRole("heading", { level: 1, name: nom })).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(appelsProd).toEqual([]);
    await contexte.close();
  }
});

test("SW-116, SW-219 : un déplacement, un retrait et un lot d'épisodes s'annulent", async ({ browser }) => {
  const contexte = await browser.newContext(TELEPHONE);
  const appelsProd = await installerInterception(contexte);
  const page = await ouvrir(contexte);
  const annuler = page.locator(".message").getByRole("button", { name: "Annuler" });
  await page.getByRole("button", { name: "À voir", exact: true }).click();
  await onglet(page, "Mes listes").click();
  const inception = page.getByRole("button", { name: "Voir les détails de Inception" });

  await inception.click();
  await page.getByRole("dialog").getByRole("button", { name: "Déjà vu" }).click();
  await expect(inception).toHaveCount(0);
  await annuler.click();
  await expect(inception).toBeVisible();

  await inception.click();
  await page.getByRole("dialog").getByRole("button", { name: "Retirer de mes listes" }).click();
  await expect(inception).toHaveCount(0);
  await annuler.click();
  await expect(inception).toBeVisible();

  // La série n'est dans aucune liste : tout cocher la range dans En cours, annuler défait les deux.
  await page.getByRole("button", { name: "Rechercher un film ou une série" }).click();
  await page.getByPlaceholder("Film, série…").fill("Breaking");
  await page.getByRole("button", { name: /^Ouvrir Breaking Bad/ }).click();
  const fiche = page.getByRole("dialog", { name: "Détails de Breaking Bad" });
  await fiche.getByRole("button", { name: "Tout marquer vu (3)" }).click();
  await expect(fiche.getByText("3/3")).toBeVisible();
  await expect(fiche.getByText("EN COURS")).toBeVisible();
  await annuler.click();
  await expect(fiche.getByText("0/3")).toBeVisible();
  await expect(fiche.getByText("RANGER DANS")).toBeVisible();

  expect(appelsProd).toEqual([]);
  await contexte.close();
});

test("SW-601 : une série en pause quitte « À regarder » puis revient", async ({ browser }) => {
  const contexte = await browser.newContext(TELEPHONE);
  const appelsProd = await installerInterception(contexte);
  const page = await ouvrir(contexte);
  await ajouterSerie(page);
  await onglet(page, "Suivi").click();
  const cocher = page.getByRole("button", { name: /Marquer vu : Breaking Bad/ });
  await expect(cocher).toBeVisible();

  await page.getByRole("button", { name: "Ouvrir Breaking Bad" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "En pause" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Fermer" }).click();
  await expect(cocher).toHaveCount(0);
  await page.getByText("En pause (1)").click();
  await page.getByRole("button", { name: "Reprendre", exact: true }).click();
  await expect(cocher).toBeVisible();

  expect(appelsProd).toEqual([]);
  await contexte.close();
});

test("SW-403, SW-702 : Mes listes dessine par paquets et garde sa place", async ({ browser }) => {
  const contexte = await browser.newContext(TELEPHONE);
  const appelsProd = await installerInterception(contexte);
  await contexte.addInitScript(() => {
    const aVoir = Array.from({ length: 1000 }, (_, i) => ({ id: 50000 + i, mediaType: "movie", title: `Titre ${i}`, poster_path: `/p${i}.jpg`, release_date: "2010", vote_average: 7 }));
    localStorage.setItem("swochi_guest_listes", JSON.stringify({ aVoir, enCours: [], dejavu: [], pasInteresse: [] }));
    localStorage.setItem("swochi_onboarded", "1");
  });
  const page = await contexte.newPage();
  await page.goto("/");
  await onglet(page, "Mes listes").click();
  const titres = page.getByRole("button", { name: /^Voir les détails de/ });
  await expect(page.getByRole("button", { name: "Voir les détails de Titre 999" })).toBeVisible();
  expect(await titres.count()).toBeLessThan(200);

  await page.getByRole("button", { name: "Trier par titre" }).click();
  await expect(titres.first()).toHaveAccessibleName("Voir les détails de Titre 0");

  const haut = () => page.evaluate(() => document.getElementById("root").scrollTop);
  for (let i = 0; i < 6; i++) { await page.evaluate(() => { const r = document.getElementById("root"); r.scrollTop = r.scrollHeight; }); await page.waitForTimeout(150); }
  const avant = await haut();
  expect(avant).toBeGreaterThan(3000);
  await onglet(page, "Profil").click();
  expect(await haut()).toBe(0);
  await onglet(page, "Mes listes").click();
  await expect.poll(async () => Math.abs((await haut()) - avant)).toBeLessThan(5);
  await expect(page.getByRole("button", { name: /^Tri par titre/ })).toBeVisible();

  expect(appelsProd).toEqual([]);
  await contexte.close();
});

test("SW-704, SW-604 : ranger plusieurs titres d'un coup, cocher une saison sans l'ouvrir", async ({ browser }) => {
  const contexte = await browser.newContext(TELEPHONE);
  const appelsProd = await installerInterception(contexte);
  const page = await ouvrir(contexte);
  for (const titre of ["Inception", "Fight Club", "Interstellar"]) {
    await expect(page.getByRole("article", { name: new RegExp(titre) })).toBeVisible();
    await page.getByRole("button", { name: "À voir", exact: true }).click();
  }
  await onglet(page, "Mes listes").click();
  await page.getByRole("button", { name: "Sélectionner" }).click();
  await page.getByRole("button", { name: "Inception", exact: true }).click();
  await page.getByRole("button", { name: "Fight Club", exact: true }).click();
  await page.getByRole("toolbar").getByRole("button", { name: "Déjà vu" }).click();
  await expect(page.getByRole("button", { name: /^Voir les détails de/ })).toHaveCount(1);
  await page.locator(".message").getByRole("button", { name: "Annuler" }).click();
  await expect(page.getByRole("button", { name: /^Voir les détails de/ })).toHaveCount(3);

  await ajouterSerie(page);
  await onglet(page, "Suivi").click();
  await page.getByRole("button", { name: "Ouvrir Breaking Bad" }).click();
  await page.getByRole("button", { name: "Marquer vus les épisodes sortis : Saison 1" }).click();
  await expect(page.getByRole("dialog").getByText("3/3")).toBeVisible();

  expect(appelsProd).toEqual([]);
  await contexte.close();
});
