import { cleMedia, typeDe } from "./filtres";
import MesDonnees from "./MesDonnees";
import Aide from "./Aide";
import EtatSynchro from "./EtatSynchro";
import Reglages from "./Reglages";

/* ── Portrait de goûts ────────────────────────────
   Tout se calcule sur les listes déjà en mémoire :
   aucun appel réseau. On lit les titres retenus, pas
   les titres écartés : c'est le goût, pas le rejet.
──────────────────────────────────────────────────── */
function portrait(films, genres) {
  if (!films.length) return null;

  const parGenre = new Map();
  for (const f of films)
    for (const id of f.genre_ids || [])
      parGenre.set(id, (parGenre.get(id) || 0) + 1);

  const nomDe = id => genres.find(g => g.id === id)?.name;
  const tops = [...parGenre.entries()]
    .map(([id, n]) => ({ nom: nomDe(id), n }))
    .filter(g => g.nom)
    .sort((a, b) => b.n - a.n)
    .slice(0, 5);

  const parDecennie = new Map();
  for (const f of films) {
    const a = f.release_date ? Number(f.release_date.slice(0, 4)) : null;
    if (!a) continue;
    const d = Math.floor(a / 10) * 10;
    parDecennie.set(d, (parDecennie.get(d) || 0) + 1);
  }
  const decennie = [...parDecennie.entries()].sort((a, b) => b[1] - a[1])[0];

  const notes = films.map(f => f.vote_average).filter(n => n > 0);
  const moyenne = notes.length ? notes.reduce((a, b) => a + b, 0) / notes.length : null;

  return { tops, decennie, moyenne, total: films.length };
}

