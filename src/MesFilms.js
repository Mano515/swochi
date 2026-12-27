import { useState } from "react";
import { IconeRecherche, IconeInfo, IconeCoeur, IconeOeil, IconeCroix, IconeCorbeille, IconeDe } from "./Icones";
import FicheFilm from "./FicheFilm";
import { vibrer } from "./native";

const ONGLETS = [
  { key: "aVoir",        label: "À voir",  Icone: IconeCoeur, couleur: "var(--green-txt)" },
  { key: "dejavu",       label: "Déjà vu", Icone: IconeOeil,  couleur: "var(--blue-txt)"  },
  { key: "pasInteresse", label: "Ignorés", Icone: IconeCroix, couleur: "var(--red-txt)"   },
];

const TRIS_LISTE = [
  { key: "recents", label: "Récents"     },
  { key: "note",    label: "Mieux notés" },
  { key: "annee",   label: "Année"       },
];

export const AVIS_OPTIONS = [
  { key: "deteste", emoji: "👎", label: "Pas aimé"     },
  { key: "bof",     emoji: "😐", label: "Bof"          },
  { key: "aime",    emoji: "👍", label: "Aimé"         },
  { key: "adore",   emoji: "❤️", label: "Coup de cœur" },
];

const EMOJI_AVIS = Object.fromEntries(AVIS_OPTIONS.map(a => [a.key, a.emoji]));

