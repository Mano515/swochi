/* Relance d'un envoi raté : au retour du réseau, au retour de l'app au premier
   plan, et sinon après des délais croissants. */

const DELAIS_MS = [5000, 15000, 60000, 300000];

export function creerReprise(relancer) {
  let minuteur = null, echecs = 0, actif = false;

  const maintenant = () => {
    if (actif && document.visibilityState !== "hidden" && navigator.onLine !== false) relancer();
  };
  const ecouter = oui => {
    if (oui === actif) return;
    actif = oui;
    const faire = oui ? "addEventListener" : "removeEventListener";
    window[faire]("online", maintenant);
    document[faire]("visibilitychange", maintenant);
  };

  return {
    echec() {
      ecouter(true);
      clearTimeout(minuteur);
      minuteur = setTimeout(relancer, DELAIS_MS[Math.min(echecs, DELAIS_MS.length - 1)]);
      echecs += 1;
    },
    fini() {
      ecouter(false);
      clearTimeout(minuteur);
      echecs = 0;
    },
  };
}
