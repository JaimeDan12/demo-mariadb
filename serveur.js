"use strict";

/**
 * Livre d'or : la petite application d'essai de mapatacode.
 *
 * Un serveur web sans framework (le module `http` de Node) et une base de données. Il sert à
 * éprouver chaque geste de mapatacode : archive ou dépôt, base créée par la plateforme, variables
 * d'environnement, construction, journaux, redémarrage, retour arrière. Et, le jour du webinaire,
 * à laisser un message en direct.
 *
 * Ce fichier est le même dans les quatre variantes (demo-postgres, demo-mariadb, demo-mongo,
 * demo-sans-base) : seul `base.js` change. Sans base, `base.variable` vaut null.
 *
 * Variables lues (jamais affichées, seulement dites « posée », « absente » ou, pour la couleur, « invalide ») :
 *   DATABASE_URL ou MONGODB_URI   l'adresse de la base, donnée par mapatacode quand il la crée
 *   APP_NAME                      le titre de la page
 *   APP_ACCENT                    la couleur des boutons, en hexadécimal (#0085C9)
 *   APP_SECRET                    ouvre la remise à zéro du livre (DELETE /api/messages)
 *   DEMO_TOOLS=1                  ouvre les outils d'essai : erreur, arrêt, charge
 *   FAIL_ON_START=1               arrête l'application au démarrage : un déploiement en échec
 */

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");
const base = require("./base");
const { pageAccueil } = require("./page");
const { version } = require("./package.json");

// mapatacode donne le port dans PORT (8080) et vérifie que l'application répond sur « / ».
const PORT = Number(process.env.PORT) || 8080;
const DEMARRE_LE = new Date();
const NOM_MAX = 40;
const MESSAGE_MAX = 280;
const CORPS_MAX = 4096;
const MESSAGES_AFFICHES = 50;
const MESSAGES_MAX = 1000;
const ENVOIS_PAR_MINUTE = 5;
const DELAI_BASE_MS = 2000;

if (process.env.FAIL_ON_START === "1") {
  console.error("FAIL_ON_START=1 : arrêt volontaire au démarrage, pour essayer un déploiement en échec.");
  process.exit(1);
}

const construction = lireConstruction();
const outilsOuverts = process.env.DEMO_TOOLS === "1";
const envoisParAdresse = new Map();
let requetes = 0;
let basePrete = false;
let etatBase = { ok: false, version: null, erreur: "connexion en cours" };

// ─── Réglages ────────────────────────────────────────────────────────────────

function reglages() {
  return {
    nom: (process.env.APP_NAME || "Livre d'or").trim().slice(0, 60) || "Livre d'or",
    accent: couleur(process.env.APP_ACCENT),
  };
}

/** Une couleur hexadécimale, avec ou sans « # ». Validée : elle va dans le CSS. */
const COULEUR = /^#?[0-9a-fA-F]{6}$/;

/** La couleur des boutons ; le bleu Mapata quand APP_ACCENT est absente ou invalide. */
function couleur(valeur) {
  const brute = (valeur || "").trim();
  return COULEUR.test(brute) ? `#${brute.replace("#", "")}` : "#0085C9";
}

/** Le nom des variables et leur état, jamais leur valeur. */
function variables() {
  const noms = [base.variable, "APP_NAME", "APP_ACCENT", "APP_SECRET", "DEMO_TOOLS"].filter(Boolean);
  return noms.map((nom) => ({ nom, etat: etatVariable(nom) }));
}

/** « posée » ou « absente » ; une couleur refusée le dit, sinon rien ne la distingue du bleu par défaut. */
function etatVariable(nom) {
  const valeur = process.env[nom];
  if (!valeur) return "absente";
  if (nom === "APP_ACCENT" && !COULEUR.test(valeur.trim())) return "invalide (bleu par défaut)";
  return "posée";
}

/** Ce qu'a écrit `npm run build` (scripts/construire.js) ; `null` si l'application n'a pas été construite. */
function lireConstruction() {
  try {
    return JSON.parse(fs.readFileSync(path.join(__dirname, "build-info.json"), "utf8"));
  } catch {
    return null;
  }
}

// ─── Base de données ─────────────────────────────────────────────────────────

