/* Remet un fichier à la personne : menu de partage sur téléphone, téléchargement ailleurs. */

import { estNatif } from "./native";

const enBase64 = blob => new Promise((ok, non) => {
  const r = new FileReader();
  r.onload = () => ok(r.result.split(",")[1]);
  r.onerror = () => non(r.error);
  r.readAsDataURL(blob);
});

export async function partagerFichier(nom, blob, { menu = false } = {}) {
  if (estNatif) {
    // La WebView ne sait pas télécharger : fichier temporaire, puis menu de partage Android.
    const [{ Filesystem, Directory }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
    const { uri } = await Filesystem.writeFile({ path: nom, data: await enBase64(blob), directory: Directory.Cache });
    await Share.share({ title: nom, files: [uri] }).catch(e => { if (!/cancel/i.test(e?.message || "")) throw e; });
    return;
  }
  const fichier = new File([blob], nom, { type: blob.type });
  if (menu && window.matchMedia?.("(pointer: coarse)").matches && navigator.canShare?.({ files: [fichier] })) {
    try { await navigator.share({ files: [fichier] }); return; } catch (e) { if (e?.name === "AbortError") return; }
  }
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: nom }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
