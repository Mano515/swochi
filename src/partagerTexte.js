import { estNatif } from "./native";

export const SITE = "https://swochi.vercel.app";

/** Menu de partage du téléphone, sinon copie. Rend "partage", "copie" ou "annule". */
export async function partagerLien({ titre, texte, url }) {
  try {
    if (estNatif) {
      const { Share } = await import("@capacitor/share");
      await Share.share({ title: titre, text: texte, url });
      return "partage";
    }
    if (navigator.share && window.matchMedia?.("(pointer: coarse)").matches) {
      await navigator.share({ title: titre, text: texte, url });
      return "partage";
    }
  } catch (e) {
    if (e?.name === "AbortError" || /cancel/i.test(e?.message || "")) return "annule";
  }
  await navigator.clipboard.writeText(`${texte} ${url}`);
  return "copie";
}
