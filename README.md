# SmartCart

E-commerce app: React client (built from the Figma design), Express API, MySQL in Docker, Firebase Auth.

| Folder | What | Docs |
| --- | --- | --- |
| `client/` | React app, mobile and desktop layouts from Figma | [client/README.md](client/README.md) |
| `server/` | Express API, Knex migrations, stock reservation, Docker MySQL | [server/README.md](server/README.md) |
| `docs/` | API reference and database schema | [API.md](docs/API.md), [SCHEMA.md](docs/SCHEMA.md) |

## Run it locally

Needs Node.js 22.22.2+ and Docker Desktop.

**1. Database and API** (terminal 1)

```bash
cd server
cp .env.example .env        # Windows: copy .env.example .env ; then set DB_PASSWORD and DB_ROOT_PASSWORD
docker compose up -d        # MySQL 8.4; wait for "healthy" in: docker compose ps
npm install
npm run db:migrate
npm run db:seed
npm run dev                 # http://localhost:4000
```

**2. Client** (terminal 2)

```bash
cd client
cp .env.example .env.local  # Firebase web config, or the Auth emulator (see client/README.md)
npm install
npm run dev                 # open http://localhost:5173
```

Just want to see the screens? `cd client && npm install && npm run dev:mock` needs no server or database.

### Docker notes

- Port 3306 taken (XAMPP or another MySQL): set `DB_PORT=3307` in `server/.env`, then `docker compose up -d`.
- Changed the passwords after the first start: `docker compose down -v` then `docker compose up -d` (deletes the container's data).
- Stop MySQL: `docker compose stop`. Data is kept.

## Get the latest code

```bash
git checkout schema-outline
git pull origin schema-outline
```

Then run `npm install` in `server/` and `client/`, and `npm run db:migrate` in `server/`.
