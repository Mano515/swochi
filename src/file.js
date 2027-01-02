/** File d'attente : `max` tâches à la fois. Rend une fonction qui accepte une tâche. */
export function creerFile(max) {
  let actives = 0;
  const attente = [];
  const suivante = () => {
    if (actives >= max || !attente.length) return;
    actives++;
    const { tache, ok, ko } = attente.shift();
    tache().then(ok, ko).finally(() => { actives--; suivante(); });
  };
  return tache => new Promise((ok, ko) => { attente.push({ tache, ok, ko }); suivante(); });
}
