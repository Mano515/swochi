import { useEffect, useRef } from "react";
import { auth } from "./firebase";
import { signOut } from "firebase/auth";
import { useTheme } from "./ThemeContext";
import { ICONES_NAV, IconeSoleil, IconeLune, IconeCroix } from "./Icones";

const ONGLETS_COMPLET = [
  { key: "suivi", label: "Suivi" },
  { key: "swipe", label: "Découvrir" },
  { key: "match", label: "Amis"      },
  { key: "mesfilms", label: "Mes listes" },
  { key: "profil", label: "Profil"    },
];

const FOCUSABLES = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function MenuBurger({ ouvert, onFermer, onglet, onOnglet, isGuest, onSeConnecter, username, totalSwipes = 0 }) {
  const drawerRef    = useRef(null);
  const fermerBtnRef = useRef(null);
  const ONGLETS      = ONGLETS_COMPLET;
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    if (drawerRef.current) drawerRef.current.inert = !ouvert;
    if (!ouvert) return;
    // Focus clavier uniquement sur ordinateur : évite le contour bleu sur mobile tactile.
    const estClavierSouris = typeof window !== "undefined"
      && window.matchMedia?.("(hover: hover) and (pointer: fine)")?.matches;
    if (estClavierSouris) fermerBtnRef.current?.focus();

    const handler = e => {
      if (e.key === "Escape") onFermer();
      if (e.key === "Tab") {
        const focusables = Array.from(drawerRef.current?.querySelectorAll(FOCUSABLES) ?? []);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last  = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first) { e.preventDefault(); last.focus(); }
        } else {
          if (document.activeElement === last)  { e.preventDefault(); first.focus(); }
        }
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [ouvert, onFermer]);

  return (
    <>
      {ouvert && (
        <div
          onClick={onFermer}
          aria-hidden="true"
          style={{
            position: "fixed", inset: 0,
            background: "rgba(0,0,0,0.55)",
            zIndex: 100,
            animation: "fonduIn 0.2s ease",
            backdropFilter: "blur(2px)",
          }}
        />
      )}

      <div
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-label="Menu de navigation"
        aria-hidden={!ouvert}
        style={{
          position: "fixed", top: 0, right: 0,
          width: "min(320px, 88vw)", height: "100%",
          background: "var(--drawer)",
          borderLeft: "1px solid var(--border)",
          zIndex: 101,
          display: "flex", flexDirection: "column",
          paddingBottom: "env(safe-area-inset-bottom)",
          transform: ouvert ? "translateX(0)" : "translateX(100%)",
          transition: "transform 0.28s cubic-bezier(0.4,0,0.2,1)",
          boxShadow: ouvert ? "var(--shadow-lg)" : "none",
        }}
      >
        {/* En-tête : identité utilisateur + bouton fermer */}
        <div style={{
          padding: "calc(16px + env(safe-area-inset-top)) 16px 16px",
          borderBottom: "1px solid var(--divider)",
          display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px",
        }}>
          {!isGuest && username ? (
            <div style={{ display: "flex", alignItems: "center", gap: "11px", minWidth: 0 }}>
              <div style={{
                width: "40px", height: "40px", borderRadius: "50%", flexShrink: 0,
                background: "linear-gradient(135deg, var(--accent), var(--accent-txt))",
                color: "#fff", fontWeight: "700", fontSize: "var(--t-md)",
                display: "flex", alignItems: "center", justifyContent: "center",
              }}>
                {username[0].toUpperCase()}
              </div>
              <div style={{ minWidth: 0 }}>
                <p style={{ margin: 0, fontSize: "var(--t-md)", fontWeight: "700", color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  @{username}
                </p>
                <p style={{ margin: 0, fontSize: "var(--t-xs)", color: "var(--text-3)" }}>
                  {totalSwipes} titre{totalSwipes > 1 ? "s" : ""} swipé{totalSwipes > 1 ? "s" : ""}
                </p>
              </div>
            </div>
          ) : (
            <span style={{ fontSize: "var(--t-md)", fontWeight: "800", letterSpacing: "0.02em", color: "var(--accent-txt)" }}>
              SWOCHI
            </span>
          )}
          <button
            ref={fermerBtnRef}
            onClick={onFermer}
            aria-label="Fermer le menu"
            style={{
              background: "var(--surface-2)", border: "1px solid var(--border)",
              color: "var(--text-2)", cursor: "pointer", lineHeight: 1, flexShrink: 0,
              display: "flex", alignItems: "center", justifyContent: "center",
              minWidth: "var(--touch)", minHeight: "var(--touch)", borderRadius: "var(--r-sm)",
            }}
          ><IconeCroix taille={16} /></button>
        </div>

        {/* Badge invité */}
        {isGuest && (
          <div style={{
            margin: "12px 12px 0",
            background: "var(--accent-doux)", border: "1px solid rgb(var(--accent-rvb) / 0.2)",
            borderRadius: "var(--r-sm)", padding: "12px 14px",
          }}>
            <p style={{ margin: "0 0 4px", fontSize: "var(--t-sm)", color: "var(--accent-txt)", fontWeight: "600" }}>
              Mode invité
            </p>
            <p style={{ margin: 0, fontSize: "var(--t-xs)", color: "var(--text-3)", lineHeight: "1.5" }}>
              Crée un compte pour sauvegarder tes swipes et rejoindre tes amis.
            </p>
          </div>
        )}

        {/* Navigation principale */}
        <nav aria-label="Navigation principale" className="menu-nav-mobile" style={{ padding: "16px 14px 0" }}>
          {ONGLETS.map(o => {
            const actif = onglet === o.key;
            return (
              <button
                key={o.key}
                onClick={() => { onOnglet(o.key); onFermer(); }}
                aria-current={actif ? "page" : undefined}
                style={{
                  width: "100%", textAlign: "left",
                  background: actif ? "var(--accent-doux)" : "transparent",
                  color: actif ? "var(--accent-txt)" : "var(--text-2)",
                  border: "none", borderRadius: "var(--r-md)",
                  padding: "14px 18px",
                  cursor: "pointer", marginBottom: "4px",
                  display: "flex", alignItems: "center", gap: "14px",
                  transition: "background 0.15s, color 0.15s",
                }}
              >
                <span style={{
                  width: "28px", display: "flex",
                  alignItems: "center", justifyContent: "center", flexShrink: 0,
                }}>
                  {(() => { const I = ICONES_NAV[o.key]; return I ? <I taille={21} /> : null; })()}
                </span>
                <span style={{
                  fontSize: "var(--t-lg)",
                  fontWeight: actif ? "700" : "500",
                  letterSpacing: "-0.2px",
                }}>{o.label}</span>
                {actif && (
                  <span style={{
                    marginLeft: "auto",
                    width: "6px", height: "6px",
                    borderRadius: "50%",
                    background: "var(--accent)",
                    flexShrink: 0,
                  }} />
                )}
              </button>
            );
          })}
        </nav>

        {/* Pied de page ancré en bas : thème + compte */}
        <div style={{ marginTop: "auto", padding: "12px 14px 16px", borderTop: "1px solid var(--divider)", display: "flex", flexDirection: "column", gap: "8px" }}>
          <button
            onClick={toggleTheme}
            style={{
              width: "100%", textAlign: "left",
              background: "var(--surface-2)", border: "1px solid var(--border)",
              color: "var(--text-2)", borderRadius: "var(--r-sm)",
              padding: "12px 14px", minHeight: "var(--touch)", cursor: "pointer",
              display: "flex", alignItems: "center", gap: "12px",
              transition: "background 0.15s",
            }}
          >
            <span style={{ display: "flex", alignItems: "center", justifyContent: "center", width: "24px", flexShrink: 0 }}>
              {theme === "dark" ? <IconeSoleil taille={19} /> : <IconeLune taille={19} />}
            </span>
            <span style={{ fontSize: "var(--t-sm)", fontWeight: "600" }}>
              {theme === "dark" ? "Mode clair" : "Mode sombre"}
            </span>
          </button>

          {isGuest ? (
            <button
              onClick={onSeConnecter}
              style={{
                width: "100%", background: "var(--accent)",
                border: "none", color: "white",
                borderRadius: "var(--r-sm)", padding: "13px", minHeight: "var(--touch)",
                fontSize: "var(--t-sm)", fontWeight: "600", cursor: "pointer",
                boxShadow: "0 4px 14px rgb(var(--accent-rvb) / 0.3)",
              }}
            >
              Se connecter / S'inscrire
            </button>
          ) : (
            <button
              onClick={() => signOut(auth)}
              style={{
                width: "100%", background: "transparent",
                border: "1px solid var(--border-2)", color: "var(--red-txt)",
                borderRadius: "var(--r-sm)", padding: "12px", minHeight: "var(--touch)",
                fontSize: "var(--t-sm)", fontWeight: "600", cursor: "pointer",
              }}
            >
              Déconnexion
            </button>
          )}
        </div>
      </div>

      <style>{`
        @keyframes fonduIn { from { opacity: 0; } to { opacity: 1; } }
      `}</style>
    </>
  );
}

export default MenuBurger;
