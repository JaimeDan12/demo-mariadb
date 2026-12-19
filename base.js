"use strict";

/**
 * MariaDB, par le pilote `mysql2`. mapatacode donne l'adresse de la base dans DATABASE_URL quand il la
 * crée (décision « provision ») ; il la reconnaît grâce au service `db` de docker-compose.yml.
 *
 * L'adresse est découpée ici plutôt que donnée telle quelle au pilote : son préfixe (`mysql://` ou
 * `mariadb://`) n'a alors pas d'importance.
 */

const mysql = require("mysql2/promise");

const VARIABLE = "DATABASE_URL";
let pool = null;

function options() {
  const adresse = new URL(process.env[VARIABLE]);
  return {
    host: adresse.hostname,
    port: Number(adresse.port) || 3306,
    user: decodeURIComponent(adresse.username),
    password: decodeURIComponent(adresse.password),
    database: decodeURIComponent(adresse.pathname.slice(1)),
    charset: "utf8mb4",
    // Les dates partent et reviennent en UTC.
    timezone: "Z",
    connectionLimit: 5,
    connectTimeout: 5000,
  };
}

function connexion() {
  if (!pool) pool = mysql.createPool(options());
  return pool;
}

const ligne = (row) => ({ id: String(row.id), nom: row.nom, message: row.message, creeLe: new Date(row.cree_le).toISOString() });

module.exports = {
  moteur: "MariaDB",
  variable: VARIABLE,
  configuree: () => Boolean(process.env[VARIABLE]),

  async preparer() {
    await connexion().query(`CREATE TABLE IF NOT EXISTS messages (
      id BIGINT AUTO_INCREMENT PRIMARY KEY,
      nom VARCHAR(40) NOT NULL,
      message VARCHAR(280) NOT NULL,
      cree_le DATETIME(3) NOT NULL
    ) DEFAULT CHARSET = utf8mb4`);
  },

  async version() {
    const [rows] = await connexion().query("SELECT VERSION() AS version");
    return rows[0].version.split("-")[0];
  },

  async ping() {
    await connexion().query("SELECT 1");
  },

  async lister(limite) {
    const [rows] = await connexion().query("SELECT id, nom, message, cree_le FROM messages ORDER BY id DESC LIMIT ?", [limite]);
    return rows.map(ligne);
  },

  async ajouter({ nom, message }) {
    const creeLe = new Date();
    const [resultat] = await connexion().query("INSERT INTO messages (nom, message, cree_le) VALUES (?, ?, ?)", [nom, message, creeLe]);
    return ligne({ id: resultat.insertId, nom, message, cree_le: creeLe });
  },

  async compter() {
    const [rows] = await connexion().query("SELECT COUNT(*) AS total FROM messages");
    return Number(rows[0].total);
  },

  async vider() {
    const [resultat] = await connexion().query("DELETE FROM messages");
    return resultat.affectedRows;
  },

  async fermer() {
    if (pool) await pool.end();
  },
};
