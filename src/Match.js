import { useState, useEffect, useCallback } from "react";
import { IconeAmis, IconeBoite, IconeCadenas, IconeCoche, IconeCopier, IconeCroix, IconeDe, IconeFleche, IconePartage } from "./Icones";
import { cleMedia, typeDe } from "./filtres";
import FicheFilm from "./FicheFilm";
import { db } from "./firebase";
import { partagerLien, SITE } from "./partagerTexte";
import { lirePartage, majAmis, retirerAmi, uidDuPseudo } from "./partage";
import {
  collection, query, where, getDocsFromServer,
  setDoc, updateDoc, deleteDoc, doc,
  serverTimestamp,
} from "firebase/firestore";

// ─── Confettis ────────────────────────────────────────────────────────────────

function useConfettis(actif) {
  const [confettis, setConfettis] = useState([]);
  useEffect(() => {
    if (!actif) { setConfettis([]); return; }
    const couleurs = ["#22c55e", "#1d63cd", "#f59e0b", "#3b82f6", "#ef4444", "#ec4899"];
    const items = Array.from({ length: 60 }, (_, i) => ({
      id: i,
      x: Math.random() * 100,
      delai: Math.random() * 1.2,
      duree: 1.5 + Math.random() * 1.5,
      couleur: couleurs[Math.floor(Math.random() * couleurs.length)],
      taille: 6 + Math.random() * 8,
      rotation: Math.random() * 360,
      rond: Math.random() > 0.5,
    }));
    setConfettis(items);
    const t = setTimeout(() => setConfettis([]), 4000);
    return () => clearTimeout(t);
  }, [actif]);
  return confettis;
}

// ─── Avatar lettre ────────────────────────────────────────────────────────────

function Avatar({ username, size = 36 }) {
  return (
    <div style={{
      width: size, height: size, borderRadius: "50%",
      background: "linear-gradient(135deg, var(--accent), var(--accent-txt))",
      display: "flex", alignItems: "center", justifyContent: "center",
      fontSize: size * 0.4, fontWeight: "bold", color: "white",
      flexShrink: 0,
    }}>
      {username?.[0]?.toUpperCase() ?? "?"}
    </div>
  );
}

// ─── Vue principale : liste d'amis ────────────────────────────────────────────