const attendre = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function avecDelai(promesse, ms) {
  let minuterie;
  const delai = new Promise((_, rejeter) => {
    minuterie = setTimeout(() => rejeter(new Error(`pas de réponse en ${ms / 1000} s`)), ms);
  });
  return Promise.race([promesse, delai]).finally(() => clearTimeout(minuterie));
}

/** Un message d'erreur sans adresse de connexion : les pilotes ne mettent jamais le mot de passe dans leur message. */
const texteErreur = (erreur) => (erreur && erreur.message ? erreur.message : String(erreur)).split("\n")[0].slice(0, 200);

/**
 * Prépare la base (table ou collection), en réessayant toutes les 5 s : une base créée par mapatacode
 * peut démarrer après l'application. L'application répond pendant ce temps, et le dit.
 */
async function preparerBase() {
  if (!base.variable) {
    basePrete = true;
    etatBase = { ok: true, version: null, erreur: null };
    console.log("Sans base : les messages vivent en mémoire et se perdent à chaque redémarrage.");
    return;
  }
  if (!base.configuree()) {
    etatBase = { ok: false, version: null, erreur: `${base.variable} absente` };
    console.error(`${base.variable} absente : l'application tourne sans base. Choisissez « provision » pour la base, ou renseignez ${base.variable}.`);
    return;
  }
  for (let essai = 1; ; essai += 1) {
    try {
      await avecDelai(base.preparer(), 10000);
      basePrete = true;
      etatBase = { ok: true, version: await base.version(), erreur: null };
      console.log(`Base ${base.moteur} prête (${etatBase.version}).`);
      return;
    } catch (erreur) {
      etatBase = { ok: false, version: null, erreur: texteErreur(erreur) };
      console.error(`Base ${base.moteur} injoignable (essai ${essai}) : ${texteErreur(erreur)}. Nouvel essai dans 5 s.`);
      await attendre(5000);
    }
  }
}

/** L'état de la base à l'instant, pour la page et /sante. */
async function verifierBase() {
  if (!basePrete) return etatBase;
  try {
    await avecDelai(base.ping(), DELAI_BASE_MS);
    etatBase = { ...etatBase, ok: true, erreur: null };
  } catch (erreur) {
    etatBase = { ...etatBase, ok: false, erreur: texteErreur(erreur) };
    console.error(`Base ${base.moteur} : ${etatBase.erreur}`);
  }
  return etatBase;
}

// ─── Requêtes ────────────────────────────────────────────────────────────────

function envoyerJson(res, statut, corps, entetes = {}) {
  res.writeHead(statut, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...entetes });
  res.end(JSON.stringify(corps));
}