function Profil({ username, user, listes: listesBrut, genres = [], isGuest, onSeConnecter, onSeDeconnecter, onImporter, enAttente = 0, onRenvoyer }) {
  const listes = {
    aVoir:        listesBrut?.aVoir || [],
    enCours:      listesBrut?.enCours || [],
    pasInteresse: listesBrut?.pasInteresse || [],
    dejavu:       listesBrut?.dejavu || [],
  };
  const tousLesTitres = [...listes.aVoir, ...listes.enCours, ...listes.pasInteresse, ...listes.dejavu];
  const totalSwipes   = tousLesTitres.length;
  const nbSeries      = tousLesTitres.filter(f => typeDe(f) === "tv").length;
  const nbFilms       = totalSwipes - nbSeries;
  const initiale      = username ? username[0].toUpperCase() : "?";

  /* ── Mode invité ── */
  if (isGuest) {
    return (
      <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "16px" }}>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "14px", padding: "28px 0 12px" }}>
          <div style={{
            width: "80px", height: "80px", borderRadius: "50%",
            background: "linear-gradient(135deg, var(--surface-3), var(--surface-2))",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "var(--t-2xl)", border: "2px dashed var(--border-2)",
          }}>👤</div>
          <div style={{ textAlign: "center" }}>
            <p style={{ margin: "0 0 5px", fontSize: "var(--t-lg)", fontWeight: "700", color: "var(--text)" }}>Mode invité</p>
            <p style={{ margin: 0, color: "var(--text-3)", fontSize: "var(--t-sm)" }}>Tes listes restent sur cet appareil</p>
          </div>
        </div>

        <StatsCard label="Mes stats" totalSwipes={totalSwipes} nbFilms={nbFilms} nbSeries={nbSeries} listes={listes} />

        <div style={{
          background: "var(--accent-doux)", border: "1px solid rgb(var(--accent-rvb) / 0.2)",
          borderRadius: "var(--r-lg)", padding: "24px 20px", textAlign: "center",
          display: "flex", flexDirection: "column", gap: "12px",
        }}>
          <p style={{ margin: 0, fontSize: "var(--t-md)", fontWeight: "700", color: "var(--text)" }}>Garde tes listes partout</p>
          <p style={{ margin: 0, fontSize: "var(--t-sm)", color: "var(--text-3)", lineHeight: "1.6" }}>
            Crée un compte gratuit pour ne plus jamais perdre ta liste et comparer avec tes amis.
          </p>
          <button onClick={() => onSeConnecter(true)} style={{
            background: "var(--accent)", color: "white", border: "none",
            borderRadius: "var(--r-pill)", padding: "13px 28px",
            fontSize: "var(--t-md)", fontWeight: "700", cursor: "pointer",
            boxShadow: "0 4px 16px rgb(var(--accent-rvb) / 0.35)",
          }}>Créer un compte →</button>
        </div>

        <Reglages />
        <Aide />
        <MesDonnees user={null} username={null} listes={listes} onImporter={onImporter} />
      </div>
    );
  }

  const filmsAimes = [
    ...listes.aVoir,
    ...listes.enCours,
    ...listes.dejavu.filter(f => f.avis === "adore" || f.avis === "aime"),
  ];
  const coupsDeCoeur = [...listes.dejavu, ...listes.enCours]
    .filter(f => f.avis === "adore")
    .reverse();

  return (
    <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: "16px" }}>

      {/* Avatar + nom */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "14px", padding: "28px 0 12px" }}>
        <div style={{
          width: "80px", height: "80px", borderRadius: "50%",
          background: "linear-gradient(135deg, var(--accent), var(--accent-txt))",
          display: "flex", alignItems: "center", justifyContent: "center",
          fontSize: "var(--t-2xl)", fontWeight: "700", color: "white",
          boxShadow: "0 6px 20px rgb(var(--accent-rvb) / 0.35)",
        }}>{initiale}</div>
        <div style={{ textAlign: "center" }}>
          <p style={{ margin: "0 0 5px", fontSize: "var(--t-xl)", fontWeight: "700", color: "var(--text)" }}>@{username}</p>
          <p style={{ margin: 0, color: "var(--text-3)", fontSize: "var(--t-sm)" }}>{user?.email}</p>
          <EtatSynchro enAttente={enAttente} onRenvoyer={onRenvoyer} />
        </div>
      </div>

      {/* Stats */}
      <StatsCard label="Mes stats" totalSwipes={totalSwipes} nbFilms={nbFilms} nbSeries={nbSeries} listes={listes} />

      {/* Coups de cœur (titres notés ❤️) */}
      {coupsDeCoeur.length > 0 && (
        <div style={{
          background: "var(--surface)", borderRadius: "var(--r-lg)", padding: "20px",
          border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)",
        }}>
          <p style={{ margin: "0 0 14px", color: "var(--text-3)", fontSize: "var(--t-xs)", fontWeight: "700", letterSpacing: "1.2px", textTransform: "uppercase" }}>
            ❤️ Coups de cœur ({coupsDeCoeur.length})
          </p>
          <div style={{ display: "flex", gap: "10px", overflowX: "auto", paddingBottom: "4px" }} className="rangee-defilante">
            {coupsDeCoeur.slice(0, 10).map(f => (
              <div key={cleMedia(f)} style={{ width: "74px", flexShrink: 0 }}>
                {f.poster_path ? (
                  <img
                    src={`https://image.tmdb.org/t/p/w185${f.poster_path}`}
                    alt=""
                    loading="lazy"
                    style={{ width: "74px", height: "111px", objectFit: "cover", borderRadius: "var(--r-xs)", display: "block", boxShadow: "var(--shadow-sm)" }}
                  />
                ) : (
                  <div style={{ width: "74px", height: "111px", borderRadius: "var(--r-xs)", background: "var(--surface-3)", display: "flex", alignItems: "center", justifyContent: "center" }}>
                    {typeDe(f) === "tv" ? "📺" : "🎬"}
                  </div>
                )}
                <p style={{ margin: "5px 0 0", fontSize: "var(--t-2xs)", color: "var(--text-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {f.title}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Portrait de goûts */}
      <PortraitCard portrait={portrait(filmsAimes, genres)} />

      <Reglages onSeDeconnecter={onSeDeconnecter} />
      <Aide />
      <MesDonnees user={user} username={username} listes={listes} onImporter={onImporter} />

    </div>
  );
}

function StatsCard({ label, totalSwipes, nbFilms, nbSeries, listes }) {
  return (
    <div style={{
      background: "var(--surface)", borderRadius: "var(--r-lg)", padding: "22px 20px",
      border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)",
    }}>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "8px", marginBottom: "18px", flexWrap: "wrap" }}>
        <p style={{ margin: 0, color: "var(--text-3)", fontSize: "var(--t-xs)", fontWeight: "700", letterSpacing: "1.2px", textTransform: "uppercase" }}>
          {label} · {totalSwipes} titre{totalSwipes > 1 ? "s" : ""}
        </p>
        {nbSeries > 0 && (
          <p style={{ margin: 0, color: "var(--text-3)", fontSize: "var(--t-xs)" }}>
            {nbFilms} film{nbFilms > 1 ? "s" : ""} · {nbSeries} série{nbSeries > 1 ? "s" : ""}
          </p>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", textAlign: "center", gap: "8px" }}>
        <StatItem valeur={listes.aVoir.length}        label="À voir"   couleur="var(--green-txt)" />
        <StatItem valeur={listes.enCours.length}      label="En cours" couleur="var(--amber-txt)" />
        <StatItem valeur={listes.dejavu.length}       label="Déjà vu"  couleur="var(--blue-txt)" />
        <StatItem valeur={listes.pasInteresse.length} label="Ignorés"  couleur="var(--red-txt)" />
      </div>
    </div>
  );
}

function PortraitCard({ portrait: p }) {
  if (!p) return null;
  const max = p.tops[0]?.n || 1;
  return (
    <div style={{
      background: "var(--surface)", borderRadius: "var(--r-lg)", padding: "22px 20px",
      border: "1px solid var(--border)", boxShadow: "var(--shadow-sm)",
    }}>
      <p style={{ margin: "0 0 4px", color: "var(--text-3)", fontSize: "var(--t-xs)", fontWeight: "700", letterSpacing: "1.2px", textTransform: "uppercase" }}>
        Mes goûts
      </p>
      <p style={{ margin: "0 0 18px", color: "var(--text-3)", fontSize: "var(--t-xs)" }}>
        D'après les {p.total} titre{p.total > 1 ? "s" : ""} retenus ou aimés
      </p>

      {/* Genres : la barre porte la proportion, le nombre reste lisible seul */}
      <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" }}>
        {p.tops.map(g => (
          <div key={g.nom} style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ flex: "0 0 92px", fontSize: "var(--t-sm)", color: "var(--text-2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.nom}</span>
            <span style={{ flex: 1, height: "8px", borderRadius: "var(--r-pill)", background: "var(--surface-3)", overflow: "hidden" }}>
              <span style={{ display: "block", height: "100%", width: `${Math.round((g.n / max) * 100)}%`, background: "var(--accent)", borderRadius: "var(--r-pill)" }} />
            </span>
            <span style={{ flex: "0 0 28px", textAlign: "right", fontSize: "var(--t-xs)", color: "var(--text-3)", fontVariantNumeric: "tabular-nums" }}>{g.n}</span>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: "10px" }}>
        {p.decennie && (
          <Fait valeur={`${p.decennie[0]}s`} label="Décennie de prédilection" />
        )}
        {p.moyenne && (
          <Fait valeur={`★ ${p.moyenne.toFixed(1)}`} label="Note moyenne de tes choix" />
        )}
      </div>
    </div>
  );
}

function Fait({ valeur, label }) {
  return (
    <div style={{
      flex: 1, minWidth: 0, background: "var(--surface-2)", borderRadius: "var(--r-md)",
      padding: "12px 14px", border: "1px solid var(--border)",
    }}>
      <p style={{ margin: "0 0 2px", fontSize: "var(--t-lg)", fontWeight: "700", color: "var(--text)" }}>{valeur}</p>
      <p style={{ margin: 0, fontSize: "var(--t-2xs)", color: "var(--text-3)", lineHeight: 1.35 }}>{label}</p>
    </div>
  );
}

function StatItem({ valeur, label, couleur = "var(--text)" }) {
  return (
    <div>
      <p style={{ margin: "0 0 4px", fontSize: "var(--t-xl)", fontWeight: "700", color: couleur }}>{valeur}</p>
      <p style={{ margin: 0, fontSize: "var(--t-xs)", color: "var(--text-3)" }}>{label}</p>
    </div>
  );
}

export default Profil;
