import { test, expect } from "@playwright/test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { installerInterception } from "./tmdb-mock.js";
import { creerCompte, passerAccueil, suffixe } from "./outils.mjs";

const NB = 6000; // un document Firestore plafonne vers 5 000 titres

test("SW-102 : un compte de 6 000 titres s'enregistre, se relit et continue de vivre", async ({ browser }) => {
  test.setTimeout(150000);
  const n = suffixe();
  const contexte = await browser.newContext();
  const appelsProd = await installerInterception(contexte);
  const page = await contexte.newPage();
  await page.goto("/");
  await passerAccueil(page);
  await creerCompte(page, `gros${n}@demo.test`, "secret123", `gros_${n}`);

  const films = Array.from({ length: NB }, (_, i) => ({
    id: 900000 + i, mediaType: "movie", title: `Un film au titre plutôt long numéro ${i}`, poster_path: `/abcdefghijklmnopqrstuvwxyz${i}.jpg`,
    release_date: "2014", vote_average: 7.5, genre_ids: [18, 878, 12],
  }));
  const fichier = path.join(os.tmpdir(), `swochi-gros-${n}.json`);
  fs.writeFileSync(fichier, JSON.stringify({ swochi: 1, listes: { aVoir: films.slice(0, 100), enCours: [], dejavu: films.slice(100), pasInteresse: [] }, suivi: {}, listesPerso: [] }));
  try {
    await page.getByRole("button", { name: "Profil", exact: true }).click();
    await page.locator('input[type="file"]').setInputFiles(fichier);
    await page.getByRole("button", { name: "Importer", exact: true }).click();
    await expect(page.getByText(/Import terminé/i)).toBeVisible({ timeout: 60000 });
    await expect(page.getByText("Tout est enregistré")).toBeVisible({ timeout: 60000 });
  } finally {
    fs.rmSync(fichier, { force: true });
  }

  // Un swipe de plus, puis un appareil neuf : tout vient du serveur.
  await page.getByRole("button", { name: "Découvrir", exact: true }).click();
  await expect(page.getByRole("article").first()).toBeVisible();
  await page.getByRole("button", { name: "À voir", exact: true }).click();
  await expect(page.getByRole("button", { name: "Annuler le dernier swipe" })).toBeEnabled();
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await expect(page.getByText(new RegExp(`${NB + 1} `)).first()).toBeVisible();
  await expect(page.getByText("Tout est enregistré")).toBeVisible({ timeout: 30000 });
  await page.evaluate(() => { for (const c of Object.keys(localStorage)) if (!/firebase/i.test(c)) localStorage.removeItem(c); });
  await page.reload();
  await passerAccueil(page);
  await page.getByRole("button", { name: "Profil", exact: true }).click();
  await expect(page.getByText(new RegExp(`${NB + 1} `)).first()).toBeVisible({ timeout: 30000 });

  expect(appelsProd).toEqual([]);
  await contexte.close();
});
