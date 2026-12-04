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
| `npm run bot:dev` | Telegram bot with long polling, restarting when files change (see below) |
| `npm run bot:start` | Telegram bot without file watching (production) |
| `docker compose down` | Stop the database (data is kept in the `temro80-pgdata` volume) |
| `docker compose down -v` | Stop it and delete all data |

### Notes

- **Seeding is idempotent.** Events are matched by slug. Running the seed again rewrites only what `events.json` defines (title, dates, order and so on, plus details such as venue or speaker when `events.json` has them). It never changes `published`, and it does not clear details that were added in the database but are empty in `events.json`.
- **Edits show within a minute.** The home page caches events for 60 seconds. After an edit in Prisma Studio, the first request after the minute triggers a refresh, and the following one shows the change.
- **No database? The page still works.** If the database is down or not seeded, the home page falls back to `reference/events.json` and logs a warning in the server console.
- **Demo date slider.** Set `NEXT_PUBLIC_DEMO_MODE=true` in `.env` to show a slider that moves "today", for reviews. Restart the server after changing it.
- **After pulling new code,** run `npm install` and `npm run db:migrate` in case the schema changed.

## Telegram bot

The bot (`bot/`) is a separate long-running Node process, not part of Next.js. It uses long polling, so it needs no public URL, and it reads and writes the same database as the web app. People press "አስታውሰኝ" on the map, the bot opens in Telegram, and they choose all programs or single ones. Sending the reminders comes in milestone 5.

### Two bots, never one token in two places

Telegram lets only **one** process poll a bot token. If a second process starts polling with the same token, Telegram cuts off the first, and the bot logs "409 Conflict" and exits. So:

- **Locally:** use your own **dev bot**. Create it with [@BotFather](https://t.me/BotFather) (`/newbot`) and put its token and username in your `.env`.
- **The real bot's token lives only on the server.** Never put it in a local `.env`, and never run `bot:dev` with it, or the server bot stops answering.

`.env` settings:

| Variable | What it is |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Token from @BotFather. The bot refuses to start without it. |
| `NEXT_PUBLIC_BOT_USERNAME` | The bot's username without `@`. The web app's reminder links open `https://t.me/<username>?start=...`. It is baked into the web app at build time, so restart `npm run dev` (or rebuild) after changing it. Until it is set, the reminder button is disabled. |
| `WEBAPP_URL` | Public **https** address of the web app. When set, the bot shows a "ካርታውን ክፈት" button and sets the chat's menu button to open the map as a Telegram Mini App. Telegram refuses plain http, so leave it empty locally (the bot logs that the Web App buttons are off) unless you run an https tunnel. |

### Running web and bot side by side

Use two Git Bash terminals in the project folder (the database must be up: `npm run db:up`):

```bash
# Terminal 1: the web app
npm run dev

# Terminal 2: the bot
npm run bot:dev
```

The bot logs `Signed in as @<your_dev_bot>` and `Polling for updates.` Stop either one with Ctrl+C.

### Trying the deep links

The web app sends people to the bot with a start payload:

| Link | What the bot does |
| --- | --- |
| `https://t.me/<bot>?start=all` | Subscribes to every program and lists the reminder dates |
| `https://t.me/<bot>?start=e_<slug>` | Subscribes to one program, e.g. `e_yaredawi-zema` |
| anything else, or an unknown slug | Friendly notice, then the normal welcome |

To test:

- **From the map:** open http://localhost:3000, press "አስታውሰኝ" (for `all`), or open a program's pin and press "ለዚህ መርሐግብር አስታውሰኝ" (for `e_<slug>`). Then press START in Telegram.
- **By hand:** paste the link into Telegram Desktop or your phone's browser. In a chat with the bot you can also type `/start all` or `/start e_arts`.
- **Check the database:** `npm run db:studio`, then look at `Subscriber` and `Subscription`.

Bot commands: `/start`, `/next` (the next program and the time left), `/my` (your reminders), `/stop` (turn reminders off; `/start` turns them back on with your earlier choices).
