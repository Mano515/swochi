import { createContext, useContext, useEffect, useState } from "react";
import { synchroniserBarreStatut } from "./native";

const ThemeContext = createContext({ theme: "dark", choix: "dark", choisir: () => {}, toggleTheme: () => {} });
const clairSysteme = () => window.matchMedia?.("(prefers-color-scheme: light)");

/** `choix` : dark | light | system. `theme` : ce qui s'affiche. Sombre tant que rien n'est choisi. */
export function ThemeProvider({ children }) {
  const [choix, choisir] = useState(() => localStorage.getItem("swochi_theme") || "dark");
  const [systemeClair, setSystemeClair] = useState(() => Boolean(clairSysteme()?.matches));
  const theme = choix === "system" ? (systemeClair ? "light" : "dark") : choix;

  useEffect(() => {
    const regle = clairSysteme();
    const suivre = e => setSystemeClair(e.matches);
    regle?.addEventListener?.("change", suivre);
    return () => regle?.removeEventListener?.("change", suivre);
  }, []);

  useEffect(() => { localStorage.setItem("swochi_theme", choix); }, [choix]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    synchroniserBarreStatut(theme);   // app native uniquement
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, choix, choisir, toggleTheme: () => choisir(theme === "dark" ? "light" : "dark") }}>
      {children}
    </ThemeContext.Provider>
  );
}

export const useTheme = () => useContext(ThemeContext);
