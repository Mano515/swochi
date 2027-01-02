import { useState, useEffect } from "react";
import { IconeCroix } from "./Icones";
import { auth } from "./firebase";
import { createUserWithEmailAndPassword, sendPasswordResetEmail, signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup, signInWithCredential } from "firebase/auth";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { estNatif } from "./native";

const MESSAGES = [
  [/invalid-credential|wrong-password|user-not-found/, "E-mail ou mot de passe incorrect."],
  [/email-already-in-use/, "Un compte existe déjà avec cet e-mail. Connecte-toi, ou choisis « Mot de passe oublié »."],
  [/invalid-email|missing-email/, "Cette adresse e-mail n'est pas valide."],
  [/weak-password|password-does-not-meet/, "Choisis un mot de passe d'au moins 6 caractères."],
  [/missing-password/, "Écris ton mot de passe."],
  [/too-many-requests/, "Trop d'essais. Attends quelques minutes, puis réessaie."],
  [/network/, "Pas de connexion Internet. Réessaie quand le réseau revient."],
  [/account-exists-with-different/, "Cet e-mail a déjà un compte avec un mot de passe. Connecte-toi avec."],
  [/user-disabled/, "Ce compte est désactivé."],
];

export function messageErreur(e) {
  const texte = `${e?.code || ""} ${e?.message || ""}`;
  return MESSAGES.find(([motif]) => motif.test(texte))?.[1] || "La connexion a échoué. Réessaie dans un instant.";
}