function envoyerHtml(res, statut, html) {
  res.writeHead(statut, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
  res.end(html);
}

function rediriger(res, adresse) {
  res.writeHead(303, { Location: adresse });
  res.end();
}

/** Le corps d'une requête, 4 Ko au plus. Au-delà, le reste est lu sans être gardé, le temps de répondre 413. */
function lireCorps(req) {
  return new Promise((resolve, rejeter) => {
    let taille = 0;
    let tropGros = false;
    const morceaux = [];
    req.on("data", (morceau) => {
      if (tropGros) return;
      taille += morceau.length;
      if (taille > CORPS_MAX) {
        tropGros = true;
        morceaux.length = 0;
        rejeter(Object.assign(new Error("Corps trop volumineux."), { statut: 413 }));
        return;
      }
      morceaux.push(morceau);
    });
    req.on("end", () => resolve(Buffer.concat(morceaux).toString("utf8")));
    req.on("error", rejeter);
  });
}

/** L'adresse du visiteur : derrière le proxy de mapatacode, la première de X-Forwarded-For. */
function adresseVisiteur(req) {
  const transmise = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
  return transmise || req.socket.remoteAddress || "inconnue";
}

/** 5 messages par minute et par adresse : le livre reste lisible pendant un webinaire. */
function tropRapide(adresse) {
  const maintenant = Date.now();
  const recents = (envoisParAdresse.get(adresse) || []).filter((moment) => maintenant - moment < 60000);
  if (recents.length >= ENVOIS_PAR_MINUTE) return true;
  recents.push(maintenant);
  envoisParAdresse.set(adresse, recents);
  return false;
}

/** Valide et enregistre un message ; rend le code de l'avis à montrer. */
async function signer(req, champs) {
  const nom = String(champs.nom || "").trim().slice(0, NOM_MAX) || "Anonyme";
  const message = String(champs.message || "").trim();
  if (!message) return "vide";
  if (message.length > MESSAGE_MAX) return "long";
  if (!etatBase.ok) return "base";
  if (tropRapide(adresseVisiteur(req))) return "vite";
  if ((await base.compter()) >= MESSAGES_MAX) return "plein";
  await base.ajouter({ nom, message });
  console.log(`Nouveau message de « ${nom} » (${message.length} caractères).`);
  return "signe";
}

const STATUT_AVIS = { signe: 201, vide: 400, long: 400, base: 503, vite: 429, plein: 409 };

async function accueil(res, url) {
  const etat = await verifierBase();
  const [messages, total] = etat.ok ? await Promise.all([base.lister(MESSAGES_AFFICHES), base.compter()]) : [[], 0];
  envoyerHtml(res, 200, pageAccueil({
    reglages: reglages(),
    version,
    moteur: base.moteur,
    etatBase: etat,
    messages,
    total,
    construction,
    variables: variables(),
    instance: os.hostname(),
    demarreLe: DEMARRE_LE,
    outils: outilsOuverts,
    avis: url.searchParams.get("avis"),
    sansBase: !base.variable,
  }));
}

async function signerFormulaire(req, res) {
  const champs = Object.fromEntries(new URLSearchParams(await lireCorps(req)));
  const avis = await signer(req, champs);
  rediriger(res, `/?avis=${avis}#${avis === "signe" ? "messages" : "signer"}`);
}

async function signerJson(req, res) {
  const corps = await lireCorps(req);
  let champs;
  try {
    champs = JSON.parse(corps);
  } catch {
    return envoyerJson(res, 400, { erreur: "JSON attendu : {\"nom\": \"…\", \"message\": \"…\"}." });
  }
  const avis = await signer(req, champs || {});
  envoyerJson(res, STATUT_AVIS[avis], { resultat: avis });
}

/** Vider le livre : `Authorization: Bearer <APP_SECRET>`. Sans APP_SECRET posée, la route reste fermée. */
async function vider(req, res) {
  const secret = process.env.APP_SECRET;
  if (!secret) return envoyerJson(res, 403, { erreur: "APP_SECRET absente : la remise à zéro est fermée." });
  const recu = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  const empreinte = (texte) => crypto.createHash("sha256").update(texte).digest();
  if (!crypto.timingSafeEqual(empreinte(recu), empreinte(secret))) return envoyerJson(res, 401, { erreur: "Secret refusé." });
  const supprimes = await base.vider();
  console.log(`Livre vidé : ${supprimes} message(s) supprimé(s).`);
  envoyerJson(res, 200, { supprimes });
}

async function sante(res) {
  const etat = await verifierBase();
  envoyerJson(res, etat.ok ? 200 : 503, { statut: etat.ok ? "ok" : "degrade", base: etat.ok ? "ok" : etat.erreur, version });
}

async function infos(res) {
  const etat = await verifierBase();
  envoyerJson(res, 200, {
    application: reglages().nom,
    version,
    base: { moteur: base.moteur, ok: etat.ok, version: etat.version, erreur: etat.erreur },
    variables: Object.fromEntries(variables().map(({ nom, etat }) => [nom, etat])),
    construction,
    instance: os.hostname(),
    node: process.version,
    demarreLe: DEMARRE_LE.toISOString(),
    requetes,
    outils: outilsOuverts,
  });
}

// Les outils d'essai, fermés par défaut : une adresse publique pendant un webinaire ne doit pas pouvoir
// arrêter l'application. DEMO_TOOLS=1 les ouvre.

/** Occupe le processeur par tranches de 50 ms (le serveur continue de répondre) et garde de la mémoire. */
function charger(secondes, megaoctets) {
  const fin = Date.now() + secondes * 1000;
  const memoire = Buffer.alloc(megaoctets * 1024 * 1024, 1);
  console.log(`Charge d'essai : ${secondes} s, ${megaoctets} Mo.`);
  (function tranche() {
    const finTranche = Date.now() + 50;
    while (Date.now() < finTranche) Math.sqrt(Math.random());
    if (Date.now() < fin) setImmediate(tranche);
    else console.log(`Charge d'essai terminée (${memoire.length / 1024 / 1024} Mo rendus).`);
  })();
}

async function outils(req, res, url) {
  if (!outilsOuverts) return envoyerJson(res, 404, { erreur: "Introuvable." });
  const route = `${req.method} ${url.pathname}`;
  if (route === "GET /outils/erreur") {
    console.error("Erreur volontaire (outil d'essai) : ceci doit apparaître dans le journal, flux stderr.");
    return envoyerJson(res, 500, { erreur: "Erreur volontaire : voyez le journal." });
  }
  if (route === "POST /outils/arret") {
    console.error("Arrêt volontaire (outil d'essai) : le processus se termine avec le code 1, la plateforme doit le relancer.");
    envoyerHtml(res, 202, "<p>Arrêt dans un instant. Rechargez la page dans quelques secondes : l'application doit revenir.</p>");
    setTimeout(() => process.exit(1), 300);
    return undefined;
  }
  if (route === "POST /outils/charge") {
    const secondes = Math.min(Math.max(Number(url.searchParams.get("secondes")) || 30, 1), 120);
    const megaoctets = Math.min(Math.max(Number(url.searchParams.get("memoire")) || 100, 0), 200);
    charger(secondes, megaoctets);
    return envoyerHtml(res, 202, `<p>Charge lancée : ${secondes} s, ${megaoctets} Mo. Regardez la consommation de l'hôte.</p><p><a href="/">Retour</a></p>`);
  }
  return envoyerJson(res, 404, { erreur: "Introuvable." });
}

async function router(req, res) {
  const url = new URL(req.url, "http://localhost");
  // HEAD se traite comme GET : Node n'envoie pas le corps.
  const methode = req.method === "HEAD" ? "GET" : req.method;
  switch (`${methode} ${url.pathname}`) {
    case "GET /":
      return accueil(res, url);
    case "POST /messages":
      return signerFormulaire(req, res);
    case "GET /api/messages":
      return envoyerJson(res, 200, { messages: etatBase.ok ? await base.lister(MESSAGES_AFFICHES) : [] });
    case "POST /api/messages":
      return signerJson(req, res);
    case "DELETE /api/messages":
      return vider(req, res);
    case "GET /sante":
      return sante(res);
    case "GET /api/infos":
      return infos(res);
    default:
      if (url.pathname.startsWith("/outils/")) return outils(req, res, url);
      return envoyerJson(res, 404, { erreur: "Introuvable." });
  }
}

const serveur = http.createServer(async (req, res) => {
  const debut = Date.now();
  requetes += 1;
  // Une ligne par requête sur stdout : le journal de l'application dans mapatacode.
  res.on("finish", () => console.log(`${req.method} ${req.url} ${res.statusCode} ${Date.now() - debut} ms`));
  try {
    await router(req, res);
  } catch (erreur) {
    const statut = erreur.statut || 500;
    if (statut === 500) console.error(`Erreur sur ${req.method} ${req.url} : ${erreur.stack || erreur}`);
    if (res.headersSent) res.end();
    // Après un corps trop gros, la connexion se ferme : son reste n'a pas à être lu.
    else if (statut === 413) envoyerJson(res, 413, { erreur: "Corps trop volumineux (4 Ko au plus)." }, { Connection: "close" });
    else envoyerJson(res, statut, { erreur: "Erreur interne." });
  }
});

serveur.listen(PORT, "0.0.0.0", () => {
  const construit = construction ? `construit le ${construction.construitLe} (mode ${construction.mode})` : "non construit (lancé sans npm run build)";
  console.log(`${reglages().nom} ${version} : ${base.moteur}, écoute sur 0.0.0.0:${PORT}, ${construit}.`);
  void preparerBase();
});

/** Un arrêt demandé (redéploiement, redémarrage) : finir les requêtes en cours, fermer la base. */
function arreter(signal) {
  console.log(`Arrêt demandé (${signal}).`);
  serveur.close(async () => {
    await base.fermer().catch(() => {});
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGTERM", () => arreter("SIGTERM"));
process.on("SIGINT", () => arreter("SIGINT"));
