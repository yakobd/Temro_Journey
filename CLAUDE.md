# Temro 80 Journey Map

A "journey map" web app for the **80th jubilee of Temro Mastemar Sunday School** (ተምሮ ማስተማር ሰንበት ትምህርት ቤት) at **Meskaye Hizunan Medhanealem Gedam** (ምስካየ ኅዙናን መድኃኔዓለም ገዳም), Addis Ababa, Ethiopian Orthodox Tewahedo Church.

The jubilee runs as 14 programs from Hidar to Ginbot 2019 E.C. (Nov 2026 to June 2027); the committee can add, move or cancel programs on the admin page. The app shows the published ones as stops on a stylised street map, numbered in date order. A live "you are here" dot moves along the route by today's date, the next stop is the destination, and a countdown runs to it. A Telegram bot sends reminders before each program.

Built by Hiruy Technologies. Owner and reviewer: Jacob (GitHub `yakobd`).

## How we work

- Planning happens in Claude chat; execution happens here in Claude Code. Each prompt is one milestone.
- **Do one milestone per prompt, then stop.** End with a short summary: what changed, how to run it, anything you assumed, anything left open.
- **Never run git commit, push, or change remotes.** Jacob handles all git himself.
- Ask before adding a dependency that is not listed below.
- Stop any dev or production servers you start for testing before you finish. Never leave background processes running.
- Dev machine: Windows with Git Bash (MINGW64). Docker Desktop available.
- When stopping processes, stop only the ones you started yourself, by PID. Never kill processes by name or pattern.

## Reference material (read before building UI)

