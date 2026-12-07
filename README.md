# Temro 80 Journey Map

A journey map for the 80th jubilee of Temro Mastemar Sunday School (ተምሮ ማስተማር ሰንበት ትምህርት ቤት), Meskaye Hizunan Medhanealem Gedam. The programs, from ኅዳር to ግንቦት 2019 E.C., are stops on a stylised street map with a live "you are here" dot and a countdown to the next one. Stop numbers and the route follow the dates of the published programs.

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

# 6. Load the programs from reference/events.json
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
| `npm run content:import` | Fill the program pages' text and month themes from `reference/event-content.json`, only where still empty (`-- --dry-run` to preview) |
| `npm run db:studio` | Prisma Studio, a browser UI to view and edit the data |
| `npm run bot:dev` | Telegram bot with long polling, restarting when files change (see below) |
| `npm run bot:start` | Telegram bot without file watching (production) |
| `npm run reminders:preview -- --at <time>` | Who would get which reminder at that moment (reads only) |
| `npm run reminders:test -- --event <slug> --offset <14\|7\|3\|1>` | Send one reminder to the admin chats only |
| `npm run qr -- <url>` | QR code for the flyer: `qr/<name>.png` (2000+ px, 300 dpi) and `.svg` (see [Share preview and QR code](#share-preview-and-qr-code)) |
| `docker compose down` | Stop the database (data is kept in the `temro80-pgdata` volume) |
| `docker compose down -v` | Stop it and delete all data |

### Notes

- **Seeding is idempotent.** Events are matched by slug. Running the seed again rewrites only what `events.json` defines (title, dates and so on, plus details such as venue or speaker when `events.json` has them). It changes `published` only for entries that state it (a cancelled program has `"published": false`), and it does not clear details that were added in the database but are empty in `events.json`. Never run it in production: see DEPLOY.md.
- **Edits show at once from the admin page, within a minute from Prisma Studio.** The home page caches events for 60 seconds. A save on `/admin` clears that cache straight away. After an edit in Prisma Studio, the first request after the minute triggers a refresh, and the following one shows the change.
- **No database? The page still works.** If the database is down or not seeded, the home page falls back to `reference/events.json` and logs a warning in the server console.
- **Demo date slider.** Set `NEXT_PUBLIC_DEMO_MODE=true` in `.env` to show a slider that moves "today", for reviews. Restart the server after changing it.
- **After pulling new code,** run `npm install` and `npm run db:migrate` in case the schema changed.

## Telegram bot

The bot (`bot/`) is a separate long-running Node process, not part of Next.js. It uses long polling, so it needs no public URL, and it reads and writes the same database as the web app. People press "አስታውሰኝ" on the map, the bot opens in Telegram, and they choose all programs or single ones. The same process sends the reminders (see [Reminders](#reminders)).

### Two bots, never one token in two places

Telegram lets only **one** process poll a bot token. If a second process starts polling with the same token, Telegram cuts off the first, and the bot logs "409 Conflict" and exits. So:

- **Locally:** use your own **dev bot**. Create it with [@BotFather](https://t.me/BotFather) (`/newbot`) and put its token and username in your `.env`.
- **The real bot's token lives only on the server.** Never put it in a local `.env`, and never run `bot:dev` with it, or the server bot stops answering.

`.env` settings:

| Variable | What it is |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | Token from @BotFather. The bot refuses to start without it. |
| `NEXT_PUBLIC_BOT_USERNAME` | The bot's username without `@`. The web app's reminder links open `https://t.me/<username>?start=...`. It is baked into the web app at build time, so restart `npm run dev` (or rebuild) after changing it. Until it is set, the reminder button is disabled. |
| `WEBAPP_URL` | Public **https** address of the web app. When set, the bot shows a "ካርታውን ክፈት" button and sets the chat's menu button to open the map as a Telegram Mini App. Telegram refuses plain http, so locally those buttons stay off (the bot logs it) unless you run an https tunnel. It is also the base of the `/admin` sign-in links, which may be http: locally set it to your dev server's address (see [Admin page](#admin-page)). |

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
| `https://t.me/<bot>?start=all` | Subscribes to every program and shows the next three reminders (`/my` lists them all) |
| `https://t.me/<bot>?start=e_<slug>` | Subscribes to one program, e.g. `e_yaredawi-zema` |
| anything else, or an unknown slug | Friendly notice, then the normal welcome |

To test:

- **From the map:** open http://localhost:3000, press "አስታውሰኝ" (for `all`), or open a program's pin and press "ለዚህ መርሐግብር አስታውሰኝ" (for `e_<slug>`). Then press START in Telegram.
- **By hand:** paste the link into Telegram Desktop or your phone's browser. In a chat with the bot you can also type `/start all` or `/start e_arts`.
- **Check the database:** `npm run db:studio`, then look at `Subscriber` and `Subscription`.

Bot commands: `/start`, `/next` (the next program and the time left), `/my` (your reminders), `/stop` (turn reminders off; `/start` turns them back on with your earlier choices), `/forget` (after a confirm button, delete the subscriber and everything about them: subscriptions, reminder log, message deliveries, «እገኛለሁ», inbox messages). The welcome says in one line what is kept (Telegram name, username, chosen programs), why, and that `/forget` deletes it. Admins also have `/admin` (see [Admin page](#admin-page)); it is not in the command menu, and for anyone else it behaves like an unknown command.

**«እገኛለሁ» (I'll come).** Only through the bot, so each person counts once (`Rsvp`, one row per subscriber and program). A toggle button ("🙋 እገኛለሁ" / "✅ እገኛለሁ") sits under reminders, program confirmations and `/my` (callback `rv:<eventId>`; pressing it relabels only that button). The program page's button opens `https://t.me/<bot>?start=rsvp_<slug>`, which records it and offers reminders too. Open until the program ends. Rules: `bot/rsvp.ts`. Try it: `/start rsvp_yaredawi-zema` in your dev bot.

**Inbox (optional, off by default).** When an owner turns on "ከተመዝጋቢዎች መልእክት ተቀበል" on `/admin/inbox`, ordinary text sent to the bot is saved (`InboxMessage`) and the sender gets "መልእክትዎ ለኮሚቴው ደርሷል፤ እናመሰግናለን።"; commands and non-text get the usual help. Replies written on the dashboard (`InboxReply`) are sent by the bot's 30-second queue loop as Telegram replies, outside the quiet hours, claimed first so each goes once (`bot/inbox-run.ts`). Messages older than 90 days are purged hourly. While it is off, the bot behaves exactly as before.

## Reminders

The bot process also sends the reminders. Nothing else needs to run.

### Rules

- **When:** 14, 7 and 3 days before each published program at **09:00 Addis time** (ከጠዋቱ 3:00), and the evening before at **18:00** (ከምሽቱ 12:00, header "ነገ ነው!"), counted in calendar days from the program's (first) date. For a Sunday program the 14- and 7-day reminders fall on Sundays, the 3-day one on a Thursday, the evening-before one on a Saturday. A program of several days gets the same four reminders, counted to its first day. Someone who subscribes two days before a program still gets the evening-before reminder. These are the same dates the bot promises when someone subscribes (both use `reminderPlan` in `src/lib/reminders.ts`).
- **Who:** active subscribers (not stopped with `/stop`) who subscribed **before** the send time, either to that program or to all programs. Someone who subscribes on Sunday at 10:00 does not get that Sunday's reminder; they get the next one.
- **Catch-up:** if the bot was down at the send time (09:00 or 18:00), it still sends that day's reminders when it comes back, but only until **21:00** the same day. After that they are skipped and logged, never sent late (no "two weeks left" message on day 12).
- **Exactly once:** before sending, the bot writes a `ReminderLog` row for (subscriber, program, offset). The unique constraint means a reminder can never be sent twice, even by two runs at once. If sending fails for a temporary reason (network, Telegram busy), the row is deleted so the next run tries again. If the user blocked the bot or deleted their account, they are set inactive and the row stays.
- **One message per send time:** when someone has several reminders due at the same send time (programs on consecutive Sundays, as in የካቲት: the 7-day reminder of one and the 14-day reminder of the next both fall on Sunday 09:00), they get **one** message listing them, soonest first, headed "የሁለት መርሐግብሮች ማሳሰቢያ". Each reminder still has its own `ReminderLog` row: all are claimed before sending, all released on a temporary failure, all kept if the user blocked us. A reminder already claimed elsewhere is left out of the message.
- **Date changes:** if a program's date changes, reminders already sent are not sent again; the remaining ones follow the new date.
- **Rate limit:** at most 25 messages per second overall and 1 per second per chat (grammY throttler), with automatic retries when Telegram asks to slow down.

### Schedule

Inside the bot process, in Addis Ababa time (node-cron): **every 30 minutes from 09:00 to 21:00** (covering the 09:00 and 18:00 send times and the catch-up window), and **once at startup**. Only one run happens at a time. Each run logs a line such as `Reminder run (cron 0,30 9-20 * * *): 12 due, 12 sent in 10 messages, 0 skipped, 0 failed, 0 newly inactive.`

### Admin summary

The owners (`ADMIN_CHAT_IDS` in `.env`, a comma-separated list of chat ids; your Telegram user id is your chat id with the bot, and each must have pressed START once) and the admins who ticked "ማጠቃለያ በቴሌግራም" on the dashboard get the summaries. After every run that sent, skipped or failed anything, each gets one line in Amharic, for example:

> 📬 ማሳሰቢያዎች (እሑድ ታኅሣሥ ፬ ከጠዋቱ 3:00)፦ 12 ተልኳል፣ 0 ጊዜው አልፎ ቀርቷል፣ 0 አልተሳካም፣ 2 ተጠቃሚዎች መልእክቶቻችንን አግደዋል።

If a run fails unexpectedly (for example the database is down), they get a ⚠️ alert with the error.

### Testing without waiting for the real dates

**Preview:** who would get what at a given moment. It reads the database and sends and writes nothing:

```bash
npm run reminders:preview -- --at "2026-12-13T09:00:00+03:00"
```

It lists the send times on that day (with "window open", "not yet" or "past the 21:00 deadline"), the reminders that would go out, and any that would be skipped. On a day with no send times it shows the next three.

**Test send:** one reminder, formatted exactly as subscribers get it, sent only to `ADMIN_CHAT_IDS`, without writing a log:

```bash
npm run reminders:test -- --event yaredawi-zema --offset 7
```

The `--` is needed in Git Bash. PowerShell drops it, so there use the short forms: `npm run reminders:preview 2026-12-13T09:00:00+03:00` and `npm run reminders:test yaredawi-zema 7`.

## Admin page

Committee members edit programs from their phones at `/admin`: names, date and time (with live Ethiopian date and clock previews), whether the time is confirmed, venue, topic, speaker and photo, sub-programs, whether a program shows on the map, and a private note. `/admin/stats` shows counts only (subscribers, subscriptions, «እገኛለሁ» and reminders per program, next send time, and 30 days of visits, Telegram vs browsers, top program pages and new subscribers per day). `/admin/subscribers` lists the subscribers, `/admin/messages` sends committee messages, `/admin/inbox` holds the optional inbox, `/admin/admins` manages admins. All admin copy is Amharic.

**Owners and admins.** Owners are the ids in `ADMIN_CHAT_IDS`: every permission, and they cannot be removed from the dashboard (so nobody can lock everyone out). Owners add admins on "አስተዳዳሪዎች" by searching the subscriber list (the person must have sent `/start`); each admin has `canEditPrograms` (default on), `canSendMessages` (default off) and `receivesSummaries` (default off) in the `AdminUser` table. The rules are one table each for pages and actions in `src/lib/admin/permissions.ts`; `requirePage()` and `adminFor()` (`src/lib/admin/auth.ts`) look the user's role up in the database **on every request**, and a test checks that every admin page, server action and the photo route calls them with its own name. Every admin may see programs, subscribers and numbers; Telegram ids and admin management are for owners only. Changes to admins and messages are audited (`AdminAudit.subject` "admins" / "messages").

**Signing in, without passwords.** An owner or admin sends `/admin` to the bot. It replies with a link to `/admin/login?token=...` that works once, within ten minutes; only a SHA-256 hash of the token is stored (`AdminLoginToken`). The token is spent when "ግባ" is pressed (a POST), not when the page opens, so link previews cannot use it up. Signing in sets a signed, httpOnly, SameSite=Lax cookie for seven days (HMAC-SHA256 with `ADMIN_SESSION_SECRET`, Node `crypto`). Every admin page, server action and admin API checks the cookie **and** that the id is still an owner or admin, with the permission that page or action needs.

**Saving.** The form is checked again on the server, with Amharic messages. It warns (without blocking) about a date that is not a Sunday, date or time changes after reminders went out, past dates and committee spellings. A save writes an `AdminAudit` row (who, when, each field's old and new value; the last ten show on the program's page) and calls `updateTag("events")`, so the map shows the change on the next request. The bot reads the database directly, so it already does. If someone else saved the program meanwhile, the save is refused instead of overwriting.

**Change notices.** After saving an upcoming program whose date, time, time confirmation, venue or published status changed, the form offers "ይህ ለውጥ ለ N ተመዝጋቢዎች ይነገር?" with a prefilled message (`src/lib/change-notice.ts`). "ቅድመ እይታና ላክ" opens the message page with it (audience in the query, text in the URL hash so a long message never hits a URL limit); it is **never** sent automatically.

**Subscribers and messages.** `/admin/subscribers`: search by name or @username, 30 a page; join date in Ethiopian, active or stopped, programs, reminders received; Telegram ids for owners only; no export. `/admin/messages/new` writes a committee message (plain text, at most 1000 characters, HTML-escaped, under the fixed bold header "📢 የተምሮ ማስተማር 80ኛ ዓመት በዓል ኮሚቴ"), to everyone active, one program's subscribers (including "all programs") or one person, with an optional button to a program page or the map, a preview drawn like Telegram, the recipient count and a confirm step; a third message to the same audience within seven days is warned about, not blocked. The web app only inserts a `Broadcast` row. The bot (`bot/broadcast-sender.ts`, `bot/broadcast-run.ts`) checks the queue every 30 seconds and at startup: starting a message (queued → sending, from then on not cancellable) creates one `BroadcastDelivery` per recipient in one transaction; each send is claimed first (exactly once per person), temporary errors release the claim, blocked users are set inactive, claims older than ten minutes are marked failed. **No sends from 21:00 to 07:00 Addis**; a message waits until 07:00. When one is done, the summary recipients get a line. Rules shared by both sides: `src/lib/broadcast.ts`.

**Galleries, links and the public count.** On a program that has started, admins upload photos (jpg, png or webp up to 10 MB each, one request each to `/api/admin/gallery`); `sharp` turns each upright, drops its metadata and writes a WebP of at most 1600 px plus a 400 px thumbnail to `UPLOAD_DIR/gallery/<slug>/` (`src/lib/admin/gallery.ts`, rules in `gallery-rules.ts`). Captions, ordering and deleting are server actions (`gallery-actions.ts`); gallery changes go in the program's audit log, merged per admin within ten minutes. The program page shows the gallery with a full-screen viewer (`src/components/Gallery.tsx`, `PhotoViewer.tsx`); past stops with photos get a camera badge and a thumbnail strip in the popup. Each program also has `liveUrl` and `recordingUrl` (https, YouTube / Facebook / t.me only: `src/lib/media-links.ts`), shown as "በቀጥታ ይከታተሉ" from an hour before the start until it ends and "ቪዲዮውን ይመልከቱ" after the start; adding a live link brings up the change-notice banner. `showRsvpCount` (off by default) shows "N ሰዎች እንደሚገኙ ገልጸዋል" on the program page (refreshed with the page cache, within about a minute of a press in Telegram).

**Visitor counts.** No cookies, no personal data. `src/components/VisitBeacon.tsx` sends one `sendBeacon` to `/api/hit` per page load of `/` or `/events/<slug>`, with whether it runs inside Telegram. The route ignores bots and link previews (user agent), prefetches and unknown pages, and adds to `DailyPageView` (views per day and page) and `DailyVisit` (views, approximate uniques, Telegram views per day). Uniques use a SHA-256 of IP + user agent + a random salt that lives only in memory and changes every Addis day; the hashes are never stored, and a restart forgets the day's set (`src/lib/visits.ts`). Admin pages have no beacon. Headless browsers are filtered as bots, so for a local check use a normal browser.

**Photos.** jpg, png or webp up to 5 MB, uploaded to `/api/admin/photo`, cropped to 480×480 WebP with `sharp`, and written to `UPLOAD_DIR/speakers/`. In development the app serves `/uploads/...` itself (`src/app/uploads/[...path]/route.ts`; `./uploads` by default, ignored by git). In production Nginx serves them from disk and the route returns 404 (DEPLOY.md).

**Trying it locally:**

1. In `.env`, set `ADMIN_SESSION_SECRET` (`openssl rand -base64 48`), your Telegram id in `ADMIN_CHAT_IDS`, and `WEBAPP_URL` to the address of your dev server, e.g. `WEBAPP_URL=http://localhost:3000`. Sign-in links may use http; the Mini App buttons stay off for http, which is fine locally (messages then go out without a button).
2. `npm run db:migrate` for the new tables (after pulling this version too: it adds «እገኛለሁ», galleries, visits and the inbox), then restart `npm run dev` and `npm run bot:dev` (both read `.env` at start). Messages are sent only while the bot runs.
3. Send `/admin` to your dev bot and open the link in the browser on the same computer.
4. To try permissions, add a second Telegram account as an admin on "አስተዳዳሪዎች" (it must have sent `/start` to the dev bot first) and sign in with it in a private window.

| Variable | What it is |
| --- | --- |
| `ADMIN_CHAT_IDS` | Telegram ids of the **owners**: every admin permission, summaries in Telegram, never removable from the dashboard. Other admins are added on the dashboard. Restart web and bot after changing it. |
| `ADMIN_SESSION_SECRET` | Signs the admin cookie; at least 32 characters. Without it the sign-in page says the admin page is not set up. Changing it signs everyone out. |
| `UPLOAD_DIR` | Folder for uploaded photos. Optional locally (`./uploads`); required in production (`/srv/temro80/uploads`). |

Adding and removing admins, subscribers, messages: [DEPLOY.md, "Admin page"](DEPLOY.md#admin-page).

## Share preview and QR code

**Share preview.** When the site link is shared in Telegram, WhatsApp or Facebook, they show `src/app/opengraph-image.tsx`: a 1200×630 PNG in maroon and gold with both logos, "የተምሮ ማስተማር ሰንበት ትምህርት ቤት / 80ኛ ዓመት በዓል" and "የጉዞ ካርታ", built once at build time with Next.js's `ImageResponse`. It draws the Amharic with static Noto Serif/Sans Ethiopic TTFs in `src/assets/fonts/` (SIL Open Font License); `ImageResponse` cannot use `next/font`'s woff2 files. Title, description and theme colour are in `src/lib/site.ts`. The preview's absolute links use `WEBAPP_URL` **at build time**, so rebuild after changing the domain. To see it locally: http://localhost:3000/opengraph-image. Telegram caches previews; after a change, send the link to [@WebpageBot](https://t.me/WebpageBot) to refresh it.

**QR code for the flyer.** `npm run qr -- https://80th.temro.org/` (PowerShell: `npm run qr https://80th.temro.org/`) writes `qr/80th.temro.org.png` (about 2000 px, 300 dpi, crisp module edges) and `.svg` for the designer: dark maroon on white, error correction Q (still reads with about a quarter of it damaged), and the standard 4-module white border. `qr/` is git-ignored. Scan the PNG with a phone before printing; on paper keep it at least 2.5 cm wide, with its white border.

**Telegram script.** `telegram-web-app.js` is loaded only when the page was opened as a Mini App: Telegram puts launch parameters (`tgWebAppData`, `tgWebAppPlatform`, ...) in the URL hash, and the page remembers that for reloads in the same tab (`src/lib/telegram-webapp.ts`). In a normal browser no Telegram script loads and nothing is logged.

## Deployment

The server setup (a shared Hostinger VPS: our two apps on Node 24 via nvm, next to other apps on the system Node 20, with the server's PM2, Nginx and Let's Encrypt for 80th.temro.org), updates, rollback, backups (database and uploaded photos), the admin page and adding admins are in [DEPLOY.md](DEPLOY.md). The files it uses are in [deploy/](deploy/). `GET /api/health` answers `{ ok, db, bot, time }`: `bot` is `"down"` when the bot's heartbeat (written every minute to `BotHeartbeat`) is older than three minutes, and the status is 503 when the database or the bot is down, so an external uptime monitor catches either. The demo date slider never appears in a production build, whatever `NEXT_PUBLIC_DEMO_MODE` says.
