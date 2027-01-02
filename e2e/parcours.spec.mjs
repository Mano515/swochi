import { test, expect } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { installerInterception } from "./tmdb-mock.js";
import { creerCompte, passerAccueil, suffixe } from "./outils.mjs";

test.describe("Parcours Swochi sur émulateurs (demo-swochi)", () => {
  test("1. Invité puis création de compte avec reprise des listes", async ({ browser }) => {
    const n = suffixe();
    const context = await browser.newContext();
    const appelsProd = await installerInterception(context);
    const page = await context.newPage();

    await page.goto("/");
    await passerAccueil(page);

    // Swipe un film en invité
    await expect(page.getByRole("article", { name: /Inception/i })).toBeVisible();
    await page.getByRole("button", { name: "À voir" }).click();
    await expect(page.getByRole("article", { name: /Fight Club/i })).toBeVisible();

    // Créer un compte et vérifier la reprise
    await creerCompte(page, `alice${n}@demo.test`, "secret123", `alice_demo_${n}`);
    await page.getByRole("button", { name: "Mes listes" }).click();
    await expect(page.getByRole("button", { name: /Voir les détails de Inception/i })).toBeVisible();

    expect(appelsProd).toEqual([]);
    await context.close();
  });

  test("2. Swipe et annulation", async ({ browser }) => {
    const context = await browser.newContext();
    const appelsProd = await installerInterception(context);
    const page = await context.newPage();

    await page.goto("/");
    await passerAccueil(page);

    await expect(page.getByRole("article", { name: /Inception/i })).toBeVisible();
    await page.getByRole("button", { name: "À voir" }).click();
    await expect(page.getByRole("article", { name: /Fight Club/i })).toBeVisible();

    await page.getByRole("button", { name: "Annuler le dernier swipe" }).click();
    await expect(page.getByRole("article", { name: /Inception/i })).toBeVisible();

    await page.getByRole("button", { name: "Mes listes" }).click();
    await expect(page.getByText(/Aucun titre dans cette liste/i)).toBeVisible();

    expect(appelsProd).toEqual([]);
    await context.close();
  });

  test("2 bis. Les genres se choisissent dans les filtres, sans bande sur la page", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 360, height: 640 } });
    const appelsProd = await installerInterception(context);
    const page = await context.newPage();

    await page.goto("/");
    await passerAccueil(page);
    await expect(page.getByRole("article", { name: /Inception/i })).toBeVisible();
    await expect(page.getByRole("button", { name: "Action", exact: true })).toHaveCount(0);

    await page.getByRole("button", { name: "Filtres", exact: true }).click();
    const feuille = page.getByRole("dialog", { name: "Filtres de découverte" });
    await expect(feuille.getByRole("heading", { level: 3 }).first()).toHaveText("Genres");
    await feuille.getByRole("button", { name: "Action", exact: true }).click();
    const envoi = page.waitForRequest(r => r.url().includes("/discover/movie") && /with_genres=28/.test(r.url()));
    await feuille.locator(".feuille-valider").click();
    await envoi;
    await expect(feuille).toBeHidden();
    await expect(page.getByRole("button", { name: "Filtres, 1 actif" })).toBeVisible();

    expect(appelsProd).toEqual([]);
    await context.close();
  });

  test("3. Recherche et ajout + 4. Cocher un épisode dans Suivi", async ({ browser }) => {
    const context = await browser.newContext();
    const appelsProd = await installerInterception(context);
    const page = await context.newPage();

    await page.goto("/");
    await passerAccueil(page);

    // Recherche et ajout d'une série en En cours
    await page.getByRole("button", { name: /Rechercher/i }).first().click();
    const champ = page.getByPlaceholder("Film, série…");
    await champ.fill("Breaking");
    await expect(page.getByText("Breaking Bad")).toBeVisible();
    await page.getByRole("button", { name: "Ajouter Breaking Bad en cours" }).click();
    await expect(page.getByText("En cours")).toBeVisible();
    await page.getByRole("button", { name: "Annuler", exact: true }).click();

    // Aller sur Suivi et cocher l'épisode 1
    await page.getByRole("button", { name: "Suivi" }).click();
    const btnEp1 = page.getByRole("button", { name: /Marquer vu : Breaking Bad, saison 1 épisode 1/i });
    await expect(btnEp1).toBeVisible();
    await btnEp1.click();

    // L'épisode suivant (S1 E2) est proposé immédiatement
    await expect(page.getByRole("button", { name: /Marquer vu : Breaking Bad, saison 1 épisode 2/i })).toBeVisible();

    expect(appelsProd).toEqual([]);
    await context.close();
  });

  test("5. Filtre dans Mes listes", async ({ browser }) => {
    const context = await browser.newContext();
    const appelsProd = await installerInterception(context);
    const page = await context.newPage();

    await page.goto("/");
    await passerAccueil(page);

    // Ajouter 2 films aux plateformes différentes (Inception -> Netflix, Fight Club -> Disney+)
    await expect(page.getByRole("article", { name: /Inception/i })).toBeVisible();
    await page.getByRole("button", { name: "À voir" }).click();
    await expect(page.getByRole("article", { name: /Fight Club/i })).toBeVisible();
    await page.getByRole("button", { name: "À voir" }).click();
    await expect(page.getByRole("article", { name: /Interstellar/i })).toBeVisible();

    await page.getByRole("button", { name: "Mes listes" }).click();
    await expect(page.getByRole("button", { name: /Voir les détails de Inception/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Voir les détails de Fight Club/i })).toBeVisible();

    // Filtrer par plateforme Netflix via le panneau Filtres
    await page.getByRole("button", { name: "Filtres" }).click();
    await page.getByRole("button", { name: /Netflix/i }).click();
    await page.getByRole("button", { name: /Voir 1 titre/i }).click();

    await expect(page.getByRole("button", { name: /Voir les détails de Inception/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Voir les détails de Fight Club/i })).toHaveCount(0);

    expect(appelsProd).toEqual([]);
    await context.close();
  });

  test("6. Ami, demande et titres communs", async ({ browser }) => {
    const n = suffixe();
    const ctxAlice = await browser.newContext();
    const ctxBob = await browser.newContext();
    const prodAlice = await installerInterception(ctxAlice);
    const prodBob = await installerInterception(ctxBob);

    const pageAlice = await ctxAlice.newPage();
    const pageBob = await ctxBob.newPage();

    // Alice crée son compte avec Inception dans À voir
    await pageAlice.goto("/");
    await passerAccueil(pageAlice);
    await expect(pageAlice.getByRole("article", { name: /Inception/i })).toBeVisible();
    await pageAlice.getByRole("button", { name: "À voir" }).click();
    await expect(pageAlice.getByRole("article", { name: /Fight Club/i })).toBeVisible();
    await creerCompte(pageAlice, `alice2${n}@demo.test`, "secret123", `alice_match_${n}`);

    // Bob crée son compte avec Inception dans À voir
    await pageBob.goto("/");
    await passerAccueil(pageBob);
    await expect(pageBob.getByRole("article", { name: /Inception/i })).toBeVisible();
    await pageBob.getByRole("button", { name: "À voir" }).click();
    await expect(pageBob.getByRole("article", { name: /Fight Club/i })).toBeVisible();
    await creerCompte(pageBob, `bob2${n}@demo.test`, "secret123", `bob_match_${n}`);

    // Alice envoie une demande à @bob_match
    await pageAlice.getByRole("button", { name: "Amis" }).click();
    await pageAlice.getByRole("button", { name: "+ Ajouter un ami" }).click();
    await pageAlice.getByPlaceholder("pseudo de ton ami").fill(`bob_match_${n}`);
    await pageAlice.getByRole("button", { name: "Chercher", exact: true }).click();
    await pageAlice.getByRole("button", { name: "Ajouter", exact: true }).click();
    await expect(pageAlice.getByText(/Demande envoyée/i)).toBeVisible();

    // Bob accepte la demande
    await pageBob.getByRole("button", { name: "Amis" }).click();
    await expect(pageBob.getByText(`@alice_match_${n}`)).toBeVisible();
    await pageBob.getByRole("button", { name: "Accepter" }).click();
    await expect(pageBob.getByRole("button", { name: /Comparer/i })).toBeVisible();

    // Bob compare avec Alice et voit Inception en commun
    await pageBob.getByRole("button", { name: /Comparer/i }).click();
    await expect(pageBob.getByText(/1 titre en commun/i)).toBeVisible();
    await expect(pageBob.getByRole("button", { name: /Inception/i })).toBeVisible();

    expect(prodAlice).toEqual([]);
    expect(prodBob).toEqual([]);
    await ctxAlice.close();
    await ctxBob.close();
  });

  test("7. Import puis export", async ({ browser }) => {
    const context = await browser.newContext();
    const appelsProd = await installerInterception(context);
    const page = await context.newPage();

    await page.goto("/");
    await passerAccueil(page);
    await page.getByRole("button", { name: "Profil" }).click();

    // Préparer un fichier de sauvegarde Swochi temporaire
    const tmpFile = path.join(os.tmpdir(), `swochi-e2e-import-${Date.now()}.json`);
    const sauvegarde = {
      swochi: 1,
      date: "2026-12-01T10:00:00.000Z",
      pseudo: "import_test",
      listes: {
        aVoir: [{ id: 157336, title: "Interstellar", poster_path: "/interstellar.jpg", release_date: "2014", vote_average: 8.5, genre_ids: [18, 878] }],
        enCours: [],
        dejavu: [],
        pasInteresse: [],
      },
      suivi: {},
      listesPerso: [],
    };
    fs.writeFileSync(tmpFile, JSON.stringify(sauvegarde), "utf-8");

    try {
      const inputFile = page.locator('input[type="file"]');
      await inputFile.setInputFiles(tmpFile);
      await expect(page.getByText(/1 titre à voir/i)).toBeVisible();
      await page.getByRole("button", { name: "Importer", exact: true }).click();
      await expect(page.getByText(/Import terminé/i)).toBeVisible();

      // Vérifier dans Mes listes
      await page.getByRole("button", { name: "Mes listes" }).click();
      await expect(page.getByRole("button", { name: /Voir les détails de Interstellar/i })).toBeVisible();

      // Revenir sur Profil et exporter
      await page.getByRole("button", { name: "Profil" }).click();
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.getByRole("button", { name: "Exporter", exact: true }).click(),
      ]);
      const exportPath = await download.path();
      const contenu = JSON.parse(fs.readFileSync(exportPath, "utf-8"));
      expect(contenu.swochi).toBe(1);
      expect(contenu.listes.aVoir.some(f => f.id === 157336)).toBe(true);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }

    expect(appelsProd).toEqual([]);
    await context.close();
  });

  test("8. Hors ligne puis retour", async ({ browser }) => {
    const n = suffixe();
    const context = await browser.newContext();
    const appelsProd = await installerInterception(context);
    const page = await context.newPage();

    await page.goto("/");
    await passerAccueil(page);
    await creerCompte(page, `offline${n}@demo.test`, "secret123", `offline_user_${n}`);

    // Swipe Inception en ligne puis attendre la sauvegarde
    await expect(page.getByRole("article", { name: /Inception/i })).toBeVisible();
    await page.getByRole("button", { name: "À voir" }).click();
    await expect(page.getByRole("article", { name: /Fight Club/i })).toBeVisible();
    await page.waitForTimeout(500);

    // Passer hors ligne et swiper Fight Club
    await context.setOffline(true);
    await page.getByRole("button", { name: "À voir" }).click();
    await expect(page.getByRole("article", { name: /Interstellar/i })).toBeVisible();

    // Repasser en ligne, recharger et vérifier que les deux films sont dans Mes listes
    await context.setOffline(false);
    await page.waitForTimeout(1000);
    await page.reload();
    await page.getByRole("button", { name: "Mes listes" }).click();
    await expect(page.getByRole("button", { name: /Voir les détails de Inception/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /Voir les détails de Fight Club/i })).toBeVisible();

    expect(appelsProd).toEqual([]);
    await context.close();
  });

  test("9. Suppression du compte", async ({ browser }) => {
    const n = suffixe();
    const context = await browser.newContext();
    const appelsProd = await installerInterception(context);
    const page = await context.newPage();

    await page.goto("/");
    await passerAccueil(page);
    await creerCompte(page, `bye${n}@demo.test`, "secret123", `bye_user_${n}`);

    await page.getByRole("button", { name: "Profil" }).click();
    await page.getByRole("button", { name: "Supprimer mon compte…" }).click();
    await page.getByLabel("Ton mot de passe, pour confirmer").fill("secret123");
    await page.getByRole("button", { name: "Supprimer définitivement" }).click();

    // Repasse en mode invité
    await expect(page.getByText("Mode invité").first()).toBeVisible();

    // Le compte supprimé ne peut plus se connecter
    await page.getByRole("button", { name: "Découvrir" }).first().click();
    await page.getByRole("button", { name: "Se connecter" }).first().click();
    await page.getByLabel("Adresse e-mail").fill(`bye${n}@demo.test`);
    await page.getByLabel("Mot de passe").fill("secret123");
    await page.getByLabel("Mot de passe").press("Enter");
    await expect(page.getByRole("alert")).toContainText(/incorrect/i);

    expect(appelsProd).toEqual([]);
    await context.close();
  });
});
