/* Les quatre avis, communs aux films, aux séries, aux saisons et aux épisodes. */

import { vibrer } from "./native";

export const AVIS_OPTIONS = [
  { key: "deteste", emoji: "👎", label: "Pas aimé"     },
  { key: "bof",     emoji: "😐", label: "Bof"          },
  { key: "aime",    emoji: "👍", label: "Aimé"         },
  { key: "adore",   emoji: "❤️", label: "Coup de cœur" },
];

export const EMOJI_AVIS = Object.fromEntries(AVIS_OPTIONS.map(a => [a.key, a.emoji]));

export function ChoixAvis({ valeur, onChange, etiquette }) {
  return (
    <div role="group" aria-label={etiquette} className="choix-avis">
      {AVIS_OPTIONS.map(a => (
        <button key={a.key} type="button" aria-pressed={valeur === a.key}
          onClick={() => { vibrer("leger"); onChange(valeur === a.key ? null : a.key); }}>
          <span aria-hidden="true">{a.emoji}</span>{a.label}
        </button>
      ))}
    </div>
  );
}
