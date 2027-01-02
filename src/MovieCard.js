import { useState, useRef, useEffect, forwardRef, useImperativeHandle } from "react";
import { motion, useMotionValue, useTransform, animate } from "framer-motion";
import { vibrerSucces } from "./native";
import { cleMedia, typeDe } from "./filtres";
import { chargerImagesMedia, imagesInitiales, lireImagesCache } from "./mediaImages";
import FicheFilm from "./FicheFilm";

/* ── MovieCard ──────────────────────────────────────────── */
const MovieCard = forwardRef(function MovieCard({ film, onSwipe, isTop, retourEnfantRef }, ref) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const rotate            = useTransform(x, [-220, 220], [-16, 16]);
  const opacity           = useTransform(x, [-200, -100, 0, 100, 200], [0, 1, 1, 1, 0]);
  const labelOpacityLeft  = useTransform(x, [-60, -12, 0],  [1, 0, 0]);
  const labelOpacityRight = useTransform(x, [0, 12, 60],   [0, 0, 1]);
  const labelOpacityUp    = useTransform(y, [-60, -12, 0], [1, 0, 0]);
  const labelScaleLeft    = useTransform(x, [-90, -12], [1.05, 0.8]);
  const labelScaleRight   = useTransform(x, [12, 90],   [0.8, 1.05]);
  const labelScaleUp      = useTransform(y, [-90, -12], [1.05, 0.8]);

  // Assombrit légèrement l'affiche pendant le drag pour faire ressortir le tampon.
  const voileOpacity = useTransform(
    [x, y],
    ([vx, vy]) => Math.min(Math.max(Math.abs(vx), Math.abs(vy)) / 180, 0.55)
  );

  const [showDetails, setShowDetails] = useState(false);
  const [images, setImages]           = useState(() => lireImagesCache(film) || imagesInitiales(film));
  const [photoIndex, setPhotoIndex]   = useState(0);

  // Les boutons d'action déclenchent la même animation que le geste.
  useImperativeHandle(ref, () => ({ flyOut }));

  const cardRef     = useRef(null);
  const enVolRef    = useRef(false);
  const timerRef    = useRef(null);
  const tapStartRef = useRef(null);

  // Écran quitté pendant l'envol : le vote est déjà fait, il est noté tout de suite.
  const voteRef = useRef(null);
  useEffect(() => () => {
    clearTimeout(timerRef.current);
    voteRef.current?.();
  }, []);

  // Charge les scènes TMDB de la carte du dessus pour le tap gauche/droite.
  const mediaCle = cleMedia(film);
  useEffect(() => {
    if (!isTop) return undefined;
    let annule = false;
    setPhotoIndex(0);
    const cache = lireImagesCache(film);
    if (cache) {
      setImages(cache);
      return undefined;
    }
    setImages(imagesInitiales(film));
    chargerImagesMedia(film).then(liste => {
      if (!annule && liste.length > 0) setImages(liste);
    });
    return () => { annule = true; };
  }, [mediaCle, isTop]); // eslint-disable-line react-hooks/exhaustive-deps

  function handlePointerDown(e) {
    if (showDetails || enVolRef.current) return;
    tapStartRef.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  }

  function handlePointerUp(e) {
    const debut = tapStartRef.current;
    tapStartRef.current = null;
    if (!debut || showDetails || enVolRef.current || images.length <= 1) return;
    // Le bandeau bas ouvre la fiche détaillée, pas le changement de photo.
    if (e.target?.closest?.("[data-card-footer]")) return;
    const dx = Math.abs(e.clientX - debut.x);
    const dy = Math.abs(e.clientY - debut.y);
    const dt = Date.now() - debut.t;
    if (dx > 10 || dy > 10 || dt > 350) return;

    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const ratio = (e.clientX - rect.left) / rect.width;
    if (ratio < 0.38) {
      setPhotoIndex(i => (i > 0 ? i - 1 : images.length - 1));
    } else {
      setPhotoIndex(i => (i + 1) % images.length);
    }
  }

  function handleDragEnd(_, info) {
    if (showDetails || enVolRef.current) return;
    const vx = Math.abs(info.velocity.x);
    const vy = info.velocity.y;
    if      (info.offset.x > 60  || (vx > 400 && info.offset.x > 20))  flyOut("right");
    else if (info.offset.x < -60 || (vx > 400 && info.offset.x < -20)) flyOut("left");
    else if (info.offset.y < -60 || (vy < -400 && info.offset.y < -20)) flyOut("up");
  }

  function flyOut(direction) {
    if (enVolRef.current) return;
    enVolRef.current = true;
    const targets = {
      right: { x: 600,  y: 0    },
      left:  { x: -600, y: 0    },
      up:    { x: 0,    y: -600 },
    };
    vibrerSucces();
    animate(x, targets[direction].x, { type: "spring", damping: 22, stiffness: 180 });
    animate(y, targets[direction].y, { type: "spring", damping: 22, stiffness: 180 });
    voteRef.current = () => { voteRef.current = null; onSwipe(direction); };
    timerRef.current = setTimeout(() => voteRef.current?.(), 260);
  }

  function handleKeyDown(e) {
    if (showDetails || enVolRef.current) return;
    if (e.key === "ArrowRight") { e.preventDefault(); flyOut("right"); }
    if (e.key === "ArrowLeft")  { e.preventDefault(); flyOut("left");  }
    if (e.key === "ArrowUp")    { e.preventDefault(); flyOut("up");    }
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setShowDetails(true); }
  }

  // Carte suivante : visible sous la carte du dessus pour l'effet de pile physique.
  if (!isTop) {
    return (
      <motion.div
        aria-hidden="true"
        initial={{ scale: 0.92, y: 20 }}
        animate={{ scale: 0.95, y: 15 }}
        transition={{ type: "spring", damping: 26, stiffness: 220 }}
        style={{
          position: "absolute", inset: 0,
          borderRadius: "var(--r-xl)", overflow: "hidden",
          boxShadow: "0 8px 30px rgba(0,0,0,0.45)",
          zIndex: 0,
        }}
      >
        <img
          src={`https://image.tmdb.org/t/p/w780${film.poster_path}`}
          alt=""
          style={{ width: "100%", height: "100%", display: "block", objectFit: "cover" }}
        />
        <div style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)" }} />
      </motion.div>
    );
  }

  const estSerie = typeDe(film) === "tv";
  const panneauId = `details-${typeDe(film)}-${film.id}`;
  const imageActuelle = images[photoIndex] || images[0] || {
    url: `https://image.tmdb.org/t/p/w780${film.poster_path}`,
    type: "poster",
  };

  const tampon = {
    position: "absolute",
    padding: "11px 20px",
    borderRadius: "var(--r-md)",
    border: "3px solid rgba(255,255,255,0.9)",
    color: "#fff",
    fontWeight: "900",
    fontSize: "clamp(21px, 6.4vw, 32px)",
    letterSpacing: "1.5px",
    textTransform: "uppercase",
    whiteSpace: "nowrap",
    pointerEvents: "none",
    textShadow: "0 2px 8px rgba(0,0,0,0.45)",
  };

  return (
    <motion.div
      ref={cardRef}
      role="article"
      aria-label={`${film.title}. Flèches du clavier pour swiper, Entrée pour voir les détails.`}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      style={{
        x, y, rotate, opacity,
        position: "absolute", inset: 0,
        borderRadius: "var(--r-xl)", overflow: "hidden",
        cursor: showDetails ? "default" : "grab",
        boxShadow: "0 24px 70px rgba(0,0,0,0.65), 0 2px 8px rgba(0,0,0,0.4)",
        zIndex: 1,
        outline: "none",
      }}
      initial={{ scale: 0.94 }}
      animate={{ scale: 1 }}
      transition={{ type: "spring", damping: 24, stiffness: 260 }}
      drag={!showDetails}
      dragConstraints={{ left: 0, right: 0, top: 0, bottom: 0 }}
      dragElastic={1}
      onDragEnd={handleDragEnd}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      whileTap={{ cursor: showDetails ? "default" : "grabbing" }}
    >
      <img
        src={imageActuelle.url}
        alt={estSerie ? `Affiche de la série : ${film.title}` : `Affiche du film : ${film.title}`}
        style={{ width: "100%", height: "100%", display: "block", objectFit: "cover", objectPosition: "center", pointerEvents: "none" }}
      />

      {/* Indicateur de photos façon stories/apps de rencontre en haut de la carte */}
      {images.length > 1 && (
        <div
          aria-hidden="true"
          style={{
            position: "absolute", top: 0, left: 0, right: 0, zIndex: 3,
            padding: "10px 12px 24px",
            background: "linear-gradient(rgba(0,0,0,0.42), transparent)",
            display: "flex", gap: "4px",
            pointerEvents: "none",
          }}
        >
          {images.map((im, i) => (
            <span
              key={im.path || i}
              style={{
                flex: 1,
                height: "3.5px",
                borderRadius: "99px",
                background: i === photoIndex ? "#ffffff" : "rgba(255,255,255,0.36)",
                boxShadow: i === photoIndex ? "0 1px 4px rgba(0,0,0,0.45)" : "none",
                transition: "background 0.16s ease",
              }}
            />
          ))}
        </div>
      )}

      <motion.div aria-hidden="true" style={{
        position: "absolute", inset: 0, background: "#000",
        opacity: voileOpacity, pointerEvents: "none",
      }} />

      <motion.div aria-hidden="true" style={{
        ...tampon, top: "7%", right: "6%", rotate: 14,
        opacity: labelOpacityLeft, scale: labelScaleLeft,
        background: "#ef4444",
        boxShadow: "0 8px 30px rgba(239,68,68,0.6), 0 0 0 1px rgba(0,0,0,0.15)",
      }}>Passer</motion.div>

      <motion.div aria-hidden="true" style={{
        ...tampon, top: "7%", left: "6%", rotate: -14,
        opacity: labelOpacityRight, scale: labelScaleRight,
        background: "#18b957",
        boxShadow: "0 8px 30px rgba(34,197,94,0.6), 0 0 0 1px rgba(0,0,0,0.15)",
      }}>À voir</motion.div>

      <motion.div aria-hidden="true" style={{
        ...tampon, bottom: "24%", left: "50%", x: "-50%", rotate: -4,
        opacity: labelOpacityUp, scale: labelScaleUp,
        background: "#2f7ff0",
        boxShadow: "0 8px 30px rgb(var(--accent-rvb) / 0.6), 0 0 0 1px rgba(0,0,0,0.15)",
      }}>Déjà vu</motion.div>

      {/* Bandeau bas */}
      <div
        data-card-footer="true"
        role="button"
        tabIndex={-1}
        aria-label={`Voir les détails de ${film.title}`}
        aria-expanded={showDetails}
        aria-controls={panneauId}
        onClick={() => setShowDetails(true)}
        onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setShowDetails(true); } }}
        style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "linear-gradient(transparent, rgba(0,0,0,0.55) 42%, rgba(0,0,0,0.93))",
          cursor: "pointer",
          padding: "68px 18px 18px",
          display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: "12px",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <p style={{
            margin: 0, color: "#fff",
            fontSize: "clamp(19px, 5.6vw, 26px)", fontWeight: "800",
            lineHeight: 1.15, letterSpacing: "-0.3px",
            textShadow: "0 2px 14px rgba(0,0,0,0.65)",
            display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
            overflow: "hidden",
          }}>
            {film.title}
          </p>
          {film.raison && <p className="carte-raison">{film.raison}</p>}
          <div style={{ display: "flex", alignItems: "center", gap: "10px", marginTop: "7px", flexWrap: "wrap" }}>
            {estSerie && (
              <span style={{
                background: "rgba(255,255,255,0.18)",
                border: "1px solid rgba(255,255,255,0.34)",
                backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)",
                color: "#fff", fontSize: "var(--t-2xs)", fontWeight: "800",
                letterSpacing: "0.06em", textTransform: "uppercase",
                borderRadius: "var(--r-pill)", padding: "2px 8px",
              }}>
                Série
              </span>
            )}
            {film.release_date && (
              <span style={{ color: "rgba(255,255,255,0.95)", fontSize: "var(--t-sm)", fontWeight: "600" }}>
                {film.release_date.slice(0, 4)}
              </span>
            )}
            {film.vote_average > 0 && (
              <span style={{
                display: "inline-flex", alignItems: "center", gap: "4px",
                color: "#ffc63d", fontSize: "var(--t-sm)", fontWeight: "700",
              }}>
                ★ {film.vote_average.toFixed(1)}
              </span>
            )}
          </div>
        </div>

        <span style={{
          flexShrink: 0,
          background: "rgba(255,255,255,0.16)",
          border: "1px solid rgba(255,255,255,0.3)",
          backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)",
          color: "white", borderRadius: "var(--r-lg)",
          padding: "8px 15px", fontSize: "var(--t-sm)", fontWeight: "700",
        }}>
          Infos
        </span>
      </div>

      <FicheFilm
        film={showDetails ? film : null}
        onClose={() => setShowDetails(false)}
        retourEnfantRef={retourEnfantRef}
        zIndex={900}
      />
    </motion.div>
  );
});

export default MovieCard;
