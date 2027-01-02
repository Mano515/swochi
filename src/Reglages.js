/* Réglages de l'appareil, dans Profil. */

import { useTheme } from "./ThemeContext";

const THEMES = [
  { cle: "dark",   libelle: "Sombre" },
  { cle: "light",  libelle: "Clair" },
  { cle: "system", libelle: "Système" },
];

export default function Reglages({ onSeDeconnecter }) {
  const { choix, choisir } = useTheme();
  return (
    <section aria-label="Réglages" className="donnees">
      <h2 className="suivi-titre">Réglages</h2>
      <div className="donnees-bloc">
        <h3>Apparence</h3>
        <div role="group" aria-label="Thème" className="segments" style={{ margin: 0 }}>
          {THEMES.map(t => (
            <button key={t.cle} type="button" aria-pressed={choix === t.cle} onClick={() => choisir(t.cle)}>{t.libelle}</button>
          ))}
        </div>
      </div>
      {onSeDeconnecter && (
        <button type="button" className="suivi-btn mobile-only reglages-sortie" onClick={onSeDeconnecter}>Se déconnecter</button>
      )}
    </section>
  );
}