function VueAmis({ amis, erreur, demandesRecues, erreurDemande, username, onComparer, onRetirer, onAccepter, onRefuser, onAjouter, onCopier, onPartager, copied }) {
  const [aRetirer, setARetirer] = useState(null);
  const [etatRetrait, setEtatRetrait] = useState("");

  async function retirer(ami) {
    setEtatRetrait("envoi");
    try {
      await onRetirer(ami);
      setARetirer(null);
      setEtatRetrait("");
    } catch (e) {
      console.error("Retrait d'un ami :", e);
      setEtatRetrait("echec");
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>

      <button onClick={onAjouter} style={{
        background: "var(--accent)", color: "white",
        border: "none", borderRadius: "var(--r-md)",
        padding: "14px", fontSize: "var(--t-md)",
        fontWeight: "700", cursor: "pointer",
        display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
        boxShadow: "0 4px 14px rgb(var(--accent-rvb) / 0.3)",
      }}>
        + Ajouter un ami
      </button>

      {/* Demandes reçues */}
      {demandesRecues.length > 0 && (
        <section>
          <p style={titreSectionStyle}><IconeBoite taille={15} /> Demandes reçues ({demandesRecues.length})</p>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {demandesRecues.map(d => (
              <div key={d.id} style={carteStyle}>
                <Avatar username={d.username} />
                <span style={pseudoStyle}>@{d.username}</span>
                <button onClick={() => onAccepter(d)} style={btnVertStyle}>Accepter</button>
                <button onClick={() => onRefuser(d)} style={btnGrisStyle} aria-label="Refuser la demande"><IconeCroix taille={15} /></button>
              </div>
            ))}
          </div>
          {erreurDemande && <p role="alert" className="erreur-ligne">{erreurDemande}</p>}
        </section>
      )}

      {/* Mes amis */}
      <section>
        <p style={titreSectionStyle}>
          <IconeAmis taille={15} /> Mes amis {amis.length > 0 ? `(${amis.length})` : ""}
        </p>
        {amis.length === 0 ? (
          <div style={{
            background: "var(--surface)", borderRadius: "var(--r-md)",
            padding: "28px", textAlign: "center",
            border: "1px solid var(--border)",
          }}>
            <p style={{ color: "var(--text-3)", fontSize: "var(--t-sm)", margin: 0, lineHeight: "1.6" }}>
              {erreur
                ? "Impossible de charger tes amis sans réseau."
                : <>Aucun ami pour l'instant.<br />Ajoute quelqu'un pour comparer vos listes !</>}
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
            {amis.map(a => aRetirer === a.uid ? (
              <div key={a.id} role="group" aria-label={`Retirer @${a.username}`} style={{ ...carteStyle, flexWrap: "wrap" }}>
                <p style={{ margin: 0, flexBasis: "100%", fontSize: "var(--t-sm)", lineHeight: 1.5 }}>
                  <strong>Retirer @{a.username} de tes amis ?</strong> Vous ne verrez plus vos listes « À voir ».
                  {etatRetrait === "echec" && <span role="alert"><br />Le retrait a échoué. Vérifie ta connexion.</span>}
                </p>
                <button type="button" className="suivi-btn donnees-danger" disabled={etatRetrait === "envoi"} onClick={() => retirer(a)}>Retirer</button>
                <button type="button" className="suivi-btn" onClick={() => { setARetirer(null); setEtatRetrait(""); }}>Annuler</button>
              </div>
            ) : (
              <div key={a.id} style={carteStyle}>
                <Avatar username={a.username} />
                <span style={pseudoStyle}>@{a.username}</span>
                <button onClick={() => onComparer(a)} style={{
                  display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "7px", 
                  background: "var(--accent-doux)", color: "var(--accent-txt)",
                  border: "1px solid rgb(var(--accent-rvb) / 0.25)",
                  borderRadius: "var(--r-lg)", padding: "0 16px", minHeight: "var(--touch)",
                  fontSize: "var(--t-sm)", fontWeight: "600",
                  cursor: "pointer", flexShrink: 0,
                }}>
                  Comparer <IconeFleche taille={15} />
                </button>
                <button type="button" onClick={() => { setARetirer(a.uid); setEtatRetrait(""); }} style={btnGrisStyle} aria-label={`Retirer @${a.username} de mes amis`}><IconeCroix taille={15} /></button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Mon pseudo */}
      {username && (
        <section>
          <p style={titreSectionStyle}>Mon pseudo</p>
          <div style={{
            background: "var(--surface)", border: "1px solid var(--border)",
            borderRadius: "var(--r-md)", padding: "16px",
            boxShadow: "var(--shadow-sm)",
            display: "flex", flexDirection: "column", gap: "12px",
          }}>
            {/* Pseudo sélectionnable en grand */}
            <div style={{
              background: "var(--surface-2)", borderRadius: "var(--r-sm)",
              padding: "12px 14px",
              display: "flex", alignItems: "center", justifyContent: "space-between",
            }}>
              <span style={{
                fontSize: "var(--t-xl)", fontWeight: "800", color: "var(--text)",
                letterSpacing: "0.5px",
                userSelect: "text", WebkitUserSelect: "text",
                cursor: "text",
              }}>
                @{username}
              </span>
              {/* Bouton copier le pseudo brut */}
              <button
                onClick={onCopier}
                aria-label="Copier le pseudo"
                style={{
                  background: copied === "pseudo" ? "var(--green)" : "var(--surface-3)",
                  color: copied === "pseudo" ? "white" : "var(--text-2)",
                  border: "none", borderRadius: "var(--r-xs)",
                  padding: "0 12px", minHeight: "var(--touch)", fontSize: "var(--t-sm)",
                  fontWeight: "600", cursor: "pointer", flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "7px", 
                  transition: "background 0.2s, color 0.2s",
                }}
              >
                {copied === "pseudo" ? <><IconeCoche taille={15} /> Copié</> : <><IconeCopier taille={15} /> Copier</>}
              </button>
            </div>

            {/* Bouton partager avec message */}
            <button
              onClick={onPartager}
              aria-label="Partager mon pseudo"
              style={{
                background: copied === "partage" ? "var(--green)" : "var(--accent)",
                color: "white", border: "none",
                borderRadius: "var(--r-sm)", padding: "12px",
                fontSize: "var(--t-sm)", fontWeight: "600",
                cursor: "pointer", width: "100%", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "7px", 
                transition: "background 0.2s",
                boxShadow: copied === "partage" ? "0 4px 14px rgba(34,197,94,0.3)" : "0 4px 14px rgb(var(--accent-rvb) / 0.25)",
              }}
            >
              {copied === "partage" ? <><IconeCoche taille={16} /> Invitation copiée&nbsp;!</> : <><IconePartage taille={16} /> Partager mon pseudo</>}
            </button>
            {copied === "echec" && <p role="alert" className="erreur-ligne">Copie impossible ici. Ton pseudo : @{username}</p>}
          </div>
        </section>
      )}
    </div>
  );
}

// ─── Vue : ajouter un ami ─────────────────────────────────────────────────────

function VueAjouter({ myUid, myUsername, onRetour, pseudoInitial = "" }) {
  const [pseudo, setPseudo]               = useState(pseudoInitial);
  const [resultat, setResultat]           = useState(null);
  const [loading, setLoading]             = useState(false);
  const [loadingAction, setLoadingAction] = useState(false);
  const [succès, setSuccès]               = useState(false);
  const [erreurEnvoi, setErreurEnvoi]     = useState("");

  async function chercher() {
    if (!pseudo.trim()) return;
    setLoading(true);
    setResultat(null);
    setSuccès(false);
    setErreurEnvoi("");
    const cible = pseudo.trim().toLowerCase().replace(/^@/, "");
    if (cible === myUsername) {
      setResultat({ etat: "soi_meme" });
      setLoading(false);
      return;
    }
    try {
      // Une barre oblique désignerait un autre chemin Firestore : pseudo impossible.
      const cibleUid = /^[a-z0-9_]+$/.test(cible) ? await uidDuPseudo(cible) : null;
      if (!cibleUid) { setResultat({ etat: "not_found" }); setLoading(false); return; }

      // Requêtes simples sur un seul champ (règles Firestore OR + queries)
      const [sentSnap, receivedSnap] = await Promise.all([
        getDocsFromServer(query(collection(db, "friendRequests"), where("fromUid", "==", myUid))),
        getDocsFromServer(query(collection(db, "friendRequests"), where("toUid",   "==", myUid))),
      ]);

      const sentDoc     = sentSnap.docs.find(d => d.data().toUid   === cibleUid);
      const receivedDoc = receivedSnap.docs.find(d => d.data().fromUid === cibleUid);

      let etat = "aucun";
      if (sentDoc)     { etat = sentDoc.data().status     === "accepted" ? "ami" : "envoyée"; }
      if (receivedDoc) { etat = receivedDoc.data().status === "accepted" ? "ami" : "recue"; }

      setResultat({ uid: cibleUid, username: cible, etat, demande: receivedDoc?.id });
    } catch (e) {
      console.error("Erreur recherche ami:", e?.code, e?.message);
      const etat = e?.code === "permission-denied" ? "permission" : "erreur";
      setResultat({ etat });
    }
    setLoading(false);
  }

  useEffect(() => { if (pseudoInitial) chercher(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function envoyerDemande(cibleUid, cibleUsername) {
    setLoadingAction(true);
    setErreurEnvoi("");
    try {
      // Même identifiant pour la même paire : un doublon est refusé par les règles.
      await setDoc(doc(db, "friendRequests", `${myUid}_${cibleUid}`), {
        fromUid:      myUid,
        fromUsername: myUsername,
        toUid:        cibleUid,
        toUsername:   cibleUsername,
        status:       "pending",
        createdAt:    serverTimestamp(),
      });
      setSuccès(true);
      setResultat(r => ({ ...r, etat: "envoyée" }));
    } catch (e) {
      console.error("Erreur envoi demande:", e);
      setErreurEnvoi("Impossible d'envoyer la demande, réessaie.");
    }
    setLoadingAction(false);
  }

  async function accepter() {
    setLoadingAction(true);
    try {
      await updateDoc(doc(db, "friendRequests", resultat.demande), { status: "accepted" });
      await majAmis(myUid).catch(e => console.error("Partage avec l'ami :", e)); // repris au prochain passage sur Amis
      setResultat(r => ({ ...r, etat: "ami" }));
    } catch (e) {
      console.error("Demande acceptée :", e);
      setErreurEnvoi("Impossible d'accepter pour l'instant. Réessaie.");
    }
    setLoadingAction(false);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "20px" }}>

      <button onClick={onRetour} style={btnRetourStyle}><IconeFleche vers="gauche" taille={15} /> Retour</button>

      <div>
        <h3 style={{ margin: "0 0 4px", fontSize: "var(--t-lg)", color: "var(--text)" }}>Ajouter un ami</h3>
        <p style={{ color: "var(--text-3)", fontSize: "var(--t-sm)", margin: 0 }}>
          Entre son pseudo pour lui envoyer une demande. Vous verrez vos listes « À voir » une fois la demande acceptée.
        </p>
      </div>

      <div style={{ display: "flex", gap: "8px" }}>
        {/* Champ avec @ fixe devant */}
        <div style={{
          flex: 1, display: "flex", alignItems: "center",
          background: "var(--input-bg)", border: "1px solid var(--input-border)",
          borderRadius: "var(--r-sm)", overflow: "hidden",
        }}>
          <span style={{
            padding: "0 0 0 14px",
            fontSize: "var(--t-md)", fontWeight: "700",
            color: "var(--text-3)", flexShrink: 0,
            userSelect: "none",
          }}>@</span>
          <input
            type="text"
            aria-label="Pseudo de ton ami"
            autoCapitalize="none"
            autoCorrect="off"
            placeholder="pseudo de ton ami"
            value={pseudo.replace(/^@/, "")}
            onChange={e => setPseudo(e.target.value.replace(/^@/, ""))}
            onKeyDown={e => e.key === "Enter" && chercher()}
            style={{
              flex: 1, minWidth: 0, background: "transparent", border: "none",
              padding: "13px 14px 13px 6px",
              color: "var(--text)", fontSize: "var(--t-md)", outline: "none",
            }}
          />
        </div>
        <button onClick={chercher} disabled={loading} style={{
          background: "var(--accent)", color: "white",
          border: "none", borderRadius: "var(--r-sm)",
          padding: "0 18px", fontSize: "var(--t-sm)",
          fontWeight: "700", cursor: "pointer",
          opacity: loading ? 0.7 : 1, flexShrink: 0,
        }}>
          {loading ? "…" : "Chercher"}
        </button>
      </div>

      {resultat && (
        <div style={{
          background: "var(--surface)", borderRadius: "var(--r-md)",
          padding: "16px", border: "1px solid var(--border)",
          animation: "slideUp 0.2s ease-out",
        }}>
          {resultat.etat === "not_found" && (
            <p style={{ color: "var(--text-3)", margin: 0, fontSize: "var(--t-sm)" }}>
              Aucun utilisateur avec ce pseudo. Vérifie l'orthographe.
            </p>
          )}
          {resultat.etat === "soi_meme" && (
            <p style={{ color: "var(--text-3)", margin: 0, fontSize: "var(--t-sm)" }}>
              C'est toi ! Entre le pseudo d'un ami 😄
            </p>
          )}
          {resultat.etat === "erreur" && (
            <p style={{ color: "var(--red-txt)", margin: 0, fontSize: "var(--t-sm)" }}>
              La recherche n'a pas abouti. Réessaie.
            </p>
          )}
          {resultat.etat === "permission" && (
            <p style={{ color: "var(--amber-txt)", margin: 0, fontSize: "var(--t-sm)" }}>
              Recherche impossible pour l'instant. Vérifie ta connexion puis réessaie.
            </p>
          )}
          {resultat.etat === "ami" && (
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <Avatar username={resultat.username} />
              <div>
                <p style={{ margin: "0 0 2px", fontWeight: "700", color: "var(--text)" }}>@{resultat.username}</p>
                <p style={{ ...ligneIcone, color: "var(--green-txt)", fontSize: "var(--t-sm)" }}><IconeCoche taille={15} /> Vous êtes déjà amis</p>
              </div>
            </div>
          )}
          {resultat.etat === "envoyée" && (
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <Avatar username={resultat.username} />
              <div>
                <p style={{ margin: "0 0 2px", fontWeight: "700", color: "var(--text)" }}>@{resultat.username}</p>
                <p style={{ margin: 0, color: "var(--amber-txt)", fontSize: "var(--t-sm)" }}>
                  {succès ? <><IconeCoche taille={15} /> Demande envoyée&nbsp;!</> : "Demande déjà envoyée"}
                </p>
              </div>
            </div>
          )}
          {resultat.etat === "recue" && (
            <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
              <Avatar username={resultat.username} />
              <div>
                <p style={{ margin: "0 0 2px", fontWeight: "700", color: "var(--text)" }}>@{resultat.username}</p>
                <p style={{ margin: 0, color: "var(--blue-txt)", fontSize: "var(--t-sm)" }}>
                  Cette personne t'a déjà envoyé une demande.
                </p>
                <button type="button" className="suivi-btn suivi-btn--plein" disabled={loadingAction} onClick={accepter} style={{ marginTop: "8px" }}>Accepter</button>
              </div>
            </div>
          )}
          {resultat.etat === "aucun" && (
            <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
                  <Avatar username={resultat.username} />
                  <p style={{ margin: 0, fontWeight: "700", color: "var(--text)" }}>@{resultat.username}</p>
                </div>
                <button
                  onClick={() => envoyerDemande(resultat.uid, resultat.username)}
                  disabled={loadingAction}
                  style={{
                    background: "var(--accent)", color: "white",
                    border: "none", borderRadius: "var(--r-lg)",
                    padding: "0 16px", minHeight: "var(--touch)", fontSize: "var(--t-sm)",
                    fontWeight: "700", cursor: "pointer",
                    opacity: loadingAction ? 0.7 : 1, flexShrink: 0,
                  }}
                >
                  {loadingAction ? "…" : "Ajouter"}
                </button>
              </div>
              {erreurEnvoi && (
                <p role="alert" style={{ margin: 0, color: "var(--red-txt)", fontSize: "var(--t-sm)" }}>
                  {erreurEnvoi}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Vue : comparaison de listes ──────────────────────────────────────────────

function VueComparer({ ami, listesUser, onRetour, retourEnfantRef }) {
  const [matches, setMatches]         = useState(null);
  const [indisponible, setIndisponible] = useState(null); // "partage" | "reseau"
  const [filtreMedia, setFiltreMedia] = useState("all");
  const [filmTire, setFilmTire]       = useState(null);
  const [filmDetail, setFilmDetail]   = useState(null);
  const [loading, setLoading]         = useState(true);
  const confettis = useConfettis(matches !== null && matches.length > 0 && !loading);

  useEffect(() => {
    async function charger() {
      try {
        const aVoirAmi = await lirePartage(ami.uid);
        if (!aVoirAmi) { setIndisponible("partage"); setLoading(false); return; }
        const clesUser     = new Set((listesUser.aVoir || []).map(cleMedia));
        const filmsCommuns = aVoirAmi.filter(f => clesUser.has(cleMedia(f)));
        setMatches(filmsCommuns);
      } catch {
        setIndisponible("reseau");
      }
      setLoading(false);
    }
    charger();
  }, [ami, listesUser]);

  const matchesFiltres = !matches ? []
    : filtreMedia === "all" ? matches
    : matches.filter(f => typeDe(f) === filtreMedia);

  const aFilmsEtSeries = Boolean(
    matches?.some(f => typeDe(f) === "movie") && matches?.some(f => typeDe(f) === "tv")
  );

  function tirerAuSort() {
    if (matchesFiltres.length === 0) return;
    const pool   = filmTire ? matchesFiltres.filter(f => cleMedia(f) !== cleMedia(filmTire)) : matchesFiltres;
    const source = pool.length > 0 ? pool : matchesFiltres;
    setFilmTire(source[Math.floor(Math.random() * source.length)]);
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>

      {/* Confettis */}
      <div aria-hidden="true">
        {confettis.map(c => (
          <div key={c.id} style={{
            position: "fixed", top: "-10px", left: `${c.x}vw`,
            width: c.taille, height: c.taille,
            background: c.couleur,
            borderRadius: c.rond ? "50%" : "2px",
            animation: `tomber ${c.duree}s ${c.delai}s ease-in forwards`,
            transform: `rotate(${c.rotation}deg)`,
            zIndex: 999, pointerEvents: "none",
          }} />
        ))}
      </div>

      <button onClick={onRetour} style={btnRetourStyle}><IconeFleche vers="gauche" taille={15} /> Retour</button>

      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        <Avatar username={ami.username} size={42} />
        <div>
          <p style={{ margin: 0, fontSize: "var(--t-lg)", fontWeight: "bold" }}>@{ami.username}</p>
          <p style={{ margin: 0, color: "var(--text-3)", fontSize: "var(--t-sm)" }}>Films & séries à voir en commun</p>
        </div>
      </div>

      {loading ? (
        <p role="status" style={{ color: "var(--text-3)", textAlign: "center", padding: "20px" }}>Chargement…</p>
      ) : (
        <div aria-live="polite">
          {matches === null || matches.length === 0 ? (
            <div style={{
              background: "var(--surface)", borderRadius: "var(--r-md)",
              padding: "28px", textAlign: "center",
              border: "1px solid var(--border)",
            }}>
              <p style={{ fontSize: "var(--t-2xl)", margin: "0 0 12px" }}>🤷</p>
              <p style={{ color: "var(--text-3)", margin: 0, fontSize: "var(--t-sm)", lineHeight: "1.6" }}>
                {indisponible === "partage"
                  ? <>@{ami.username} doit ouvrir Swochi une fois pour partager sa liste « À voir » avec toi.</>
                  : indisponible === "reseau"
                    ? "Impossible de charger sa liste. Vérifie ta connexion puis réessaie."
                    : <>Aucun titre en commun pour l'instant.<br />Ajoutez chacun des titres à voir !</>}
              </p>
            </div>
          ) : (
            <>
              <div style={{
                background: "rgba(34,197,94,0.08)", border: "1px solid rgba(34,197,94,0.2)",
                borderRadius: "var(--r-md)", padding: "16px",
                textAlign: "center", marginBottom: "12px",
              }}>
                <p style={{ fontSize: "var(--t-2xl)", margin: "0 0 4px" }}>🎉</p>
                <p style={{ color: "var(--green-txt)", fontSize: "var(--t-md)", fontWeight: "700", margin: 0 }}>
                  {matches.length} titre{matches.length > 1 ? "s" : ""} en commun !
                </p>
              </div>

              {aFilmsEtSeries && (
                <div role="group" aria-label="Filtrer par type" style={{ display: "flex", gap: "6px", marginBottom: "12px" }}>
                  {[
                    { key: "all",   label: "Tous"   },
                    { key: "movie", label: "Films"  },
                    { key: "tv",    label: "Séries" },
                  ].map(opt => {
                    const actif = filtreMedia === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        aria-pressed={actif}
                        onClick={() => { setFiltreMedia(opt.key); setFilmTire(null); }}
                        style={{
                          background: actif ? "var(--accent)" : "var(--surface-2)",
                          color: actif ? "#fff" : "var(--text-2)",
                          border: `1px solid ${actif ? "var(--accent)" : "var(--border)"}`,
                          borderRadius: "var(--r-pill)",
                          padding: "0 18px",
                          minHeight: "var(--touch)",
                          fontSize: "var(--t-sm)",
                          fontWeight: actif ? "700" : "600",
                          cursor: "pointer",
                        }}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <button onClick={tirerAuSort} style={{
                background: "var(--amber)", color: "var(--bg)",
                border: "none", borderRadius: "var(--r-md)",
                padding: "14px", fontSize: "var(--t-md)",
                fontWeight: "700", cursor: "pointer",
                width: "100%", marginBottom: "12px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "7px", 
                boxShadow: "0 4px 14px rgba(245,158,11,0.3)",
              }}>
                <IconeDe taille={18} /> {filmTire ? "Tirer un autre titre" : "Choisir au sort"}
              </button>

              {filmTire && (
                <button
                  type="button"
                  onClick={() => setFilmDetail(filmTire)}
                  style={{
                    width: "100%", textAlign: "left", cursor: "pointer",
                    display: "flex", gap: "14px", alignItems: "center",
                    background: "rgba(245,158,11,0.08)", border: "1px solid rgba(245,158,11,0.28)",
                    borderRadius: "var(--r-md)", padding: "14px", marginBottom: "12px",
                    animation: "slideUp 0.25s ease-out",
                  }}
                >
                  {filmTire.poster_path ? (
                    <img
                      src={`https://image.tmdb.org/t/p/w92${filmTire.poster_path}`}
                      alt={`Affiche de ${filmTire.title}`}
                      style={{ borderRadius: "var(--r-xs)", width: "54px", flexShrink: 0 }}
                    />
                  ) : (
                    <div style={{ width: "54px", height: "81px", borderRadius: "var(--r-xs)", background: "var(--surface-3)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                      {typeDe(filmTire) === "tv" ? "📺" : "🎬"}
                    </div>
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <p style={{ margin: "0 0 4px", fontSize: "var(--t-xs)", color: "var(--amber-txt)", fontWeight: "700", letterSpacing: "0.8px", textTransform: "uppercase" }}>
                      Ce soir on regarde {typeDe(filmTire) === "tv" ? "· Série" : ""}
                    </p>
                    <p style={{ margin: 0, fontSize: "var(--t-md)", fontWeight: "700", color: "var(--text)" }}>{filmTire.title}</p>
                    <p style={{ margin: "4px 0 0", fontSize: "var(--t-xs)", color: "var(--text-3)" }}>Voir où regarder et la bande-annonce ›</p>
                  </div>
                </button>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                {matchesFiltres.map(film => {
                  const estTire = filmTire && cleMedia(filmTire) === cleMedia(film);
                  const estSerie = typeDe(film) === "tv";
                  return (
                    <button
                      key={cleMedia(film)}
                      type="button"
                      onClick={() => setFilmDetail(film)}
                      style={{
                        width: "100%", textAlign: "left", cursor: "pointer",
                        display: "flex", gap: "12px", alignItems: "center",
                        background: estTire ? "rgba(245,158,11,0.08)" : "var(--surface)",
                        border: `1px solid ${estTire ? "rgba(245,158,11,0.25)" : "var(--border)"}`,
                        borderRadius: "var(--r-sm)", padding: "10px",
                        transition: "all 0.2s",
                      }}
                    >
                      {film.poster_path ? (
                        <img
                          src={`https://image.tmdb.org/t/p/w92${film.poster_path}`}
                          alt={`Affiche de ${film.title}`}
                          style={{ borderRadius: "var(--r-xs)", width: "44px", flexShrink: 0 }}
                        />
                      ) : (
                        <div style={{ width: "44px", height: "66px", borderRadius: "var(--r-xs)", background: "var(--surface-3)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                          {estSerie ? "📺" : "🎬"}
                        </div>
                      )}
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <span style={{ display: "block", fontSize: "var(--t-sm)", color: "var(--text)", fontWeight: "500" }}>{film.title}</span>
                        {estSerie && (
                          <span style={{
                            display: "inline-block", marginTop: "3px",
                            background: "var(--accent-doux)", color: "var(--accent-txt)",
                            borderRadius: "var(--r-pill)", padding: "1px 7px",
                            fontSize: "var(--t-2xs)", fontWeight: "700",
                          }}>
                            Série
                          </span>
                        )}
                      </div>
                      <span style={{ color: "var(--text-4)", fontSize: "var(--t-md)", flexShrink: 0 }}>›</span>
                    </button>
                  );
                })}
              </div>
              <FicheFilm
                film={filmDetail}
                onClose={() => setFilmDetail(null)}
                retourEnfantRef={retourEnfantRef}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Composant principal ──────────────────────────────────────────────────────

function Match({ user, username, listesUser, isGuest, onSeConnecter, retourEnfantRef, pseudoInvite, onPseudoLu }) {
  const [vue, setVue]                       = useState("amis");
  const [pseudoInitial, setPseudoInitial]   = useState("");
  const [amis, setAmis]                     = useState([]);
  const [demandesRecues, setDemandesRecues] = useState([]);
  const [erreurAmis, setErreurAmis]         = useState(false);
  const [erreurDemande, setErreurDemande] = useState("");
  const [amiSelectionne, setAmiSelectionne] = useState(null);
  const [copied, setCopied]                 = useState(null); // "pseudo" | "partage" | null
  const [chargement, setChargement]         = useState(!isGuest);

  // Lien d'invitation : la personne est cherchée, la demande reste à envoyer soi-même.
  useEffect(() => {
    if (!pseudoInvite || isGuest) return;
    setPseudoInitial(pseudoInvite);
    setVue("ajouter");
    onPseudoLu();
  }, [pseudoInvite, isGuest, onPseudoLu]);

  useEffect(() => {
    if (vue === "amis") return undefined;
    const fermer = () => { setVue("amis"); setPseudoInitial(""); return true; };
    if (retourEnfantRef) retourEnfantRef.current = fermer;
    return () => {
      if (retourEnfantRef?.current === fermer) retourEnfantRef.current = null;
    };
  }, [vue, retourEnfantRef]);

  const chargerAmis = useCallback(async () => {
    if (!user || isGuest) return;
    setChargement(true);
    majAmis(user.uid).catch(e => console.error("Mise à jour des amis :", e));
    try {
      const [snap1, snap2, snap3] = await Promise.all([
        getDocsFromServer(query(collection(db, "friendRequests"),
          where("fromUid", "==", user.uid), where("status", "==", "accepted"))),
        getDocsFromServer(query(collection(db, "friendRequests"),
          where("toUid", "==", user.uid), where("status", "==", "accepted"))),
        getDocsFromServer(query(collection(db, "friendRequests"),
          where("toUid", "==", user.uid), where("status", "==", "pending"))),
      ]);

      setAmis([
        ...snap1.docs.map(d => ({ id: d.id, uid: d.data().toUid,   username: d.data().toUsername   })),
        ...snap2.docs.map(d => ({ id: d.id, uid: d.data().fromUid, username: d.data().fromUsername })),
      ]);
      setErreurAmis(false);
      setDemandesRecues(snap3.docs.map(d => ({
        id: d.id,
        uid: d.data().fromUid,
        username: d.data().fromUsername,
      })));
    } catch (e) {
      console.error("Erreur chargement amis:", e);
      setErreurAmis(true);
    }
    setChargement(false);
  }, [user, isGuest]);

  useEffect(() => { chargerAmis(); }, [chargerAmis]);

  async function accepterDemande(demande) {
    try {
      await updateDoc(doc(db, "friendRequests", demande.id), { status: "accepted" });
      await majAmis(user.uid);
      await chargerAmis();
      setErreurDemande("");
    } catch (e) {
      console.error("Demande acceptée :", e);
      setErreurDemande("Impossible d'accepter pour l'instant. Réessaie.");
    }
  }

  async function refuserDemande(demande) {
    try {
      await deleteDoc(doc(db, "friendRequests", demande.id));
      await chargerAmis();
      setErreurDemande("");
    } catch (e) {
      console.error("Demande refusée :", e);
      setErreurDemande("Impossible de refuser pour l'instant. Réessaie.");
    }
  }

  async function copierPseudo() {
    try {
      await navigator.clipboard.writeText(username);
      setCopied("pseudo");
      setTimeout(() => setCopied(null), 2500);
    } catch { setCopied("echec"); }
  }

  async function partagerPseudo() {
    try {
      const fait = await partagerLien({ titre: "Swochi", texte: `Rejoins-moi sur Swochi ! Mon pseudo : @${username}`, url: `${SITE}/ajouter/${username}` });
      if (fait !== "copie") return;
      setCopied("partage");
      setTimeout(() => setCopied(null), 2500);
    } catch { setCopied("echec"); }
  }

  if (vue === "ajouter") {
    return (
      <div style={conteneurStyle}>
        <VueAjouter
          myUid={user.uid}
          myUsername={username}
          pseudoInitial={pseudoInitial}
          onRetour={() => { setVue("amis"); setPseudoInitial(""); chargerAmis(); }}
        />
      </div>
    );
  }

  if (vue === "comparer" && amiSelectionne) {
    return (
      <div style={conteneurStyle}>
        <VueComparer
          ami={amiSelectionne}
          listesUser={listesUser}
          onRetour={() => setVue("amis")}
          retourEnfantRef={retourEnfantRef}
        />
      </div>
    );
  }

  /* ── Mode invité ── */
  if (isGuest) {
    return (
      <div style={conteneurStyle}>
        {/* Bannière info */}
        <div style={{
          background: "var(--accent-doux)", border: "1px solid rgb(var(--accent-rvb) / 0.2)",
          borderRadius: "var(--r-md)", padding: "16px 18px", marginBottom: "20px",
          display: "flex", gap: "12px", alignItems: "flex-start",
        }}>
          <span style={{ color: "var(--accent-txt)", lineHeight: 1, flexShrink: 0, marginTop: "1px" }}><IconeCadenas taille={20} /></span>
          <div>
            <p style={{ margin: "0 0 6px", fontSize: "var(--t-sm)", fontWeight: "600", color: "var(--accent-txt)" }}>
              Les amis nécessitent un compte
            </p>
            <p style={{ margin: "0 0 12px", fontSize: "var(--t-sm)", color: "var(--text-3)", lineHeight: "1.5" }}>
              Crée un compte gratuit pour ajouter des amis et comparer vos listes de films.
            </p>
            <button onClick={() => onSeConnecter(true)} style={{
              background: "var(--accent)", color: "white", border: "none",
              borderRadius: "var(--r-lg)", padding: "0 18px", minHeight: "var(--touch)",
              fontSize: "var(--t-sm)", fontWeight: "600", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "7px", 
            }}>
              Créer un compte <IconeFleche taille={15} />
            </button>
          </div>
        </div>

        {/* Aperçu désactivé */}
        <div style={{ opacity: 0.35, pointerEvents: "none", userSelect: "none" }}>
          <div style={{ background: "var(--surface)", borderRadius: "var(--r-md)", padding: "14px", marginBottom: "8px", border: "1px solid var(--border)" }}>
            <p style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text-3)", fontWeight: "700", letterSpacing: "1px", textTransform: "uppercase", marginBottom: "12px", display: "flex", alignItems: "center", gap: "7px" }}><IconeAmis taille={14} /> Mes amis</p>
            {[1,2].map(i => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: "10px", padding: "8px 0", borderBottom: i === 1 ? "1px solid var(--divider)" : "none" }}>
                <div style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--surface-3)" }} />
                <div style={{ flex: 1 }}>
                  <div style={{ width: "60%", height: 12, background: "var(--surface-3)", borderRadius: 6 }} />
                </div>
                <div style={{ width: 70, height: 28, background: "var(--surface-3)", borderRadius: 20 }} />
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={conteneurStyle}>
      {chargement ? (
        <p role="status" style={{ color: "var(--text-3)", textAlign: "center", padding: "40px" }}>Chargement…</p>
      ) : (
        <VueAmis
          amis={amis}
          erreur={erreurAmis}
          demandesRecues={demandesRecues}
          erreurDemande={erreurDemande}
          username={username}
          onComparer={ami => { setAmiSelectionne(ami); setVue("comparer"); }}
          onRetirer={async ami => { await retirerAmi(user.uid, ami.uid); await chargerAmis(); }}
          onAccepter={accepterDemande}
          onRefuser={refuserDemande}
          onAjouter={() => { setPseudoInitial(""); setVue("ajouter"); }}
          onCopier={copierPseudo}
          onPartager={partagerPseudo}
          copied={copied}
        />
      )}
    </div>
  );
}

// ─── Styles partagés ──────────────────────────────────────────────────────────

const conteneurStyle    = { width: "100%", color: "var(--text)" };
const carteStyle        = { background: "var(--surface)", borderRadius: "var(--r-md)", padding: "12px 14px", display: "flex", alignItems: "center", gap: "12px", border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)", overflow: "hidden" };
/* Un élément flex refuse par défaut de se réduire sous la largeur de son
   contenu : sans minWidth, un pseudo long chassait le bouton hors de l'écran
   au lieu de se tronquer. */
const pseudoStyle       = { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: "var(--t-md)", fontWeight: "500" };
const titreSectionStyle = { margin: "0 0 10px", fontSize: "var(--t-xs)", fontWeight: "700", color: "var(--text-3)", letterSpacing: "1.2px", textTransform: "uppercase", display: "flex", alignItems: "center", gap: "7px" };
/* Icône et texte sur la même ligne optique : un SVG est une boîte, pas un
   glyphe, il ne s'aligne pas seul sur la ligne de base. */
const ligneIcone        = { margin: 0, display: "flex", alignItems: "center", gap: "6px" };
const btnVertStyle      = { background: "var(--green)", color: "white", border: "none", borderRadius: "var(--r-lg)", padding: "0 14px", minHeight: "var(--touch)", fontSize: "var(--t-sm)", fontWeight: "700", cursor: "pointer", flexShrink: 0 };
const btnGrisStyle      = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "7px", background: "transparent", color: "var(--text-3)", border: "1px solid var(--border-2)", borderRadius: "var(--r-lg)", padding: "0 12px", minWidth: "var(--touch)", minHeight: "var(--touch)", fontSize: "var(--t-sm)", cursor: "pointer", flexShrink: 0 };
const btnRetourStyle    = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "7px", background: "transparent", border: "none", color: "var(--text-3)", fontSize: "var(--t-sm)", cursor: "pointer", padding: "0 4px", minHeight: "var(--touch)" };

export default Match;