- `reference/prototype.html` is the **approved design**. Users and the committee have reviewed it. Port its look and behaviour faithfully: map drawing, pins with metadata cards, the "you are here" dot, the nav card with countdown, the bottom sheet, the event popup, and the dark theme. Do not redesign it.
- `reference/events.json` mirrors the schedule (first transcribed from `reference/flyer-program-list.jpg`, then updated with the committee's changes). It is the seed and the fallback; in production the database, edited on the admin page, is the true copy.
- `reference/event-content.json` holds the program pages' text (intro, ይዘት, ዓላማ) and the month themes. Fields starting with "_" are notes for the committee and must NEVER appear publicly (src/lib/event-content.ts drops them). `npm run content:import` loads it, filling only empty fields; after that the admin page is the true copy.
- `public/images/` holds the logos, church photo and speaker photo.

## Stack

- Next.js (App Router) + TypeScript (strict). Plain CSS Modules plus one global CSS file for design tokens. No UI kit. The prototype's CSS ports almost directly.
- Fonts: Noto Sans Ethiopic (body), Noto Serif Ethiopic (titles), via `next/font/google`.
- Map: hand-drawn SVG exactly as in the prototype. **No Google Maps, Leaflet or Mapbox.**
- Database (from milestone 3): PostgreSQL + Prisma. Local Postgres via Docker Compose.
- Telegram bot (from milestone 4): grammY. Runs as a separate long-running Node process (`bot/`), not inside Next.js.
- Scheduler (milestone 5): inside the bot process (node-cron), every 30 minutes from 09:00 to 21:00 Addis, plus once at startup.
- Deployment (milestone 7): Hiruy's standard pattern: Hostinger VPS, PM2 (two processes: `web` and `bot`), Nginx reverse proxy, Cloudflare DNS/SSL.

## Domain rules (important)

- **UI language is Amharic.** All visible copy is Amharic. Code, comments and identifiers are English.
- **Spelling the committee insists on:** መርሐግብር (never መርኃግብር), እሑድ (never እሁድ), ኅዳር (never ህዳር), ኹላችኹም, አባ ኃይለ ገብርኤል (with a space). Keep these exactly.
- **Ethiopian calendar.** Store real timestamps (Gregorian, timezone `Africa/Addis_Ababa`, UTC+3, no DST). Convert for display only. For year 2019 E.C.: Meskerem 1 = 2026-09-11; every month is 30 days; Pagume follows. Put conversion in `lib/ethiopian-date.ts` with unit tests. Month names: መስከረም ጥቅምት ኅዳር ታኅሣሥ ጥር የካቲት መጋቢት ሚያዝያ ግንቦት ሰኔ ሐምሌ ነሐሴ ጳጉሜ.
- **Ethiopian time.** Ethiopian clock hour = Western hour − 6. "3:30 ጠዋት" = 09:30. Store Western time; show Ethiopian time labels in the UI.
- **Ge'ez numerals** (፩ ፪ … ፲ ፳ … ፻) for stop numbers and Ethiopian dates, as in the prototype's `gz()` helper. Put it in `lib/geez.ts` with tests.
- **Numerals rule.** Ge'ez numerals ONLY for Ethiopian dates (day and year) and stop numbers. Counts and durations in Amharic words ("ሁለት ሳምንት", "አንድ ሳምንት", "ሦስት ቀን", "ከሁለት ሳምንት በፊት"). The program count and page numbers in Arabic digits ("14 መርሐግብሮች", "1 / 3"). Clock times stay as they are ("ከጠዋቱ 3:00").
- **No English words in user-facing Amharic text** (say "በቴሌግራም", not "bot"). Bot commands such as /my are the exception.
- Weekday names: እሑድ ሰኞ ማክሰኞ ረቡዕ ሐሙስ ዓርብ ቅዳሜ.
- Most programs fall on a Sunday, but not all (the Timket exhibition is on a Monday and Tuesday). Check dates by converting them to their Ethiopian date, not by their weekday. The admin form warns, without blocking, about a date that is not a Sunday.
- A program can last several days (`endDate`, the last day). It is live from its start until the end of its last day (Addis); the countdown and all reminders count to the first day. Show it as "ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩", or "ጥር ፲–፲፩" where space is tight (`src/lib/event-display.ts`).
- Stop numbers and the route follow the date order of published programs. Never rely on a stored order. Cancelling a program means unpublishing it; never delete rows.
- Only one program has confirmed details so far (the research paper on ኅዳር ፳፯). For the others `startTimeConfirmed` is false: still count down to the 09:30 placeholder, but the event page says "ሰዓቱ በቅርቡ ይገለጻል". Never invent speakers, topics, venues or descriptions.

## Design tokens (from the prototype)

- Maroon `#5A1A14` (brand, nav card, pins), gold `#C8962E` / light gold `#E9C46A` (next stop, accents), route blue `#1A73E8` (dark: `#5B9BFF`), past grey `#A3A9B1`.
- Map: land `#F2F0E9`, blocks `#E7E4DB`, buildings `#DBD7CB`, parks `#C6E3BC`, water `#A7D1EF`, roads white, arterials `#FCE3A0`. Dark theme values are in the prototype's `:root`.
- Touch targets at least 44px. Must work at 360px wide. Phones are the main audience.

## Features

1. **Map page `/`**: the prototype, data-driven. Status of each stop (past / live / next / upcoming) computed from the current time. Countdown ticks every second. Stop cards show short title, Ethiopian date, and status.
2. **Event pages `/events/[slug]`**: one page per program, each with its own custom design (designs come later from Jacob). Shareable link with Open Graph image. The map popup links to it.
3. **Reminders via Telegram**: users press "አስታውሰኝ", open the bot, and subscribe to all programs or one. The bot sends a message **14 days, 7 days and 3 days** before each program at **09:00 Addis time**, and **the evening before at 18:00** (ከምሽቱ 12:00, "ነገ ነው!"). Missed sends are caught up until 21:00 the same day, never later. Each (user, event, offset) is sent at most once (a `ReminderLog` table with a unique constraint). Skip offsets already in the past at subscription time. Users can unsubscribe with /stop.
4. **Telegram Mini App**: the same web app opens inside Telegram from the bot's menu button.
5. **Admin `/admin`** (later): committee edits event details and uploads photos. Simple auth.

## Milestones

1. Scaffold + port the prototype map into Next.js components, data from `reference/events.json`. No backend.
2. Event detail pages: `/events/[slug]`, each with its own accent colour and illustration (src/lib/program-look.ts, src/components/ProgramArt.tsx), month themes, editable text.
3. Postgres + Prisma, seed from `events.json`, the app reads events from the DB.
4. Telegram bot: /start, subscribe flow, deep links from the web app, Mini App button.
5. Reminder scheduler + ReminderLog.
6. Admin page.
7. Deploy to the VPS (PM2, Nginx, Cloudflare).

## Open questions (do not guess; leave a TODO)

- Exact day of program 1 (read as ኅዳር ፲፫ from a blurry flyer).
- Times and venues for every program except program 2.
- Domain name and Telegram bot username.
