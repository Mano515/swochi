import { useRef, useState, useEffect, useCallback } from "react";
import { IconeCroix } from "./Icones";
import {
  ANNEE_MIN, ANNEE_MAX, DUREE_MAX, FILTRES_DEFAUT,
  PAYS, PLATEFORMES, PRIX, STATUTS_TV, trisPour,
} from "./filtres";
import { vibrer } from "./native";

/* Construit les pastilles visibles des filtres non-genres actifs (plateformes,
   récompenses, statut, note, années, durée, pays, tri) pour les retirer en 1 tap. */
function pastillesFiltresActifs(f, mediaType = "movie") {
  if (!f) return [];
  const items = [];
  const estSerie = mediaType === "tv";

  for (const id of f.plateformes || []) {
    const pf = PLATEFORMES.find(p => String(p.id) === String(id));
    if (pf) items.push({ key: `pf-${id}`, label: pf.nom, retirer: prev => ({ ...prev, plateformes: prev.plateformes.filter(x => x !== id) }) });
  }
  if (!estSerie) {
    for (const code of f.prix || []) {
      const pr = PRIX.find(p => p.valeur === code);
      if (pr) items.push({ key: `prix-${code}`, label: pr.court, retirer: prev => ({ ...prev, prix: prev.prix.filter(x => x !== code) }) });
    }
  }
  if (estSerie && f.statutTv) {
    const st = STATUTS_TV.find(s => s.valeur === f.statutTv);
    if (st) items.push({ key: "statutTv", label: st.label, retirer: prev => ({ ...prev, statutTv: "" }) });
  }
  if (f.noteMin > 0) {
    items.push({ key: "note", label: `★ ${f.noteMin.toFixed(1)}+`, retirer: prev => ({ ...prev, noteMin: 0 }) });
  }
  if (f.annees && (f.annees[0] > ANNEE_MIN || f.annees[1] < ANNEE_MAX)) {
    items.push({ key: "annees", label: `${f.annees[0]}-${f.annees[1]}`, retirer: prev => ({ ...prev, annees: FILTRES_DEFAUT.annees }) });
  }
  if (!estSerie && f.duree && (f.duree[0] > 0 || f.duree[1] < DUREE_MAX)) {
    const fmt = m => (m >= DUREE_MAX ? "3h+" : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? String(m % 60).padStart(2, "0") : ""}`);
    items.push({ key: "duree", label: `${fmt(f.duree[0])}-${fmt(f.duree[1])}`, retirer: prev => ({ ...prev, duree: FILTRES_DEFAUT.duree }) });
  }
  for (const code of f.pays || []) {
    const py = PAYS.find(p => p.code === code);
    if (py) items.push({ key: `pays-${code}`, label: `${py.drapeau} ${py.nom}`, retirer: prev => ({ ...prev, pays: prev.pays.filter(x => x !== code) }) });
  }
  if (f.tri && f.tri !== FILTRES_DEFAUT.tri) {
    const tr = trisPour(mediaType).find(t => t.valeur === f.tri);
    if (tr) items.push({ key: "tri", label: tr.label, retirer: prev => ({ ...prev, tri: FILTRES_DEFAUT.tri }) });
  }
  return items;
}

/* Bandeau de genres + pastilles retirables des filtres actifs. */
function GenreScroll({ genres, genresChoisis, filtres, mediaType = "movie", onBasculer, onRetirerFiltre }) {
  const scrollRef = useRef(null);
  const [fadeLeft, setFadeLeft]   = useState(false);
  const [fadeRight, setFadeRight] = useState(true);

  const drag = useRef({ actif: false, startX: 0, scrollLeft: 0 });
  const actifs = pastillesFiltresActifs(filtres, mediaType);

  const mettreAJourFade = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    setFadeLeft(el.scrollLeft > 4);
    setFadeRight(el.scrollLeft < el.scrollWidth - el.clientWidth - 4);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    mettreAJourFade();
    el.addEventListener("scroll", mettreAJourFade, { passive: true });
    return () => el.removeEventListener("scroll", mettreAJourFade);
  }, [mettreAJourFade, genres, actifs.length]);

  function onMouseDown(e) {
    drag.current = { actif: true, startX: e.pageX - scrollRef.current.offsetLeft, scrollLeft: scrollRef.current.scrollLeft };
    scrollRef.current.style.cursor = "grabbing";
  }
  function onMouseMove(e) {
    if (!drag.current.actif) return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    scrollRef.current.scrollLeft = drag.current.scrollLeft - (x - drag.current.startX);
  }
  function onMouseUp() {
    drag.current.actif = false;
    if (scrollRef.current) scrollRef.current.style.cursor = "grab";
  }

  const fadeStyle = (side) => ({
    position: "absolute", top: 0, bottom: 0,
    [side]: 0,
    width: "48px",
    pointerEvents: "none",
    zIndex: 2,
    background: `linear-gradient(to ${side === "left" ? "right" : "left"}, var(--bg) 0%, transparent 100%)`,
    opacity: side === "left" ? (fadeLeft ? 1 : 0) : (fadeRight ? 1 : 0),
    transition: "opacity 0.2s ease",
  });

  return (
    <div style={{ position: "relative", width: "100%" }}>
      <div style={fadeStyle("left")} aria-hidden="true" />
      <div style={fadeStyle("right")} aria-hidden="true" />

      <div
        ref={scrollRef}
        role="group"
        aria-label="Filtrer par genre"
        className="genres-scroll"
        onMouseDown={onMouseDown}
        onMouseMove={onMouseMove}
        onMouseUp={onMouseUp}
        onMouseLeave={onMouseUp}
        style={{
          display: "flex", gap: "6px",
          cursor: "grab",
          padding: "12px var(--gutter) 14px",
          margin: "-8px 0 -10px",
        }}
      >
        {/* Pastilles retirables des filtres actifs (plateformes, note, années...) */}
        {onRetirerFiltre && actifs.map(item => (
          <button
            key={item.key}
            type="button"
            aria-label={`Retirer le filtre ${item.label}`}
            onClick={() => { vibrer("leger"); onRetirerFiltre(item.retirer); }}
            style={{
              display: "inline-flex", alignItems: "center", gap: "6px",
              flexShrink: 0,
              background: "var(--accent-doux)",
              color: "var(--accent-txt)",
              border: "1.5px solid rgb(var(--accent-rvb) / 0.38)",
              borderRadius: "var(--r-pill)",
              padding: "10px 12px 10px 15px",
              fontSize: "var(--t-sm)",
              fontWeight: "700",
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            <span>{item.label}</span>
            <IconeCroix taille={13} />
          </button>
        ))}

        <button
          onClick={() => onBasculer("")}
          aria-pressed={genresChoisis.length === 0}
          style={{ ...genreStyle(genresChoisis.length === 0), flexShrink: 0 }}
        >Tous</button>
        {genres.map(g => {
          const actif = genresChoisis.includes(String(g.id));
          return (
            <button
              key={g.id}
              onClick={() => onBasculer(String(g.id))}
              aria-pressed={actif}
              style={{ ...genreStyle(actif), flexShrink: 0 }}
            >
              {g.name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function genreStyle(actif) {
  return {
    background: actif ? "var(--accent)" : "var(--surface-2)",
    color: actif ? "#fff" : "var(--text-2)",
    border: actif ? "1.5px solid var(--accent)" : "1.5px solid transparent",
    borderRadius: "var(--r-pill)",
    padding: "11px 18px",
    fontSize: "var(--t-sm)",
    cursor: "pointer",
    fontWeight: actif ? "700" : "500",
    whiteSpace: "nowrap",
    letterSpacing: actif ? "0.01em" : "0",
    boxShadow: actif ? "0 2px 10px rgb(var(--accent-rvb) / 0.35)" : "none",
    transition: "all 0.18s cubic-bezier(0.4,0,0.2,1)",
  };
}

export default GenreScroll;
