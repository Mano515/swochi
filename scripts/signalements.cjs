/* Affiche les problèmes signalés depuis l'appli, du plus récent au plus ancien.
   node scripts/signalements.cjs   (clé de service dans scripts/serviceAccount.json) */
const admin = require("firebase-admin");
admin.initializeApp({ credential: admin.credential.cert(require("./serviceAccount.json")) });
admin.firestore().collection("signalements").orderBy("le", "desc").limit(50).get().then(s => {
  if (s.empty) console.log("Aucun signalement.");
  s.forEach(d => {
    const x = d.data();
    console.log(`\n${x.le?.toDate().toLocaleString("fr-FR")}  ${x.version}\n${x.message}\n${x.appareil}${x.erreurs ? `\n${x.erreurs}` : ""}`);
  });
  process.exit();
}).catch(e => { console.error(e.message); process.exit(1); });
