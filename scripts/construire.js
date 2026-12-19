"use strict";

/**
 * La construction (`npm run build`), que mapatacode lance pendant le build. L'application n'a rien à
 * compiler : ce script écrit `build-info.json` (date, version de Node, mode), que la page affiche dans
 * « Coulisses ». On voit ainsi quelle commande a tourné. Les options servent les essais :
 *
 *   npm run build          mode « standard »
 *   npm run build:prod     mode « prod » : pour régler la commande de construction du projet
 *   npm run build:lent     attend deux minutes : de quoi cliquer « Annuler le build »
 *   npm run build:echec    échoue : un build en échec, avec son message dans le journal de build
 */

const fs = require("node:fs");
const path = require("node:path");

const options = process.argv.slice(2);
const mode = options.includes("--lent") ? "lent" : (options.find((option) => option.startsWith("--mode=")) || "--mode=standard").slice(7);

async function construire() {
  if (options.includes("--echec")) {
    console.error("Échec volontaire de la construction (npm run build:echec).");
    process.exit(1);
  }
  if (mode === "lent") {
    for (let secondes = 0; secondes < 120; secondes += 10) {
      console.log(`Construction lente : ${secondes} s sur 120.`);
      await new Promise((resolve) => setTimeout(resolve, 10000));
    }
  }
  const info = { construitLe: new Date().toISOString(), node: process.version, mode };
  fs.writeFileSync(path.join(__dirname, "..", "build-info.json"), `${JSON.stringify(info, null, 2)}\n`);
  console.log(`build-info.json écrit (mode ${mode}).`);
}

void construire();