function ActionsFilm({ film, ongletActif, onDeplacer, onSupprimer, onNoter, onFermer }) {
  return (
    <div style={{
      background: "var(--surface-2)",
      border: "1px solid var(--border)",
      borderRadius: "var(--r-md)",
      padding: "14px",
      display: "flex",
      flexDirection: "column",
      gap: "12px",
    }}>
      {/* Avis rapide sur un film déjà vu */}
      {ongletActif === "dejavu" && onNoter && (
        <div>
          <p style={{ margin: "0 0 8px", fontSize: "var(--t-xs)", fontWeight: "700", color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
            Ton avis
          </p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: "6px" }}>
            {AVIS_OPTIONS.map(a => {
              const actif = film.avis === a.key;
              return (
                <button
                  key={a.key}
                  type="button"
                  aria-pressed={actif}
                  onClick={() => {
                    vibrer("leger");
                    onNoter(film.id, actif ? null : a.key);
                  }}
                  style={{
                    background: actif ? "var(--accent-doux)" : "var(--surface)",
                    border: `1.5px solid ${actif ? "var(--accent)" : "var(--border)"}`,
                    borderRadius: "var(--r-sm)",
                    padding: "8px 4px",
                    minHeight: "var(--touch)",
                    cursor: "pointer",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "3px",
                    color: actif ? "var(--accent-txt)" : "var(--text-2)",
                  }}
                >
                  <span style={{ fontSize: "18px", lineHeight: 1 }}>{a.emoji}</span>
                  <span style={{ fontSize: "11px", fontWeight: actif ? "700" : "500", lineHeight: 1.1 }}>{a.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Déplacer vers */}
      <div>
        <p style={{ margin: "0 0 8px", fontSize: "var(--t-xs)", fontWeight: "700", color: "var(--text-3)", textTransform: "uppercase", letterSpacing: "0.08em" }}>
          Déplacer vers
        </p>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
          {ONGLETS.filter(o => o.key !== ongletActif).map(o => (
            <button
              key={o.key}
              type="button"
              onClick={() => { onDeplacer(film, ongletActif, o.key); onFermer(); }}
              style={{
                background: "var(--surface)",
                border: "1px solid var(--border)",
                color: "var(--text)", borderRadius: "var(--r-sm)",
                padding: "10px 12px", minHeight: "var(--touch)", fontSize: "var(--t-sm)", fontWeight: "600",
                cursor: "pointer",
                display: "flex", alignItems: "center", justifyContent: "center", gap: "8px",
              }}
            >
              <span style={{ color: o.couleur, display: "inline-flex" }}><o.Icone taille={17} /></span>
              <span>{o.label}</span>
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => { onSupprimer(film, ongletActif); onFermer(); }}
        style={{
          background: "transparent",
          border: "1px solid var(--border-2)",
          color: "var(--text-3)", borderRadius: "var(--r-sm)",
          padding: "10px 14px", minHeight: "var(--touch)", fontSize: "var(--t-sm)",
          cursor: "pointer", width: "100%",
          display: "inline-flex", alignItems: "center", justifyContent: "center", gap: "8px",
        }}
      >
        <IconeCorbeille taille={16} /> Retirer de la liste
      </button>
    </div>
  );
}

function MesFilms({ listes, onDeplacer, onSupprimer, onNoter, isGuest, retourEnfantRef }) {
  const [ongletActif, setOngletActif] = useState("aVoir");
  const [recherche, setRecherche]     = useState("");
  const [tri, setTri]                 = useState("recents");
  const [filmDetailId, setFilmDetailId] = useState(null);
  const [filmTire, setFilmTire]       = useState(null);

  // Plus récents en premier par défaut (les derniers swipes sont ajoutés en fin de tableau).
  const filmsFiltres = [...(listes[ongletActif] || [])]
    .reverse()
    .filter(f => f.title.toLowerCase().includes(recherche.toLowerCase()));

  const films = tri === "note"
    ? [...filmsFiltres].sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0))
    : tri === "annee"
      ? [...filmsFiltres].sort((a, b) => Number((b.release_date || "0").slice(0, 4)) - Number((a.release_date || "0").slice(0, 4)))
      : filmsFiltres;

  // On retrouve l'objet à jour dans la liste (pour que le clic sur un avis reflète l'état immédiatement).
  const filmDetail = filmDetailId
    ? (listes[ongletActif] || []).find(f => f.id === filmDetailId) || null
    : null;

  function tirerAuSort() {
    if (films.length === 0) return;
    vibrer("leger");
    const pool = filmTire ? films.filter(f => f.id !== filmTire.id) : films;
    const source = pool.length > 0 ? pool : films;
    setFilmTire(source[Math.floor(Math.random() * source.length)]);
  }

  return (
    <div style={{ width: "100%" }}>

      <FicheFilm
        film={filmDetail}
        onClose={() => setFilmDetailId(null)}
        retourEnfantRef={retourEnfantRef}
        pied={filmDetail && (
          <ActionsFilm
            film={filmDetail}
            ongletActif={ongletActif}
            onDeplacer={(f, de, vers) => {
              if (filmTire?.id === f.id) setFilmTire(null);
              onDeplacer(f, de, vers);
            }}
            onSupprimer={(f, de) => {
              if (filmTire?.id === f.id) setFilmTire(null);
              onSupprimer(f, de);
            }}
            onNoter={onNoter}
            onFermer={() => setFilmDetailId(null)}
          />
        )}
      />

      {/* Bandeau invité */}
      {isGuest && (
        <div style={{
          background: "var(--surface-2)", border: "1px solid var(--border)",
          borderRadius: "var(--r-sm)", padding: "11px 14px",
          display: "flex", alignItems: "center", gap: "10px",
          marginBottom: "16px", fontSize: "var(--t-sm)", color: "var(--text-3)",
        }}>
          <IconeInfo taille={17} />
          <span>Tes films ne sont sauvegardés que pour cette session.</span>
        </div>
      )}

      {/* Segment control */}
      <div
        role="tablist"
        aria-label="Mes listes de films"
        style={{
          display: "flex",
          background: "var(--surface-2)",
          borderRadius: "var(--r-md)",
          padding: "4px",
          marginBottom: "16px",
          gap: "2px",
        }}
      >
        {ONGLETS.map(o => {
          const actif = ongletActif === o.key;
          return (
            <button
              key={o.key}
              role="tab"
              aria-selected={actif}
              onClick={() => { setOngletActif(o.key); setRecherche(""); setFilmTire(null); }}
              style={{
                flex: 1,
                background: actif ? "var(--surface)" : "transparent",
                color: actif ? "var(--text)" : "var(--text-2)",
                border: "none",
                borderRadius: "var(--r-sm)",
                padding: "9px 4px",
                fontSize: "var(--t-xs)",
                fontWeight: actif ? "700" : "500",
                cursor: "pointer",
                transition: "all 0.18s ease",
                boxShadow: actif ? "var(--shadow-sm)" : "none",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "2px",
                lineHeight: 1.2,
              }}
            >
              <span style={{ color: actif ? o.couleur : "var(--text-3)", display: "inline-flex" }}>
                <o.Icone taille={17} />
              </span>
              <span>{o.label}</span>
              <span style={{ fontSize: "var(--t-xs)", opacity: 0.9, fontWeight: "400" }}>
                {listes[o.key].length}
              </span>
            </button>
          );
        })}
      </div>

      {/* Tirage au sort solo sur « À voir » */}
      {ongletActif === "aVoir" && films.length >= 2 && (
        <div style={{ marginBottom: "14px", display: "flex", flexDirection: "column", gap: "10px" }}>
          <button
            type="button"
            onClick={tirerAuSort}
            style={{
              background: "linear-gradient(145deg, #fbbf24, #d97706)",
              color: "#1a1200",
              border: "none",
              borderRadius: "var(--r-md)",
              padding: "12px 16px",
              minHeight: "var(--touch)",
              fontSize: "var(--t-sm)",
              fontWeight: "800",
              cursor: "pointer",
              width: "100%",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              boxShadow: "0 4px 16px rgba(245,158,11,0.3)",
            }}
          >
            <IconeDe taille={18} />
            {filmTire ? "Tirer un autre film au sort" : "Ce soir je regarde quoi ?"}
          </button>

          {filmTire && (
            <div style={{
              display: "flex", gap: "12px", alignItems: "center",
              background: "rgba(245,158,11,0.10)",
              border: "1px solid rgba(245,158,11,0.30)",
              borderRadius: "var(--r-md)",
              padding: "12px",
              animation: "slideUp 0.22s ease-out",
            }}>
              <button
                type="button"
                onClick={() => setFilmDetailId(filmTire.id)}
                style={{
                  flex: 1, minWidth: 0, display: "flex", gap: "12px", alignItems: "center",
                  background: "none", border: "none", padding: 0, cursor: "pointer", textAlign: "left",
                }}
              >
                {filmTire.poster_path ? (
                  <img
                    src={`https://image.tmdb.org/t/p/w92${filmTire.poster_path}`}
                    alt={`Affiche de ${filmTire.title}`}
                    style={{ width: "48px", height: "72px", objectFit: "cover", borderRadius: "var(--r-xs)", flexShrink: 0 }}
                  />
                ) : (
                  <div style={{ width: "48px", height: "72px", borderRadius: "var(--r-xs)", background: "var(--surface-3)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>🎬</div>
                )}
                <div style={{ minWidth: 0 }}>
                  <p style={{ margin: "0 0 2px", fontSize: "11px", fontWeight: "800", color: "var(--amber-txt)", letterSpacing: "0.06em", textTransform: "uppercase" }}>
                    Tirage du soir
                  </p>
                  <p style={{ margin: "0 0 3px", fontSize: "var(--t-md)", fontWeight: "700", color: "var(--text)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {filmTire.title}
                  </p>
                  <p style={{ margin: 0, fontSize: "var(--t-xs)", color: "var(--text-3)" }}>
                    {[filmTire.release_date?.slice(0, 4), filmTire.vote_average > 0 && `★ ${filmTire.vote_average.toFixed(1)}`, "Où regarder ›"].filter(Boolean).join(" · ")}
                  </p>
                </div>
              </button>
              <button
                type="button"
                aria-label="Fermer le tirage"
                onClick={() => setFilmTire(null)}
                style={{
                  background: "var(--surface)", border: "1px solid var(--border)", color: "var(--text-3)",
                  borderRadius: "50%", width: "36px", height: "36px", flexShrink: 0,
                  display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
                }}
              >
                <IconeCroix taille={14} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Barre de recherche */}
      <div style={{ position: "relative", display: "flex", alignItems: "center", marginBottom: "10px" }}>
        <span style={{
          position: "absolute", left: "13px", display: "flex",
          color: "var(--text-3)", pointerEvents: "none",
        }}>
          <IconeRecherche taille={16} />
        </span>
        <input
          type="text"
          placeholder="Rechercher…"
          value={recherche}
          onChange={e => setRecherche(e.target.value)}
          style={{
            background: "var(--input-bg)", border: "1px solid var(--input-border)",
            borderRadius: "var(--r-sm)", padding: "11px 14px 11px 38px",
            color: "var(--text)", fontSize: "var(--t-md)", outline: "none",
            width: "100%", boxSizing: "border-box",
          }}
        />
      </div>

      {/* Tri rapide */}
      {listes[ongletActif].length > 1 && (
        <div role="group" aria-label="Trier la liste" style={{ display: "flex", gap: "6px", marginBottom: "16px", flexWrap: "wrap" }}>
          {TRIS_LISTE.map(t => {
            const actif = tri === t.key;
            return (
              <button
                key={t.key}
                type="button"
                aria-pressed={actif}
                onClick={() => setTri(t.key)}
                style={{
                  background: actif ? "var(--accent-doux)" : "transparent",
                  color: actif ? "var(--accent-txt)" : "var(--text-3)",
                  border: `1px solid ${actif ? "rgb(var(--accent-rvb) / 0.35)" : "var(--border)"}`,
                  borderRadius: "var(--r-pill)",
                  padding: "6px 13px",
                  fontSize: "var(--t-xs)",
                  fontWeight: actif ? "700" : "500",
                  cursor: "pointer",
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Grille d'affiches */}
      {films.length === 0 ? (
        <p style={{ color: "var(--text-3)", textAlign: "center", fontSize: "var(--t-sm)", paddingTop: "24px" }}>
          {recherche ? "Aucun résultat" : "Aucun film dans cette liste"}
        </p>
      ) : (
        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(100px, 1fr))",
          gap: "12px",
        }}>
          {films.map(film => (
            <button
              key={film.id}
              onClick={() => setFilmDetailId(film.id)}
              aria-label={`Voir les détails de ${film.title}`}
              style={{
                background: "none", border: "none", padding: 0,
                cursor: "pointer", textAlign: "left",
                display: "flex", flexDirection: "column", gap: "6px",
              }}
            >
              <div style={{ position: "relative", width: "100%" }}>
                {film.poster_path ? (
                  <img
                    src={`https://image.tmdb.org/t/p/w185${film.poster_path}`}
                    alt={`Affiche de ${film.title}`}
                    style={{
                      width: "100%", aspectRatio: "2/3", objectFit: "cover",
                      borderRadius: "var(--r-sm)", display: "block",
                      boxShadow: "var(--shadow-md)",
                      transition: "transform 0.15s ease, box-shadow 0.15s ease",
                    }}
                    onMouseEnter={e => { e.currentTarget.style.transform = "scale(1.03)"; e.currentTarget.style.boxShadow = "var(--shadow-lg)"; }}
                    onMouseLeave={e => { e.currentTarget.style.transform = "scale(1)"; e.currentTarget.style.boxShadow = "var(--shadow-md)"; }}
                  />
                ) : (
                  <div style={{
                    width: "100%", aspectRatio: "2/3", borderRadius: "var(--r-sm)",
                    background: "var(--surface-3)", display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: "var(--t-2xl)", boxShadow: "var(--shadow-md)",
                  }}>🎬</div>
                )}
                {ongletActif === "dejavu" && film.avis && EMOJI_AVIS[film.avis] && (
                  <span aria-hidden="true" style={{
                    position: "absolute", top: "6px", right: "6px",
                    background: "rgba(15,23,42,0.78)",
                    backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
                    borderRadius: "50%", width: "26px", height: "26px",
                    display: "flex", alignItems: "center", justifyContent: "center",
                    fontSize: "14px", boxShadow: "0 2px 6px rgba(0,0,0,0.4)",
                  }}>
                    {EMOJI_AVIS[film.avis]}
                  </span>
                )}
              </div>
              <span style={{
                fontSize: "var(--t-xs)", fontWeight: "500", color: "var(--text-2)",
                lineHeight: 1.3, display: "-webkit-box",
                WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden",
              }}>
                {film.title}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default MesFilms;
