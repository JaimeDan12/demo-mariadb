"use strict";

/**
 * La page du livre d'or, rendue par le serveur : aucun script dans le navigateur, un formulaire qui
 * renvoie vers la page. Même fichier dans les trois variantes.
 */

const AVIS = {
  signe: { ton: "ok", texte: "Merci, votre message est dans le livre." },
  vide: { ton: "erreur", texte: "Écrivez un message avant de signer." },
  long: { ton: "erreur", texte: "Un message tient en 280 caractères." },
  vite: { ton: "erreur", texte: "Doucement : 5 messages par minute au plus. Réessayez dans un instant." },
  plein: { ton: "erreur", texte: "Le livre est plein (1 000 messages). Il faut le vider pour signer à nouveau." },
  base: { ton: "erreur", texte: "La base ne répond pas : votre message n'a pas été enregistré. Réessayez dans un instant." },
};

const echapper = (texte) =>
  String(texte).replace(/[&<>"']/g, (car) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[car]);

// L'heure de Brazzaville et de Kinshasa (UTC+1), celle du public du webinaire.
const DATE = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Brazzaville" });
const date = (valeur) => DATE.format(new Date(valeur));

function ligneMessage(message) {
  return `<li>
        <p class="texte">${echapper(message.message)}</p>
        <p class="signature">${echapper(message.nom)} · <time datetime="${echapper(message.creeLe)}">${date(message.creeLe)}</time></p>
      </li>`;
}

function coulisses({ moteur, etatBase, construction, variables, instance, demarreLe, version, sansBase }) {
  const base = sansBase
    ? "aucune : les messages vivent en mémoire, perdus au redémarrage"
    : etatBase.ok ? `${moteur} ${etatBase.version || ""}, connectée` : `${moteur} : ${etatBase.erreur}`;
  const lignes = [
    ["Base", base],
    ["Construction", construction ? `${date(construction.construitLe)}, mode ${construction.mode}, Node ${construction.node}` : "aucune (lancée sans npm run build)"],
    ["Variables", variables.map(({ nom, etat }) => `${nom} ${etat}`).join(" · ")],
    ["Instance", `${instance}, démarrée le ${date(demarreLe)}`],
    ["Version", version],
  ];
  return lignes.map(([cle, valeur]) => `<dt>${cle}</dt><dd>${echapper(valeur)}</dd>`).join("\n        ");
}

const OUTILS = `
    <section class="outils" aria-labelledby="titre-outils">
      <h2 id="titre-outils">Outils d'essai</h2>
      <p>Ouverts par DEMO_TOOLS=1. À fermer avant de donner l'adresse au public.</p>
      <div class="boutons">
        <a class="bouton secondaire" href="/outils/erreur">Écrire une erreur dans le journal</a>
        <form method="post" action="/outils/charge?secondes=30&amp;memoire=100"><button class="secondaire">Charger 30 s (100 Mo)</button></form>
        <form method="post" action="/outils/arret"><button class="danger">Arrêter le processus</button></form>
      </div>
    </section>`;

function pageAccueil(donnees) {
  const { reglages, version, moteur, etatBase, messages, total, outils, avis, sansBase } = donnees;
  const avisConnu = AVIS[avis];
  const titreMessages = total === 0 ? "Aucun message pour l'instant" : total === 1 ? "1 message" : `${total} messages`;

  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${echapper(reglages.nom)}</title>
  <style>
    :root { --accent: ${reglages.accent}; --texte: #0A1628; --gris: #5B6472; --ligne: #E3E8EF; --fond: #F7F9FC; }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--fond); color: var(--texte); font: 16px/1.55 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
    main { max-width: 680px; margin: 0 auto; padding: 40px 20px 64px; }
    h1 { margin: 0 0 28px; font-size: 28px; line-height: 1.2; }
    h2 { margin: 0 0 12px; font-size: 17px; }
    .sans-base { margin: -16px 0 28px; color: var(--gris); font-size: 14px; }
    .avis { margin: 0 0 20px; padding: 10px 14px; border-radius: 8px; font-size: 15px; }
    .avis.ok { background: #E7F6EC; color: #14532D; }
    .avis.erreur { background: #FDECEC; color: #7F1D1D; }
    form.signer { display: grid; gap: 12px; margin-bottom: 36px; }
    label { display: grid; gap: 4px; font-size: 14px; font-weight: 600; }
    input, textarea { width: 100%; padding: 9px 11px; border: 1px solid var(--ligne); border-radius: 8px; font: inherit; background: #fff; color: inherit; }
    input:focus, textarea:focus { outline: 2px solid var(--accent); outline-offset: 1px; }
    button, .bouton { justify-self: start; padding: 9px 16px; border: 0; border-radius: 8px; background: var(--accent); color: #fff; font: inherit; font-weight: 600; cursor: pointer; text-decoration: none; }
    .secondaire { background: #fff; color: var(--texte); border: 1px solid var(--ligne); }
    .danger { background: #B42318; }
    ol { list-style: none; margin: 0; padding: 0; }
    li { padding: 14px 0; border-top: 1px solid var(--ligne); }
    .texte { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
    .signature { margin: 4px 0 0; color: var(--gris); font-size: 13px; }
    .coulisses { margin-top: 48px; font-size: 13px; color: var(--gris); }
    .coulisses dl { display: grid; grid-template-columns: max-content 1fr; gap: 4px 16px; margin: 0; }
    .coulisses dt { font-weight: 600; color: var(--texte); }
    .coulisses dd { margin: 0; overflow-wrap: anywhere; }
    .outils { margin-top: 32px; padding-top: 20px; border-top: 1px dashed var(--ligne); font-size: 14px; }
    .boutons { display: flex; flex-wrap: wrap; gap: 8px; }
    .boutons form { margin: 0; }
  </style>
</head>
<body>
  <main>
    <h1>${echapper(reglages.nom)}</h1>
    ${sansBase ? `<p class="sans-base">Sans base de données : les messages vivent en mémoire et disparaissent à chaque redéploiement.</p>` : ""}

    ${avisConnu ? `<p class="avis ${avisConnu.ton}" role="status">${avisConnu.texte}</p>` : ""}
    ${etatBase.ok ? "" : `<p class="avis erreur" role="status">La base ${echapper(moteur)} ne répond pas (${echapper(etatBase.erreur)}). Les messages reviendront avec elle.</p>`}

    <form class="signer" id="signer" method="post" action="/messages">
      <label>Votre nom <input name="nom" maxlength="40" placeholder="Anonyme" autocomplete="name"></label>
      <label>Votre message <textarea name="message" maxlength="280" rows="3" required></textarea></label>
      <button>Signer le livre</button>
    </form>

    <section id="messages" aria-labelledby="titre-messages">
      <h2 id="titre-messages">${titreMessages}${total > messages.length ? `, les ${messages.length} derniers` : ""}</h2>
      <ol>
      ${messages.map(ligneMessage).join("\n      ")}
      </ol>
    </section>

    <section class="coulisses" aria-labelledby="titre-coulisses">
      <h2 id="titre-coulisses">Coulisses</h2>
      <dl>
        ${coulisses({ ...donnees, version })}
      </dl>
    </section>
    ${outils ? OUTILS : ""}
  </main>
</body>
</html>`;
}

module.exports = { pageAccueil };
