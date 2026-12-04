# Temro 80 Journey Map

A journey map for the 80th jubilee of Temro Mastemar Sunday School (ተምሮ ማስተማር ሰንበት ትምህርት ቤት), Meskaye Hizunan Medhanealem Gedam. The 14 programs, from ኅዳር to ግንቦት 2019 E.C., are stops on a stylised street map with a live "you are here" dot and a countdown to the next one.

Next.js (App Router) + TypeScript, PostgreSQL + Prisma. See `CLAUDE.md` for the full brief.

## Local setup

From a fresh clone to a running app on Windows, in **Git Bash**.

**You need:** Node.js 24 (or 20.19+ / 22.12+), npm, Git, and Docker Desktop (running).

```bash
# 1. Get the code
git clone https://github.com/yakobd/Temro_Journey.git Temro_80th_Anniversary_Map
cd Temro_80th_Anniversary_Map

# 2. Settings: copy the example env file
cp .env.example .env

# 3. Install dependencies (this also generates the Prisma client)
npm install

# 4. Start Postgres 16 in Docker (host port 5433) and wait until it is ready
npm run db:up

# 5. Create the tables
npm run db:migrate

# 6. Load the 14 programs from reference/events.json
npm run db:seed

# 7. Run the app
npm run dev
```

Open http://localhost:3000.

**If port 5433 is already in use** (for example by a local Postgres install), `db:up` fails with "port is already allocated". In `.env`, uncomment `DB_PORT=5434` and change the port in `DATABASE_URL` to `5434`, then run `npm run db:up` again.

### Everyday commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server on http://localhost:3000 |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run build` / `npm start` | Production build and server |
| `npm run db:up` | Start the Postgres container (`docker compose up -d --wait`) |
| `npm run db:migrate` | Apply migrations; after editing `prisma/schema.prisma` it also creates a new one |
| `npm run db:seed` | Upsert the programs from `reference/events.json` (safe to run again) |
| `npm run db:studio` | Prisma Studio, a browser UI to view and edit the data |
| `docker compose down` | Stop the database (data is kept in the `temro80-pgdata` volume) |
| `docker compose down -v` | Stop it and delete all data |

### Notes

- **Seeding is idempotent.** Events are matched by slug. Running the seed again rewrites only what `events.json` defines (title, dates, order and so on, plus details such as venue or speaker when `events.json` has them). It never changes `published`, and it does not clear details that were added in the database but are empty in `events.json`.
- **Edits show within a minute.** The home page caches events for 60 seconds. After an edit in Prisma Studio, the first request after the minute triggers a refresh, and the following one shows the change.
- **No database? The page still works.** If the database is down or not seeded, the home page falls back to `reference/events.json` and logs a warning in the server console.
- **Demo date slider.** Set `NEXT_PUBLIC_DEMO_MODE=true` in `.env` to show a slider that moves "today", for reviews. Restart the server after changing it.
