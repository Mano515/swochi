import { test, expect } from "@playwright/test";
import { installerInterception } from "./tmdb-mock.js";
import { ouvrir } from "./outils.mjs";

const TELEPHONE = { viewport: { width: 375, height: 812 } };

test("SW-402 : adresses des écrans et bouton retour du navigateur", async ({ browser }) => {
  const contexte = await browser.newContext(TELEPHONE);
  const appelsProd = await installerInterception(contexte);
  const page = await ouvrir(contexte);
  const nav = nom => page.getByRole("navigation", { name: "Navigation principale" }).getByRole("button", { name: nom, exact: true }).click();
  await page.getByRole("button", { name: "À voir", exact: true }).click();
  await nav("Mes listes");
  await expect(page).toHaveURL(/\/listes$/);
  await page.getByRole("button", { name: "Voir les détails de Inception" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.goBack(); // ferme la fiche, reste sur l'écran
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page).toHaveURL(/\/listes$/);
  await nav("Profil");
  await expect(page).toHaveURL(/\/profil$/);
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Mes listes" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Mes listes" })).toBeVisible();

  // SW-606 : une note privée, gardée même si la fiche se ferme sans quitter le champ.
  const ouvrirFiche = () => page.getByRole("button", { name: "Voir les détails de Inception" }).click();
  await ouvrirFiche();
  await page.getByRole("button", { name: "Ajouter une note" }).click();
  await page.getByLabel("Ma note, visible par toi seul").fill("Conseillé par Paul");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await ouvrirFiche();
  await expect(page.getByLabel("Ma note, visible par toi seul")).toHaveValue("Conseillé par Paul");

  expect(appelsProd).toEqual([]);
  await contexte.close();
});

test("SW-801 à SW-807 : titre ouvert par son lien, personne, titre proche, retour pas à pas", async ({ browser }) => {
  const contexte = await browser.newContext({ ...TELEPHONE, permissions: ["clipboard-read", "clipboard-write"] });
  const appelsProd = await installerInterception(contexte);
  await contexte.addInitScript(() => localStorage.setItem("swochi_onboarded", "1"));
  const page = await ouvrir(contexte);
  await page.goto("/film/27205");
  const fiche = nom => page.getByRole("dialog", { name: nom });
  const inception = fiche("Détails de Inception");
  await expect(inception.getByText("RANGER DANS")).toBeVisible();

  await inception.getByText("Louer ou acheter (1)").click();
  await expect(inception.getByText("Apple TV")).toBeVisible();
  await expect(inception.getByRole("link", { name: /JustWatch/ })).toHaveAttribute("href", /themoviedb\.org\/movie\/27205\/watch/);

  await inception.getByRole("button", { name: "Christopher Nolan" }).click();
  await fiche("Christopher Nolan").getByRole("button", { name: /^Ouvrir Interstellar/ }).click();
  const interstellar = fiche("Détails de Interstellar");
  await interstellar.getByRole("button", { name: "À voir", exact: true }).click();
  await expect(interstellar.getByText(/^DANS/).first()).toContainText("À VOIR");
  await interstellar.getByRole("button", { name: "Partager ce titre" }).click();
  await expect(interstellar.getByText("Lien copié.")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("https://swochi.vercel.app/film/157336");

  await interstellar.getByRole("button", { name: "Retour à la fiche précédente" }).click();
  await expect(fiche("Christopher Nolan").getByRole("button", { name: "Ouvrir Interstellar, dans À voir" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(inception).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  expect(appelsProd).toEqual([]);
  await contexte.close();
});