function Login({ onLogin, onGuest, onFermer, asPage, inscription = false }) {
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [isRegister, setIsRegister] = useState(inscription);
  const [error, setError]       = useState("");
  const [visible, setVisible]   = useState(false);
  const [oubli, setOubli]       = useState(false);
  const [envoye, setEnvoye]     = useState(false);
  const [occupe, setOccupe]     = useState(false);

  async function handleGoogle() {
    setError("");
    try {
      if (estNatif) {
        // Android : sélecteur de compte Google natif. La popup web ne
        // fonctionne pas dans une WebView, d'où le plugin.
        const { credential } = await FirebaseAuthentication.signInWithGoogle();
        if (!credential?.idToken) throw new Error("aucun jeton reçu");
        // On rejoue la session sur le SDK web : c'est lui qui alimente
        // onAuthStateChanged et les règles Firestore.
        await signInWithCredential(auth, GoogleAuthProvider.credential(credential.idToken));
      } else {
        await signInWithPopup(auth, new GoogleAuthProvider());
      }
      onLogin();
    } catch (e) {
      // Fermeture du sélecteur par l'utilisateur : ce n'est pas une erreur.
      if (/cancel|annul|closed by user/i.test(e?.message || "")) return;
      console.error("Connexion Google :", e);
      setError(messageErreur(e));
    }
  }

  async function handleSubmit() {
    if (occupe) return;
    setError("");
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) { setError(messageErreur({ code: "auth/invalid-email" })); return; }
    setOccupe(true);
    try {
      if (oubli) {
        // Même réponse que le compte existe ou non : on ne révèle pas qui est inscrit.
        await sendPasswordResetEmail(auth, email.trim()).catch(e => { if (e?.code !== "auth/user-not-found") throw e; });
        setEnvoye(true);
        return;
      }
      if (isRegister) {
        await createUserWithEmailAndPassword(auth, email.trim(), password);
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      }
      onLogin();
    } catch (e) {
      setError(messageErreur(e));
    } finally {
      setOccupe(false);
    }
  }

  const isModal = !!onFermer && !asPage;

  useEffect(() => {
    if (!isModal) return undefined;
    const onTouche = e => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", onTouche);
    return () => window.removeEventListener("keydown", onTouche);
  }, [isModal, onFermer]);

  const wrapper = isModal ? {
    position: "fixed", inset: 0, zIndex: 1000,
    background: "rgba(0,0,0,0.6)",
    backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
    display: "flex", flexDirection: "column",
    alignItems: "center", justifyContent: "center",
    padding: "24px",
    animation: "fonduIn 0.2s ease",
  } : {
    minHeight: "100vh", background: "var(--bg)",
    display: "flex", flexDirection: "column",
    alignItems: "center", justifyContent: "center",
    color: "var(--text)", padding: "24px",
  };

  return (
    <div style={wrapper} onClick={isModal ? (e => { if (e.target === e.currentTarget) onFermer(); }) : undefined}>
      {/* Logo — masqué en modal */}
      {!isModal && (
        <div style={{ textAlign: "center", marginBottom: "36px" }}>
          <h1 style={{ fontSize: "var(--t-3xl)", letterSpacing: "3px", margin: "0 0 8px", color: "var(--text)" }}>
            🎬 SWOCHI
          </h1>
          <p style={{ color: "var(--text-3)", margin: 0, fontSize: "var(--t-sm)" }}>Tes séries et tes films, au même endroit</p>
        </div>
      )}

      {/* Carte formulaire */}
      <form noValidate onSubmit={e => { e.preventDefault(); handleSubmit(); }} style={{
        background: "var(--surface)", borderRadius: "var(--r-lg)",
        padding: "32px 28px", width: "100%", maxWidth: "340px",
        display: "flex", flexDirection: "column", gap: "16px",
        boxShadow: "var(--shadow-lg)", border: "1px solid var(--border)",
        position: "relative",
      }}>
        {isModal && (
          <button type="button" onClick={onFermer} style={{
            position: "absolute", top: "10px", right: "10px",
            background: "var(--surface-2)", border: "1px solid var(--border)",
            color: "var(--text-3)", borderRadius: "50%",
            minWidth: "var(--touch)", minHeight: "var(--touch)", cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "var(--t-sm)",
          }} aria-label="Fermer"><IconeCroix taille={16} /></button>
        )}
        <h2 style={{ margin: "0 0 4px", fontSize: "var(--t-xl)", fontWeight: "700", color: "var(--text)" }}>
          {oubli ? "Mot de passe oublié" : isRegister ? "Créer un compte" : "Se connecter"}
        </h2>

        {oubli && !envoye && <p style={texteStyle}>Écris l'adresse de ton compte : tu recevras un lien pour choisir un nouveau mot de passe.</p>}
        {envoye && <p role="status" style={texteStyle}><strong>Regarde tes e-mails.</strong> Si un compte existe pour {email.trim()}, le lien vient de partir. Pense aux indésirables.</p>}

        {/* Email */}
        {!envoye && <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <label htmlFor="login-email" style={labelStyle}>Adresse e-mail</label>
          <input
            id="login-email"
            type="email"
            placeholder="exemple@mail.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
            autoComplete="email"
            style={inputStyle}
          />
        </div>}

        {/* Mot de passe */}
        {!oubli && <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <label htmlFor="login-password" style={labelStyle}>Mot de passe</label>
          <div style={{ display: "flex", gap: "8px" }}>
          <input
            id="login-password"
            type={visible ? "text" : "password"}
            placeholder="••••••••"
            value={password}
            onChange={e => setPassword(e.target.value)}
            autoComplete={isRegister ? "new-password" : "current-password"}
            style={{ ...inputStyle, flex: 1, minWidth: 0 }}
          />
          <button type="button" aria-pressed={visible} onClick={() => setVisible(v => !v)} style={{ ...lienStyle, alignSelf: "center" }}>{visible ? "Masquer" : "Afficher"}</button>
          </div>
          {!isRegister && (
            <button type="button" onClick={() => { setOubli(true); setError(""); }} style={lienStyle}>Mot de passe oublié ?</button>
          )}
        </div>}

        {error && (
          <p role="alert" style={{ color: "var(--red-txt)", fontSize: "var(--t-sm)", margin: 0 }}>{error}</p>
        )}

        {!envoye && <button type="submit" disabled={occupe} style={{
          background: "var(--accent)", color: "white",
          border: "none", borderRadius: "var(--r-pill)",
          padding: "15px", fontSize: "var(--t-md)",
          fontWeight: "700", cursor: "pointer",
          boxShadow: "0 4px 14px rgb(var(--accent-rvb) / 0.35)",
          marginTop: "2px",
        }}>
          {oubli ? "Recevoir le lien" : isRegister ? "Créer le compte" : "Se connecter"}
        </button>}

        {oubli ? (
          <button type="button" onClick={() => { setOubli(false); setEnvoye(false); setError(""); }} style={{ ...lienStyle, alignSelf: "center" }}>Retour à la connexion</button>
        ) : <>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <div style={{ flex: 1, height: "1px", background: "var(--divider)" }} />
          <span style={{ color: "var(--text-4)", fontSize: "var(--t-xs)" }}>ou</span>
          <div style={{ flex: 1, height: "1px", background: "var(--divider)" }} />
        </div>

        <button type="button" onClick={handleGoogle} style={{
          background: "#ffffff", color: "#1a1a1a",
          border: "1px solid rgba(0,0,0,0.12)", borderRadius: "var(--r-pill)",
          padding: "13px", fontSize: "var(--t-md)",
          fontWeight: "600", cursor: "pointer",
          display: "flex", alignItems: "center", justifyContent: "center", gap: "10px",
          boxShadow: "0 1px 4px rgba(0,0,0,0.15)",
        }}>
          <img src="https://www.gstatic.com/firebasejs/ui/2.0.0/images/auth/google.svg" alt="" aria-hidden="true" width="18" />
          Continuer avec Google
        </button>

        <button
          type="button"
          onClick={() => { setIsRegister(r => !r); setError(""); }}
          style={{
            background: "none", border: "1px solid var(--border-2)",
            color: "var(--text-2)", fontSize: "var(--t-sm)", borderRadius: "var(--r-pill)",
            textAlign: "center", cursor: "pointer",
            padding: "10px 0", fontWeight: "500",
          }}
        >
          {isRegister ? "Déjà un compte ? Se connecter" : "Pas de compte ? S'inscrire"}
        </button>
        </>}
      </form>

      {/* Mode invité — uniquement sur la page de démarrage */}
      {!isModal && (
        <div style={{ marginTop: "28px", textAlign: "center" }}>
          <p style={{ color: "var(--text-4)", fontSize: "var(--t-sm)", marginBottom: "12px" }}>
            Pas prêt à créer un compte ?
          </p>
          <button onClick={onGuest} style={{
            background: "transparent",
            border: "1px solid var(--border-2)",
            color: "var(--text-3)", borderRadius: "var(--r-pill)",
            padding: "11px 26px", fontSize: "var(--t-sm)",
            cursor: "pointer",
          }}>
            Continuer sans compte →
          </button>
        </div>
      )}
    </div>
  );
}

const texteStyle = { margin: 0, fontSize: "var(--t-sm)", lineHeight: 1.5, color: "var(--text)" };
const lienStyle = { alignSelf: "flex-start", minHeight: "var(--touch)", padding: 0, background: "none", border: 0, color: "var(--accent-txt)", fontSize: "var(--t-sm)", fontWeight: "600", cursor: "pointer" };
const labelStyle = { fontSize: "var(--t-sm)", color: "var(--text)", fontWeight: "500" };

const inputStyle = {
  background: "var(--input-bg)", border: "1px solid var(--input-border)",
  borderRadius: "var(--r-sm)", padding: "13px 14px",
  color: "var(--text)", fontSize: "var(--t-md)", outline: "none",
};

export default Login;
