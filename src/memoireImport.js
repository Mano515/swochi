/* Titres déjà retrouvés pendant un import, gardés sur l'appareil : si l'application se
   ferme, redonner le même fichier reprend où on en était. Effacés une fois l'import fait. */

const BASE = "swochi-import", TABLE = "titres";

function ouvrir() {
  return new Promise((ok, ko) => {
    if (!window.indexedDB) { ko(new Error("IndexedDB absent")); return; }
    const r = window.indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(TABLE);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => ko(r.error);
  });
}

const cleTitre = t => JSON.stringify(t);

/** Rend { lire(titre), noter(titre, resultat) }. Sans stockage, l'import marche quand même. */
export async function ouvrirMemoireImport() {
  try {
    const base = await ouvrir();
    const connus = await new Promise((ok, ko) => {
      const m = new Map(), r = base.transaction(TABLE).objectStore(TABLE).openCursor();
      r.onsuccess = () => { const c = r.result; if (!c) ok(m); else { m.set(c.key, c.value); c.continue(); } };
      r.onerror = () => ko(r.error);
    });
    return {
      lire: t => connus.get(cleTitre(t)),
      noter: (t, r) => { try { base.transaction(TABLE, "readwrite").objectStore(TABLE).put(r, cleTitre(t)); } catch { /* base fermée ou pleine */ } },
      fermer: () => base.close(),
    };
  } catch {
    return { lire: () => undefined, noter: () => {}, fermer: () => {} };
  }
}

export function oublierImport() {
  try { window.indexedDB?.deleteDatabase(BASE); } catch { /* rien à effacer */ }
}
