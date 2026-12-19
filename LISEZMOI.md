# Livre d'or, variante MariaDB

L'application d'essai de mapatacode : un livre d'or (Node 22, sans framework) sur MariaDB 11.8.
Le guide complet, avec chaque cas d'essai, est dans le `LISEZMOI.md` du dossier parent
(`mapatacode-demo`).

## Sur mapatacode

- mapatacode reconnaît la base par le service `db` de `docker-compose.yml` (MariaDB 11.8) ;
  choisir « provision » : il la crée et pose `DATABASE_URL`.
- Variables à renseigner dans l'onglet Variables : `APP_NAME`, `APP_ACCENT`, `APP_SECRET`
  (facultatives). `DEMO_TOOLS=1` ouvre les outils d'essai, `FAIL_ON_START=1` fait échouer le démarrage.
- L'application écoute sur `PORT` et répond sur `/`, même sans base.

## En local

```powershell
docker compose up -d
npm install
copy .env.example .env
npm run dev          # http://localhost:8080
docker compose down
```
