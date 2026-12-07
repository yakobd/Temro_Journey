# Deploying Temro 80 to the VPS

This runbook takes the project to a live site and bot on **our shared Hostinger VPS**, next to the six apps already running there. Run the commands one at a time over SSH, as root, in this order. Each step says what you should see. `~` is `/root` throughout.

```
visitor ─▶ https://80th.temro.org (DNS only) ─▶ Nginx :443 with a Let's Encrypt certificate (path B)
              │  http
              ▼
          PM2 "temro80-web": next start on 127.0.0.1:3080              ┐ Node 24 (nvm), in /root/temro80-releases/current,
          PM2 "temro80-bot": Telegram long polling + reminder scheduler ┘ a link to the live release (see "Updating")
              │
              ▼
          Postgres 16 in Docker on 127.0.0.1:5433 (deploy/docker-compose.prod.yml)
          + daily backup by cron (deploy/backup-db.sh)

          Photos uploaded on /admin: /srv/temro80/uploads (UPLOAD_DIR), served by Nginx at /uploads/
          (speakers/ for speaker photos, gallery/<slug>/ for program galleries)
```

## The server

| | |
| --- | --- |
| System | Ubuntu 24.04. We work as **root**. |
| Other apps | Six apps under root's PM2, on the system **Node 20** (`/usr/bin/node`, from NodeSource). Their PM2 interpreter is `/usr/bin/node`. The PM2 daemon itself runs on it too. |
| PM2 | Already installed, and already starts on boot (`pm2 startup` was done). We use this same PM2. |
| Node 24 | Installed with nvm in `/root/.nvm`: `/root/.nvm/versions/node/v24.23.0/bin/node`. The nvm default is `system` (Node 20), and it stays that way. |
| Our apps | `temro80-web` and `temro80-bot` run on Node 24, set explicitly as their PM2 interpreter (`deploy/ecosystem.config.cjs`, `TEMRO_NODE` in `.env`). |
| Docker | Docker 29 and Compose v5, already installed. |
| Nginx | Already serves six other sites. We only add our own site file, `/etc/nginx/sites-available/temro80.conf`. |
| Domain | `80th.temro.org`, a **DNS only** record (grey cloud): HTTPS with Let's Encrypt, path (B). |
| Paths | Code in `/root/temro80`, releases in `/root/temro80-releases`, logs in `/root/logs/temro80`, backups in `/root/backups/temro80`, uploads in `/srv/temro80/uploads`. |

> ### ⚠️ This server is shared. Never do these:
>
> - **Never change the nvm default** (`nvm alias default ...`) or **`/usr/bin/node`** (no `apt install nodejs`, no NodeSource or `n` upgrades). The six other apps run on that Node 20.
> - **Never run `pm2 kill`, `pm2 update`, `pm2 delete all`**, or any other PM2 command with `all` (`pm2 restart all`, `pm2 stop all`, `pm2 reload all`). Always name our apps: `temro80-web`, `temro80-bot`. Also never `pm2 startup`, `pm2 unstartup` or `pm2 install` (modules apply to every app).
> - **Never run `apt upgrade`** (or `apt full-upgrade`, `do-release-upgrade`). Installing a missing package with `apt install` is fine.
> - Do not change the firewall (`ufw`), the server's time zone, or other sites' Nginx files. Reload Nginx (`systemctl reload nginx`) only after `nginx -t` passes, and never restart it.
> - Run npm, npx, prisma and next **only through `bash deploy/node24.sh <command>`** (or `deploy/update.sh`, which does the same). They then run on Node 24, for that one command. Do not `nvm use 24` in your login shell: the `pm2` command you type there would then run on Node 24 instead of the Node of the PM2 daemon.

### Pending kernel reboot

The server has a **pending kernel reboot** (a kernel update is installed but not running yet). A reboot restarts **all seven apps, ours included**, and every site is down for the minute or two it takes. PM2's startup brings every app back as saved with `pm2 save`, and Docker brings back the database (`restart: unless-stopped`).

- Reboot only at a time agreed with the people responsible for the other apps, never on a Sunday morning (reminders go out at 09:00 and 18:00 Addis), and run `pm2 save` first so the list PM2 restores is the current one.
- After it: `pm2 ls` (all seven apps online, ours with few restarts), `docker ps --filter name=temro80-db` (healthy), and `curl -s https://80th.temro.org/api/health`.
- `deploy/update.sh` never reboots, and it does not need a reboot.

**Placeholders.** Wherever you see these, put the real value:

| Placeholder | What it is | Where |
| --- | --- | --- |
| `<SERVER_IP>` | The VPS's public IPv4 address (Hostinger panel) | SSH commands, the DNS record |
| `CHANGE_ME` (6×) | Database password (twice), real bot token, real bot username, admin chat ids, admin session secret | `.env` (step 4) |
| `<email>` | Your email for Let's Encrypt expiry notices | The `certbot` command, step 10 B4 |
| `<real_bot>` | The real bot's username, without `@` | Same as `NEXT_PUBLIC_BOT_USERNAME`; used in the checks below |

---

## 1. Before you start

You need:

- SSH access to the VPS as root.
- **The real bot.** In Telegram, open [@BotFather](https://t.me/BotFather), send `/newbot`, and pick a username that does **not** end in `dev_bot` (the bot refuses to start in production with such a username). Keep the token it gives you secret; only the server will have it.
- Your Telegram chat id for the admin summaries: send `/start` to [@userinfobot](https://t.me/userinfobot).
- Access to the DNS settings of `temro.org`.
- Read access to the GitHub repository from the server (step 3).

## 2. Check the server

Nothing is installed in this step: PM2, Docker, Nginx and Node 24 are already there. Do **not** install PM2 or Docker again, and do not run `apt upgrade`.

```bash
ssh root@<SERVER_IP>
lsb_release -ds                                  # Ubuntu 24.04...
/usr/bin/node -v                                 # v20.x: the other apps' Node. Leave it as it is.
cat ~/.nvm/alias/default                         # system   (it must stay "system")
ls ~/.nvm/versions/node                          # v24.23.0 among them
~/.nvm/versions/node/v24.23.0/bin/node -v        # v24.23.0
pm2 ls                                           # the six other apps; nothing called temro80-* yet
systemctl is-enabled pm2-root                    # enabled (PM2 starts on boot)
docker --version && docker compose version       # Docker 29..., Docker Compose version v5...
nginx -v && ls /etc/nginx/sites-enabled          # the other sites; no temro80.conf yet
ss -tlnp | grep -E ':(3080|5433)\b'              # must print nothing: both ports are free
```

If port 5433 is taken, pick another free one for `DB_PORT` and `DATABASE_URL` in step 4. If 3080 is taken, ask the developer (it is in `deploy/ecosystem.config.cjs`, `deploy/update.sh` and the Nginx file).

**Clock.** Reminders are sent by the clock, so it must be right:

```bash
timedatectl
```

You should see `System clock synchronized: yes`. If not: `timedatectl set-ntp true`. **Do not change the time zone**: the other apps' cron jobs depend on it. Our app always uses Africa/Addis_Ababa whatever the server's zone; only the time of our backup cron job (step 12) follows the server's zone.

**Firewall.** Only look, do not change it:

```bash
ufw status verbose
```

It must allow 80 and 443 (it already does for the other sites) and SSH. Nothing else is needed: the database and the web app listen on 127.0.0.1 only. Hostinger also has a firewall in its panel; if it is in use, it must allow the same ports.

> Docker publishes ports past ufw. That is why the database and the web app listen on 127.0.0.1 only. Step 5 checks this.

## 3. Get the code

If the repository is **private**, give the server a read-only deploy key:

```bash
ssh-keygen -t ed25519 -C "temro80 server" -f ~/.ssh/temro80_deploy -N ""
cat ~/.ssh/temro80_deploy.pub
```

Copy the printed line into GitHub: repository → Settings → Deploy keys → Add deploy key (leave "Allow write access" off). Then:

```bash
cat >> ~/.ssh/config <<'EOF'
Host github-temro80
  HostName github.com
  User git
  IdentityFile ~/.ssh/temro80_deploy
  IdentitiesOnly yes
EOF
git clone git@github-temro80:yakobd/Temro_Journey.git ~/temro80
```

(Answer `yes` to the host-key question.) If the repository is **public**: `git clone https://github.com/yakobd/Temro_Journey.git ~/temro80`.

**Private or public?** Open https://github.com/yakobd/Temro_Journey in a private (incognito) browser window. If GitHub shows "404", the repository is private; if the code shows, it is public. (Signed in, the repository page has a "Private" or "Public" label next to its name.)

Make the folders for logs and backups:

```bash
mkdir -p ~/logs/temro80 ~/backups/temro80
cd ~/temro80
```

Make the folder for speaker photos uploaded on the admin page. It sits outside the app folder, so `git` and builds never touch it. The app (running as root) writes to it; Nginx (user `www-data`) only reads it:

```bash
mkdir -p /srv/temro80/uploads
chmod 755 /srv/temro80 /srv/temro80/uploads
ls -ld /srv/temro80/uploads      # drwxr-xr-x root root
```

The app saves photos as `rw-r--r--` in `uploads/speakers/`, so Nginx can read them. Never make the folder writable by everyone (`777`).

All commands from here on run in `~/temro80`, unless a step says otherwise.

**Two places.** `/root/temro80` is the git clone: it holds `.env` and the deploy scripts, and is never built or run. The live site runs from **release folders** in `/root/temro80-releases/`: each update (`deploy/update.sh`) builds a fresh copy there, and `/root/temro80-releases/current` points to the live one. The tools that use the live code (`npm run reminders:preview`, `npm run reminders:test`, always through `bash deploy/node24.sh`) run in `/root/temro80-releases/current`.

## 4. Settings (.env)

```bash
cp deploy/.env.production.example .env
chmod 600 .env
openssl rand -hex 24      # copy this: it is the database password
openssl rand -base64 48   # copy this too: it is the admin session secret
nano .env
```

Fill in every `CHANGE_ME` (each line has a comment):

- `POSTGRES_PASSWORD`: the password you just generated.
- `DATABASE_URL`: the same password in place of `CHANGE_ME`.
- `TELEGRAM_BOT_TOKEN`: the real bot's token.
- `NEXT_PUBLIC_BOT_USERNAME`: the real bot's username, without `@`.
- `ADMIN_CHAT_IDS`: the **owners**: your chat id, plus at most one or two trusted people, comma-separated. Owners have every permission on the admin page, get the summaries in Telegram, and cannot be removed from the dashboard, so nobody can lock everyone out. Every other committee member is added on the admin page ("አስተዳዳሪዎች"), not here; see [Admin page](#admin-page).
- `ADMIN_SESSION_SECRET`: the second value you generated (at least 32 characters). It signs the admin sign-in cookie. Changing it later signs every admin out; nothing else is lost.

Already filled in; check them:

- `WEBAPP_URL`: `https://80th.temro.org/`.
- `UPLOAD_DIR`: `/srv/temro80/uploads` (the folder from step 3). If you change it, change the `alias` line of `location ^~ /uploads/` in the Nginx file (step 10) to match.
- `TEMRO_NODE`: `/root/.nvm/versions/node/v24.23.0/bin/node`, the Node 24 both apps run on. It must match a folder in `ls ~/.nvm/versions/node`.

Save with Ctrl+O, Enter, then Ctrl+X. Then check that Node 24 is found:

```bash
bash deploy/node24.sh node -v
# Using Node v24.23.0 from /root/.nvm/versions/node/v24.23.0/bin (the nvm default and /usr/bin/node are unchanged).
# v24.23.0
```

The file is `.env`, not `.env.production`. Next.js, the bot, the Prisma CLI, docker compose and the PM2 settings all read `.env`, so one file serves them all.

## 5. Start Postgres

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file .env up -d --wait
docker ps --filter name=temro80-db      # STATUS: Up ... (healthy)
ss -tlnp | grep 5433                    # 127.0.0.1:5433 only, never 0.0.0.0
```

The data lives in the Docker volume `temro80_pgdata`. It survives restarts, reboots and `docker compose down`; only `down -v` deletes it. Never run that. Other apps' containers are not touched: the compose project is called `temro80`.

## 6. Install and create the tables

```bash
bash deploy/node24.sh npm ci --include=dev
bash deploy/node24.sh npx prisma migrate deploy
```

`deploy/node24.sh` runs one command on Node 24 and leaves your shell, the nvm default and `/usr/bin/node` as they were. On this server a plain `npm` or `npx` is Node 20's: always go through `deploy/node24.sh`. It stops with an error if Node 24 is not active.

`--include=dev` is needed: the Prisma CLI and `tsx` are dev dependencies. `migrate deploy` should end with "All migrations have been successfully applied."

These `node_modules` in the clone are only for this first setup (the tables and the seed in step 7). Each release installs its own.

## 7. Load the programs: ONCE, and never again

```bash
bash deploy/node24.sh npm run db:seed
```

> ### ⚠️ Run the seed exactly once, now, on the empty database. Never again in production.
>
> The seed copies `reference/events.json` into the database, and it **overwrites** titles, dates, times, venues and speakers of programs that already exist. Once the committee starts editing programs in the database (on the admin page), the database is the only true copy. Running the seed again would silently undo their edits. Reminders would then go out with the old dates and details to every subscriber.
>
> `deploy/update.sh` never runs it. To add, move or cancel a program, use the admin page (see [Changing the schedule](#changing-the-schedule)); do not run `npm run db:seed` on the server.

## 8. Build the first release

```bash
bash deploy/update.sh
```

This is the same script as for every later update (see "Updating"). It switches to Node 24 for itself (the same way as `deploy/node24.sh`) and stops if Node 24 is not active. The first time it creates `~/temro80-releases/<date>-<commit>/`, checks that both apps get the Node 24 interpreter, installs, builds, points `~/temro80-releases/current` at it and starts **only** `temro80-web` and `temro80-bot` with PM2. The six other apps are not touched. It takes a few minutes and ends with `Done: <commit> is live.`

**The database must be up during the build.** The map page is prerendered from the database. If the build cannot reach it, it quietly uses `reference/events.json` instead, and you will see `[events] Database unreachable, using reference/events.json` in the build output. If that line appears, start the database and run `FORCE=1 bash deploy/update.sh`.

The route list in the build output shows `/` and `ƒ /api/health`. Each release takes about 1 GB (mostly `node_modules`); the script keeps the live release and the one before it. Check the disk now and then with `df -h ~`.

## 9. Check PM2

```bash
pm2 ls                                          # the six other apps as before, plus temro80-web and temro80-bot: online
pm2 describe temro80-web | grep interpreter     # /root/.nvm/versions/node/v24.23.0/bin/node
pm2 describe temro80-bot | grep interpreter     # the same
curl -s http://127.0.0.1:3080/api/health        # {"ok":true,"db":"up","bot":"up","time":"..."}
pm2 logs temro80-bot --lines 30 --nostream
```

The other apps must show the same uptime and restart count (↺) as before. If an interpreter is not the Node 24 path, stop: `pm2 delete temro80-web temro80-bot` (by name, never `all`) and ask the developer.

The bot log should show `Database OK: 14 published programs.`, `Signed in as @<real_bot>.`, `Menu button and "ካርታውን ክፈት" open https://80th.temro.org/` and `Polling for updates.` If it shows `Refusing to start ... dev bot`, the token in `.env` belongs to the dev bot. Fix `.env`, then `pm2 restart temro80-bot`.

**Start on boot.** PM2 startup is already set up for the server. `deploy/update.sh` ran `pm2 save`, which records the running list (the other apps and ours), so ours come back after a reboot too. Do not run `pm2 startup` or `pm2 unstartup`.

**Log rotation.** Look at the "Module" table at the bottom of `pm2 ls`:

- If `pm2-logrotate` is listed, it already rotates our logs too. Nothing to do.
- If it is not, do **not** `pm2 install` it (it would change log handling for every app). Rotate only our folder with the system's logrotate instead:

```bash
cat > /etc/logrotate.d/temro80 <<'EOF'
/root/logs/temro80/*.log {
    weekly
    rotate 8
    compress
    delaycompress
    missingok
    notifempty
    copytruncate
}
EOF
logrotate --debug /etc/logrotate.d/temro80      # a dry run: no errors
```

## 10. HTTPS with Let's Encrypt (path B)

`80th.temro.org` is a **DNS only** record (grey cloud), so visitors connect to this server directly, with a free Let's Encrypt certificate renewed automatically by certbot. The Nginx file is `deploy/nginx/temro80-letsencrypt.conf`. (Path (A), Cloudflare proxied with an origin certificate, `deploy/nginx/temro80.conf`, is not used on this server.)

The Nginx file also serves the uploaded photos (speaker photos in `speakers/`, program galleries in `gallery/<slug>/`): `location ^~ /uploads/` reads them from `/srv/temro80/uploads/` (`UPLOAD_DIR`), image files only, cached for a year (each upload gets a new file name). The web app does not serve them in production. `client_max_body_size 12m` lets a 10 MB gallery photo through.

Nginx serves six other sites. We only add `/etc/nginx/sites-available/temro80.conf` and its link in `sites-enabled`. **Always `nginx -t` before `systemctl reload nginx`**: if the test fails, do not reload; fix our file, or remove our link (`rm /etc/nginx/sites-enabled/temro80.conf`) and run `nginx -t` again. Never `systemctl restart nginx`.

**B1. DNS record.** In the `temro.org` zone, add an `A` record named `80th` pointing to `<SERVER_IP>`, proxy status **DNS only** (grey cloud). Add an `AAAA` record only if the VPS has IPv6. Wait until it resolves to the server:

```bash
dig +short 80th.temro.org        # must print <SERVER_IP>; if empty or different, wait a few minutes
```

(If `dig` is missing: `apt install -y dnsutils`.) Let's Encrypt checks the domain over port 80, which the firewall already allows.

**B2. certbot with the Nginx plugin.** It may already be there for the other sites:

```bash
certbot --version && certbot plugins | grep -i nginx      # both print something: skip the install
apt install -y certbot python3-certbot-nginx              # only if either is missing (an install, never apt upgrade)
```

**B3. A temporary http-only site**, so the plugin finds `80th.temro.org` in Nginx:

```bash
tee /etc/nginx/sites-available/temro80.conf > /dev/null <<'NGINX'
server {
    listen 80;
    listen [::]:80;
    server_name 80th.temro.org;
    location / { return 404; }
}
NGINX
ln -s /etc/nginx/sites-available/temro80.conf /etc/nginx/sites-enabled/temro80.conf
nginx -t && systemctl reload nginx
```

**B4. Get the certificate:**

```bash
certbot certonly --nginx -d 80th.temro.org -m <email> --agree-tos --no-eff-email \
  --deploy-hook "systemctl reload nginx"
```

It should end with "Successfully received certificate", saved at `/etc/letsencrypt/live/80th.temro.org/fullchain.pem` and `privkey.pem`. Let's Encrypt sends expiry warnings to `<email>`.

`certonly` only gets the certificate; it does not touch any Nginx file (ours or the other sites'). The `--deploy-hook` makes certbot reload Nginx after every renewal of this certificate, so the new one is used.

**B5. The real site.** This replaces the temporary one:

```bash
cp deploy/nginx/temro80-letsencrypt.conf /etc/nginx/sites-available/temro80.conf
sed -i 's/DOMAIN/80th.temro.org/g' /etc/nginx/sites-available/temro80.conf
grep -n "server_name\|ssl_certificate" /etc/nginx/sites-available/temro80.conf      # check: no "DOMAIN" left
nginx -t && systemctl reload nginx
```

`nginx -t` must say "syntax is ok" and "test is successful". On Nginx 1.25.1 and later it may warn that `listen ... http2` is deprecated; that is harmless. If another site already sets `http2` differently on 443, `nginx -t` warns about that too; also harmless.

**B6. Automatic renewal.** Certificates last 90 days. The certbot package's systemd timer renews every certificate on the server about 30 days before expiry. Check the timer, and test only ours:

```bash
systemctl list-timers | grep certbot                               # certbot.timer, with the next run time
certbot renew --dry-run --cert-name 80th.temro.org                 # "Congratulations, all simulated renewals succeeded"
certbot certificates --cert-name 80th.temro.org                    # expiry date, "VALID: .. days"
```

Run the dry run again whenever you change our Nginx file.

If you later turn on Cloudflare's proxy (orange cloud) for this record, the Let's Encrypt certificate also satisfies **Full (strict)**. In that case, also copy the "Real client IPs from Cloudflare" lines from `temro80.conf` into the 443 server block.

The check, from your own computer: `curl -s https://80th.temro.org/api/health` gives `{"ok":true,"db":"up","bot":"up",...}`.

## 11. Telegram

The bot sets its own commands and menu button every time it starts. Do not set them in BotFather; the bot would overwrite them.

In [@BotFather](https://t.me/BotFather), choose the real bot (`/mybots`), then:

**`/setname`** (up to 64 characters):

```
የተምሮ ማስተማር 80ኛ ዓመት በዓል
```

**`/setabouttext`** (up to 120 characters; shown on the bot's profile):

```
የተምሮ ማስተማር ሰንበት ትምህርት ቤት የ80ኛ ዓመት በዓል መርሐግብሮችን በቴሌግራም እናስታውስዎታለን።
```

**`/setdescription`** (up to 512 characters; shown in an empty chat before the user presses START):

```
ሰላም!
የተምሮ ማስተማር ሰንበት ትምህርት ቤት የ80ኛ ዓመት በዓል
ምስካየ ኅዙናን መድኃኔዓለም ገዳም

ከኅዳር እስከ ግንቦት ፳፻፲፱ ዓ.ም 14 መርሐግብሮች ይካሄዳሉ። ከእያንዳንዱ መርሐግብር ሁለት ሳምንት፣ አንድ ሳምንት፣ ሦስት ቀን እና አንድ ቀን በፊት በቴሌግራም እናስታውስዎታለን።

ለመመዝገብ ከታች ያለውን ቁልፍ ይጫኑ።
```

**`/setuserpic`**: send the jubilee logo (`public/images/jubilee-80-logo.png`) as a photo. Telegram crops it to a circle, so check that the logo sits well inside a square.

**`/setjoingroups`**: Disable. The bot is for private chats only.

These texts follow CLAUDE.md: committee spelling, no English words, Ge'ez numerals only in the date, 14 in digits. Have the committee confirm them before you set them.

**Admin page.** Send `/admin` to the real bot from an owner's account (one listed in `ADMIN_CHAT_IDS`) or an admin added on the dashboard; see "Admin page" below. `/admin` is not in the bot's command menu, and anyone else who sends it gets the normal help reply.

**Menu button.** On a phone, open the real bot. The button at the bottom left of the message field says "ካርታ". Tap it: the map must open inside Telegram. If the button is missing, check that `WEBAPP_URL` is `https://80th.temro.org/`, then `pm2 restart temro80-bot`. You may also need to close and reopen the chat.

## 12. Backups

Run one by hand and check the file:

```bash
bash deploy/backup-db.sh
ls -lh ~/backups/temro80
```

Install the daily job (02:30 server time):

```bash
crontab -e
```

Add this line, then save:

```
30 2 * * * /bin/bash $HOME/temro80/deploy/backup-db.sh >> $HOME/logs/temro80/backup.log 2>&1
```

Check it with `crontab -l`. Backups older than 14 days are deleted automatically. They sit on the same server, so now and then copy them somewhere else, e.g. from your computer: `scp root@<SERVER_IP>:"backups/temro80/temro80-*" .`.

Each run also archives everything in `/srv/temro80/uploads` (speaker photos and program galleries, `gallery/<slug>/`) as `temro80-uploads-YYYY-MM-DD_HHMM.tar.gz`, if it has any. Galleries grow over the year (each photo is about 200–400 KB plus a small thumbnail), so check the disk now and then: `du -sh /srv/temro80/uploads ~/backups/temro80`. (If you moved the folder, set it in the cron line: `30 2 * * * UPLOAD_DIR=/other/path /bin/bash ...`.) The database holds only each photo's address, so keep the two together.

## 13. Verification checklist

- [ ] `curl -s https://80th.temro.org/api/health` from your computer gives `{"ok":true,"db":"up","bot":"up",...}`.
- [ ] **Uptime monitor:** point an external monitor (e.g. UptimeRobot, a keyword or HTTP-status check every 5 minutes) at `https://80th.temro.org/api/health`. It answers **503** when the database is down **or** the bot has not written its heartbeat for three minutes (stopped, crashed in a loop, or stuck), so the monitor alerts for both.
- [ ] **Certificate:** `echo | openssl s_client -connect 80th.temro.org:443 -servername 80th.temro.org 2>/dev/null | openssl x509 -noout -issuer -enddate` shows a Let's Encrypt issuer and an end date about 90 days ahead, and `certbot renew --dry-run --cert-name 80th.temro.org` succeeds.
- [ ] **Node 24, other apps untouched:** `pm2 describe temro80-web | grep interpreter` and the same for `temro80-bot` show `/root/.nvm/versions/node/v24.23.0/bin/node`. `cat ~/.nvm/alias/default` still says `system`, `/usr/bin/node -v` still says v20, and `pm2 ls` shows the six other apps online with the same restart counts as before.
- [ ] **The map on a phone**, on mobile data and on Wi-Fi: the "you are here" dot sits at today's date, the countdown ticks, and pins open their cards. "አስታውሰኝ" → "በቴሌግራም ይመዝገቡ" opens **the real bot**, not the dev bot. There is no demo date slider at the bottom of the sheet.
- [ ] **The real bot:** `/start` shows the welcome; "ሁሉንም መርሐግብሮች አስታውሰኝ" confirms with the next three reminders; `/my` lists the programs. The "ካርታ" menu button opens the map inside Telegram.
- [ ] **Next send time:** `cd ~/temro80-releases/current && bash deploy/node24.sh npm run reminders:preview`. On a day with no sends, it lists the next three send times. Preview one of them, e.g. `bash deploy/node24.sh npm run reminders:preview -- --at "2026-12-13T09:00:00+03:00"`: your own subscription from the previous check should be in the list.
- [ ] **Test message:** `bash deploy/node24.sh npm run reminders:test -- --event yaredawi-zema --offset 7` (also in `~/temro80-releases/current`) sends one reminder to the owners' chats (`ADMIN_CHAT_IDS`) only, and writes no log. Each owner must have pressed START in the real bot.
- [ ] **Admin summary:** after the next real send time (09:00 or 18:00 Addis), each owner (and each admin with "ማጠቃለያ በቴሌግራም") gets one line starting with "📬 ማሳሰቢያዎች". It only arrives when something was sent, skipped or failed.
- [ ] **Logs:** `pm2 logs temro80-bot --lines 50 --nostream` shows `Reminder schedule (Africa/Addis_Ababa)`, `Polling for updates.`, and no `409` or `ERROR`. `pm2 status` shows both apps online with few restarts (↺).
- [ ] **Graceful restart:** `pm2 restart temro80-bot`. The log shows `SIGINT received, shutting down.`, then `Stopped.`, then a fresh start.
- [ ] **Reboot:** only together with the pending kernel reboot, at the agreed time ("Pending kernel reboot" at the top): it restarts every app on the server. Before it, `pm2 save`. After it: `pm2 ls` shows all seven apps online (ours on Node 24), `docker ps` shows the database, and the site answers.
- [ ] The backup cron job is installed (`crontab -l`).
- [ ] **Share preview:** send `https://80th.temro.org/` to yourself in Telegram and WhatsApp. The preview shows the maroon and gold image with both logos and the Amharic title. `curl -s https://80th.temro.org/ | grep og:image` shows `https://80th.temro.org/opengraph-image...` (not localhost: if it does, `WEBAPP_URL` was wrong at build time; fix it and `FORCE=1 bash deploy/update.sh`). Telegram caches previews: send the link to @WebpageBot to refresh it.
- [ ] **Map outside Telegram:** in a normal browser, the developer console (F12) shows no `[Telegram.WebView]` lines, and the Network tab has no `telegram-web-app.js`. Inside Telegram (the "ካርታ" button) the map still opens full height with the maroon header.
- [ ] **Admin sign-in:** send `/admin` to the real bot. The link opens a page with a "ግባ" button; after it, the list of programs appears. Open the same link again: it says the link was already used.
- [ ] **Admin edit:** open a program, change something harmless (e.g. add a word to "የኮሚቴ ማስታወሻ", which the public never sees), press "አስቀምጥ". "ተቀምጧል" appears and the change is listed under "የቅርብ ጊዜ ለውጦች". Undo it the same way.
- [ ] **Photo upload:** on a program with a speaker, upload a photo and save. The map's popup for that program shows it at once, and `curl -sI https://80th.temro.org/uploads/speakers/<file>.webp` gives `200` with `content-type: image/webp`. Put the original photo back if this was only a test.
- [ ] **«እገኛለሁ»:** on a program page, "🙋 እገኛለሁ" opens the real bot, which confirms with a "✅ እገኛለሁ" button. The admin list and the program's admin page show "«እገኛለሁ» 1". Press the button again to take it back.
- [ ] **Gallery:** on a program that has started, upload a photo under "ፎቶዎች". It shows on the program page at once (tap it: the full-screen viewer opens), and `curl -sI https://80th.temro.org/uploads/gallery/<slug>/<file>.webp` gives `200` with `content-type: image/webp`. Once the program is over, its stop on the map has a small camera badge and the popup shows the thumbnails. Delete the photo if this was only a test.
- [ ] **Live link:** on the next program, paste a YouTube link in "የቀጥታ ስርጭት አድራሻ" and save. The banner offers to tell the subscribers; press "ተወው" unless you mean it. An `http://` or other site's address is refused with the reason in Amharic. Remove the link again if this was only a test. (The red "በቀጥታ ይከታተሉ" button shows only from an hour before the start.)
- [ ] **Visits:** open the map on your phone. Within a minute, "ቁጥሮች" shows today's column above zero, and the share inside Telegram vs browsers. (Admin pages are never counted.)
- [ ] **Committee message:** on "መልእክቶች" → "+ አዲስ መልእክት ጻፍ", send a short message to yourself only (open your entry on "ተመዝጋቢዎች" → "ለዚህ ሰው መልእክት ላክ"). It arrives within a minute with the header "📢 የተምሮ ማስተማር 80ኛ ዓመት በዓል ኮሚቴ", and the history shows it with "ደርሷል 1". Between 21:00 and 07:00 Addis it waits until 07:00.
- [ ] **/forget:** from a test account, `/start`, then `/forget` → "አዎ፣ መረጃዬን አጥፋ". The account disappears from "ተመዝጋቢዎች".
- [ ] **Admin pages are closed to others:** in a private browser window, `https://80th.temro.org/admin` shows only the sign-in message, and `curl -s -o /dev/null -w "%{http_code}\n" -X POST https://80th.temro.org/api/admin/photo` prints `401`. `/admin` sent to the bot from a non-admin account gives the normal help reply. `curl -s -o /dev/null -w "%{http_code}\n" -X POST https://80th.temro.org/api/admin/gallery` also prints `401`.
- [ ] **Inbox (optional):** it is **off** after the deploy. If the committee wants it, an owner turns it on under "ገቢ መልእክቶች". Send the bot a text from a test account: it answers "መልእክትዎ ለኮሚቴው ደርሷል፤ እናመሰግናለን።" and the message appears on the page. Reply from the page: the reply arrives in Telegram within a minute (07:00–21:00 Addis), quoting the message. Turn it off again if the committee has not decided.

---

## Updating

When the developer has pushed a new version to `main`:

```bash
cd ~/temro80
bash deploy/update.sh
```

The live site keeps running the whole time. The script builds the new version in a **new release folder**, and switches to it only once the build has succeeded:

1. Checks that `.env` exists, switches to Node 24 for itself (and stops if it is not active), checks that nobody edited tracked files in `~/temro80`, and that the database is healthy.
2. Fast-forwards `~/temro80` to the latest `main`.
3. Creates `~/temro80-releases/<date>-<commit>/` (a git worktree of that commit), links `~/temro80/.env` into it, checks that its PM2 settings give both apps the same Node 24, and runs `npm ci` and `prisma generate` there.
4. **Backs up the database.**
5. Applies migrations.
6. Builds, in the new folder. The live site is not touched.
7. Points `~/temro80-releases/current` at the new folder (one atomic step), then runs `pm2 reload` for `temro80-web` and `temro80-bot` only (the other apps are not touched) and `pm2 save`. PM2's own command runs on the system Node, like for the other apps.
8. Checks `/api/health`, appends a line to `~/logs/temro80/deploys.log`, and removes old releases (it keeps the live one and the one before it).

If any step before 7 fails, the half-built folder is removed and the live site carries on as before. It **never runs the seed**.

No need to pick a quiet time. The only interruption is the restart in step 7: the web app is down for the second or two `next start` takes to come up. The bot first finishes a reminder run in progress (up to 30 seconds), so no reminder is lost.

`FORCE=1 bash deploy/update.sh` builds a new release and reloads even when there is nothing new. Use it, for example, after changing `NEXT_PUBLIC_BOT_USERNAME`, which is baked in at build time.

**The update that brings attendance, galleries and the inbox** (migration `20261207090000_attendance_galleries_visits_inbox`) is applied by `update.sh` like any other. The Nginx file changed too (`client_max_body_size 12m`, for 10 MB gallery photos): copy it in once, as in step 10, then reload:

```bash
cp ~/temro80/deploy/nginx/temro80-letsencrypt.conf /etc/nginx/sites-available/temro80.conf
sed -i 's/DOMAIN/80th.temro.org/g' /etc/nginx/sites-available/temro80.conf
nginx -t && systemctl reload nginx
```

Until then, Nginx refuses gallery photos over about 10 MB with "413"; smaller ones work.

Changed only `.env`? Every release links to `~/temro80/.env`, so edit that one and restart what reads it: `pm2 restart temro80-web temro80-bot`. Both read `ADMIN_CHAT_IDS` (the bot for summaries and `/admin`, the web app for admin sign-in), so restart **both** after changing it. `NEXT_PUBLIC_*` values need a rebuild (`FORCE=1`), and so does `TEMRO_NODE` (the PM2 settings are read again on reload).

### Loading the program pages' text (`content:import`)

The program pages (`/events/<slug>`) show an intro, "ይዘት" and "ዓላማ" for each program, and each month's theme. The committee's first text is in `reference/event-content.json`. After the deploy that brings the program pages (its migration adds the empty fields), load it **once** into the database, from the live release:

```bash
cd ~/temro80-releases/current
bash deploy/node24.sh npm run content:import -- --dry-run   # shows what it would fill, writes nothing
bash deploy/node24.sh npm run content:import
```

You should see one `Fill <program>: …` line per program with text, and `Fill month <n>: …` for the month themes, then `Done: …`. The pages show the text within a minute.

It is **safe**, unlike the seed: it only fills fields that are still empty and that nobody ever edited on the admin page (a field an admin cleared on purpose stays empty). It never overwrites anything, never touches dates or titles, skips programs the database does not have (with a warning), and the notes for the committee in the file (fields starting with `_`) never reach the database. Running it again is harmless; it says `Nothing to fill`. Every fill is in the change log as "ከይዘት ፋይሉ የገባ". After that, edit the text on the admin page, not in the file.

**A newer Node 24.** If Node 24 is updated with nvm (`nvm install 24`, never with `nvm alias default`), put the new path in `TEMRO_NODE` (`ls ~/.nvm/versions/node`), then `FORCE=1 bash deploy/update.sh`. Keep the old version installed until the new release is live.

## Rollback

If an update breaks something, go back to the commit that worked:

```bash
cd ~/temro80
cat ~/logs/temro80/deploys.log       # e.g. "2027-01-10T22:05:12+03:00 1a2b3c4 -> 5d6e7f8 ok (20270110-220512-5d6e7f8)"
bash deploy/update.sh 1a2b3c4        # the "before" commit of the bad update
ls ~/temro80-releases                # the release folders on disk; `current` is the live one
```

The release before the live one is always kept, so going back one update is **instant**: the script switches `current` back to that folder and reloads, without building. For an older commit whose folder was removed, it builds a release of it first (the live site keeps running meanwhile). Once the developer has pushed a fix, a plain `bash deploy/update.sh` goes forward to `main` again.

**Migrations are not undone by a rollback.** If the bad update added a migration and the old code fails with the new tables, restore the backup that `update.sh` made just before migrating (next section; it is the newest file from that day). That restore also undoes every change made since the update, including new subscriptions.

## Restoring a backup

```bash
ls -lt ~/backups/temro80 | head                 # pick the file
pm2 stop temro80-bot temro80-web
gunzip -c ~/backups/temro80/temro80-YYYY-MM-DD_HHMM.sql.gz \
  | docker exec -i temro80-db psql -U temro -d temro80 -v ON_ERROR_STOP=1 -q
pm2 restart temro80-web temro80-bot
curl -s http://127.0.0.1:3080/api/health
```

The dump drops and recreates each table, so it replaces what is there.

**Speaker photos.** If photos are missing too (e.g. on a new server), unpack the photo archive from the same night into `UPLOAD_DIR`:

```bash
tar -xzf ~/backups/temro80/temro80-uploads-YYYY-MM-DD_HHMM.tar.gz -C /srv/temro80/uploads
```

## Admin page

Committee members edit programs, read the subscriber list and send messages on their phones at `https://80th.temro.org/admin`. There are no passwords: the Telegram bot hands out sign-in links.

**Who may do what.** **Owners** are the ids in `ADMIN_CHAT_IDS` (`.env`): every permission, and they cannot be removed from the dashboard. **Admins** are added by an owner on the "አስተዳዳሪዎች" page, each with three permissions:

| Permission | Default | Allows |
| --- | --- | --- |
| መርሐግብሮችን ማስተካከል | on | editing and adding programs and month themes, uploading photos |
| መልእክት መላክ | off | writing, sending and cancelling committee messages |
| ማጠቃለያ በቴሌግራም | off | the one-line summaries in Telegram after each reminder run and each message |

Every admin may see the program list, the subscriber list and the numbers. Only owners see Telegram ids and manage admins. Every page, action and upload checks the permission again on **every** request, so a change takes effect at once, even for someone already signed in.

**Signing in.** An admin sends `/admin` to the real bot. It replies with a link that works **once**, within **ten minutes**. Opening it shows a "ግባ" button; pressing it signs in for seven days on that phone or browser. "ውጣ" at the top signs out. The link is used up only when "ግባ" is pressed, so Telegram's link preview cannot spend it. Do not forward the link.

**What it does:**

- `/admin` lists every program in date order, with its stop number ("—" for one not shown on the map), and "ሰዓት አልተረጋገጠም" / "ቦታ አልተረጋገጠም" where the time or venue is not confirmed yet. "+ አዲስ መርሐግብር ጨምር" adds a program.
- Each program has a form: names, date, an optional last day for a program of several days, time (with the Ethiopian date and clock shown live), whether the time is confirmed, venue, topic, speaker and photo, sub-programs, whether it shows on the map, and a committee note the public never sees.
- It warns, without blocking, when the date is not a Sunday (most programs are, not all), when reminders were already sent and the date or time changes, when the date is past, and about spellings the committee does not use. It refuses empty names, impossible dates and a last day before the first, with the reason in Amharic.
- Stop numbers and the route follow the dates of the programs shown on the map. A moved or added program takes its place by date, and the numbers after it shift by themselves.
- Each program's page text: an intro and the "ይዘት" and "ዓላማ" lists (add a line with "+ መስመር ጨምር", reorder with ↑ ↓, remove with ✕). Without any of them the page says "ዝርዝሩ በቅርቡ ይገለጻል". "የመርሐግብሩን ገጽ ይመልከቱ" opens the public page.
- "ወራት": each Ethiopian month's theme ("የምሥጋና ወር") and purpose, shown at the top of that month's program pages and under the month name on the map.
- Saving updates the map, the program pages and the bot **at once**. Each save is recorded (who, when, old and new values), and the last ten changes show at the bottom of the program's page.
- Photos: jpg, png or webp up to 5 MB, cropped to a 480×480 square. A photo is saved to `UPLOAD_DIR` as soon as it is uploaded; the program uses it once "አስቀምጥ" is pressed. Photos uploaded but never saved stay in `uploads/speakers/`; they are harmless and can be deleted by hand.
- `/admin/stats` (ቁጥሮች): subscriber counts, subscriptions, «እገኛለሁ» and reminders sent per program, and the next send time; and, for the last 30 days, page views per day (with approximate unique visitors), views from inside Telegram vs browsers, the most viewed program pages, and new subscribers per day. Numbers only, no names.
- **Visitor counts** use no cookies and keep no personal data. Each public page sends one small request on load; the web app counts views per day and page, and approximate unique visitors with a hash of the address, the browser and a random value that changes every day and lives only in memory, so the hashes cannot be linked across days. Only the day's totals are stored. A restart of the web app forgets that day's hashes, so a visitor may be counted twice that day. Search engines, link previews and the admin pages are not counted.
- **«እገኛለሁ»** (I'll come): people say it only in Telegram (a button under reminders, program confirmations and `/my`; the program page's button opens the bot), so each person counts once. Counts show in the admin list, on the program's admin page and in "ቁጥሮች". "«እገኛለሁ» ያሉትን ቁጥር በገጹ ላይ አሳይ" (off by default) shows "N ሰዎች እንደሚገኙ ገልጸዋል" on the public page; it updates within about a minute. It can be pressed until the program ends.
- **Live and recording links** ("ቀጥታ ስርጭትና ቪዲዮ"): https only, from YouTube, Facebook or t.me; anything else is refused with the reason. The live link shows as "በቀጥታ ይከታተሉ" on the program page and the map popup from an hour before the start until the program ends; the recording shows as "ቪዲዮውን ይመልከቱ" after the start. Adding a live link to a program that has not ended brings up the "ይነገር?" banner, so subscribers can be told.
- **Galleries** ("ፎቶዎች", on a program's admin page, from its start): choose several jpg, png or webp photos (up to 10 MB each); they upload one after the other. Each is turned upright, stripped of its metadata (including location), resized to at most 1600 px plus a thumbnail, and saved as WebP in `UPLOAD_DIR/gallery/<slug>/`. Add a caption, reorder with ↑ ↓, or delete (the files go too). Photos are **public at once**: the form reminds admins to ask permission first, above all for photos of children. The program page shows the gallery with a full-screen viewer; once the program is over, its stop on the map gets a camera badge and the popup a strip of thumbnails. Up to 200 photos per program. Gallery changes by one admin within ten minutes are merged into one line of the program's history.
- If two admins edit the same program at once, the second "አስቀምጥ" is refused with a message to reload, so nobody silently overwrites the other.
- After saving an upcoming program whose date, time, time confirmation, venue or "በካርታው ላይ ይታይ" changed, a banner asks "ይህ ለውጥ ለ N ተመዝጋቢዎች ይነገር?" with a prefilled message describing the change (time confirmed, venue changed, date moved, program cancelled…). "ቅድመ እይታና ላክ" opens the message page with it, where it can still be edited, previewed and confirmed; "ተወው" dismisses it. **Nothing is ever sent automatically.** Admins without "መልእክት መላክ" see the text and are told to ask someone who has it.

**Adding an admin** (owners, on the dashboard; no server access needed):

1. The new admin sends `/start` to the real bot, so they are on the subscriber list and the bot may message them.
2. An owner opens "አስተዳዳሪዎች", searches their name or @username under "አስተዳዳሪ ጨምር" and presses "አስተዳዳሪ አድርግ" (or presses the same button on their page under "ተመዝጋቢዎች").
3. The owner ticks the permissions they need and presses "ፈቃዶቹን አስቀምጥ". New admins can edit programs, nothing else.
4. They send `/admin` to the bot.

**Changing or removing an admin:** on "አስተዳዳሪዎች", change the ticks and "ፈቃዶቹን አስቀምጥ", or "አስወግድ…" → "አዎ፣ አስወግድ". It applies at once: their next page load, save or upload is refused even with a sign-in that has not expired, an unused sign-in link stops working, and `/admin` in the bot gives them the normal help reply. They stay a subscriber. Every change is in the list at the bottom of the page.

**Owners** are changed only in `.env`: edit `ADMIN_CHAT_IDS`, then `pm2 restart temro80-web temro80-bot`. Keep at least one. To sign **everyone** out at once (e.g. a phone was lost), also put a new `ADMIN_SESSION_SECRET` in `.env` (`openssl rand -base64 48`) before the restart.

**Subscribers** ("ተመዝጋቢዎች", every admin): search by name or @username; each person shows their first name, @username, the Ethiopian date they joined, active or stopped, "ለሁሉም መርሐግብሮች" or the programs they chose, and how many reminders they received. Telegram ids are shown to owners only. There is no export or download, on purpose. The bot's welcome tells people what is kept and why, and `/forget` (with a confirm button) deletes them and everything about them: subscriptions, reminder log, message deliveries, «እገኛለሁ» and inbox messages. A message that was addressed to them alone stays in the history as "ለአንድ ሰው (መረጃውን አጥፍቷል)"; audit entries never name the recipient of a one-person message.

**Messages** ("መልእክቶች", owners and admins with "መልእክት መላክ"):

- "+ አዲስ መልእክት ጻፍ": choose the audience (every active subscriber, or the subscribers of one program, which includes those subscribed to all programs; "ለዚህ ሰው መልእክት ላክ" on a subscriber's page sends to that one person), write plain text (at most 1000 characters; no formatting, it is sent exactly as typed), optionally add a button to a program page or the map, check the preview (exactly as Telegram shows it, under the fixed header "📢 የተምሮ ማስተማር 80ኛ ዓመት በዓል ኮሚቴ") and the number of recipients, then "ቀጥል" and "አዎ፣ ላክ". A third message to the same audience within seven days gets a warning (it is not blocked).
- The web app only queues it. The bot checks the queue every 30 seconds and sends it with the same rules as reminders: exactly once per person, retried after a temporary error, and anyone who blocked the bot is marked stopped. Stopped subscribers never get messages. **Nothing is sent from 21:00 to 07:00 Addis**: a message queued in the evening goes out at 07:00, and one still sending at 21:00 continues at 07:00.
- The history lists each message with who sent it, when, the audience, and delivered / failed / blocked counts. A message still "በመጠባበቅ ላይ" can be cancelled ("ሰርዝ"); once sending has started it cannot. Owners (and admins with "ማጠቃለያ በቴሌግራም") get one line in Telegram when a message is done.
- Buttons need the public https address (`WEBAPP_URL`); on a local test server messages go out without them.

**Inbox** ("ገቢ መልእክቶች", owners and admins with "መልእክት መላክ"), **off by default**:

- Only an owner turns it on or off ("ከተመዝጋቢዎች መልእክት ተቀበል"). While it is off, the bot answers any text with its list of commands, as before.
- While it is on, ordinary text sent to the bot (not commands, photos or stickers) is saved and the sender gets "መልእክትዎ ለኮሚቴው ደርሷል፤ እናመሰግናለን።". At most 20 messages per person per day and 4000 characters each.
- The page lists unanswered messages first, each with the sender (linked to their subscriber page) and the text. "መልስ ጻፍ" queues a reply (at most 1000 characters), which also marks the message done; the bot sends it as a reply to their message within a minute, never between 21:00 and 07:00 Addis. "✓ እንደተጠናቀቀ ምልክት አድርግ" closes a message without replying.
- Messages and their replies are deleted after **90 days**, and at once when the sender uses `/forget`. The page's history says who replied to which message number and who turned the inbox on or off, never the sender's name or words.

### Changing the schedule

All of it on the admin page, never with the seed and never by deleting rows. Each change reaches the map, the bot and the reminders at once, and is in the program's change log.

- **Move a date:** open the program, change "ቀን" (and "የመጨረሻ ቀን" if it has one), "አስቀምጥ". Its stop number and place on the route follow the new date. Reminders not yet sent go out on the new schedule; reminders already sent are not sent again (the form warns when some went out).
- **Cancel a program:** open it, untick "በካርታው ላይ ይታይ", "አስቀምጥ". It disappears from the map, the bot's list and `/my`, and no further reminders go out for it. Its subscribers are told only if you send the message the banner offers after saving. Never delete it: that would also delete its subscriptions and reminder log. Ticking the box again brings it back.
- **Add a program:** "+ አዲስ መርሐግብር ጨምር" on `/admin`. The "የአድራሻ ስም" is the program's address (`/events/<name>`) and the bot's link: Latin lowercase letters, digits and hyphens (e.g. `timket-exhibition`). It must be unused and **cannot be changed later**, so check it before saving. Fill in only what the committee confirmed; leave "ሰዓቱ ተረጋግጧል" unticked until the time is confirmed (the countdown then uses the 09:30 placeholder and the pages say "ሰዓቱ በቅርቡ ይገለጻል"). A speaker photo can be added after saving, on the program's page. Everyone subscribed to "all programs" gets its reminders automatically.
- **A program of several days:** set "የመጨረሻ ቀን" to its last day (at most two weeks after the first). It shows as e.g. "ሰኞ ጥር ፲ እና ማክሰኞ ጥር ፲፩" ("ጥር ፲–፲፩" where space is tight), counts as happening now from its start until the end of its last day, and the countdown and every reminder count to the **first** day. Leave it empty for a one-day program.

### Fallback: Prisma Studio over an SSH tunnel

For anything the admin page cannot do. Use Prisma Studio **on your own computer**, connected to the server's database through an SSH tunnel. The database port is never opened to the internet, and nothing extra runs on the server.

**1. Open the tunnel** (Git Bash on your computer; leave this window open):

```bash
ssh -N -L 5544:127.0.0.1:5433 root@<SERVER_IP>
```

Local port 5544 points at the server's database. It is chosen so it cannot be confused with your local dev database.

**2. Start Studio against it** (a second Git Bash window, in your project folder):

```bash
DATABASE_URL="postgresql://temro:<the POSTGRES_PASSWORD from the server .env>@127.0.0.1:5544/temro80" npx prisma studio --port 5556
```

The `DATABASE_URL` given on the command line takes priority over your local `.env`. **Check you are on the server's database**: the Subscriber table holds real people, not just you.

**3. Edit the `Event` table.** Rules:

- `startsAt` is shown in **UTC**. Addis time is UTC+3, so 09:30 Addis is `06:30` UTC on the same day. `endDate` is a plain date (the last day of a program of several days), or empty. The `order` column is no longer used: stop numbers follow the dates.
- When you confirm a time, also set `startTimeConfirmed` to true and `timeLabel` to the Ethiopian-clock wording (e.g. `ከጠዋቱ 3:30 ጀምሮ`).
- Use the committee's spelling (መርሐግብር, እሑድ, ኅዳር, ኹላችኹም, አባ ኃይለ ገብርኤል). Never fill in speakers, topics or venues that are not confirmed.
- Changing a date moves the reminders that are not yet sent. Reminders already sent are not sent again.
- **Never delete an Event row.** That also deletes its subscriptions and reminder logs. To hide a program, set `published` to false.
- Do not edit `ReminderLog`; it is what stops a reminder from being sent twice.

Click "Save changes".

**4. Check the map:** open https://80th.temro.org and wait a minute. Edits made here (not on the admin page) reach the map within 60 seconds: the first reload after that triggers the refresh, and the next reload shows it. Edits here are **not** in the admin page's change log. The bot reads the database directly, so `/my` and the next reminders use the change at once.

**5. Close everything:** Ctrl+C in both windows.

---

## Changing the domain later

The domain is in several places. When it changes (from `OLD` to `NEW`), update all of them, in this order:

1. **DNS:** add the record for `NEW` pointing to `<SERVER_IP>`, DNS only (grey cloud).
2. **Certificate for `NEW`:** `certbot certonly --nginx -d NEW -m <email> --agree-tos --no-eff-email --deploy-hook "systemctl reload nginx"`. While the Nginx file has no block for `NEW` yet, first add `NEW` to the `server_name` of the port-80 block and reload.
3. **Nginx:** in `/etc/nginx/sites-available/temro80.conf`, change `server_name` (both server blocks) and the two certificate paths to `NEW`. Then `nginx -t && systemctl reload nginx`.
4. **`.env`:** `WEBAPP_URL=https://NEW/`.
5. **Rebuild and reload:** `cd ~/temro80 && FORCE=1 bash deploy/update.sh`. It builds and runs `pm2 reload` for both apps; the build also puts the new address into the share preview. On restart the bot sets the menu button and "ካርታውን ክፈት" to the new address; check that the bot log shows `open https://NEW/`.
6. **BotFather:** if a menu button or a Mini App link was ever set by hand there (`/mybots` → the bot → Bot Settings → Menu Button, or Configure Mini App), change it to `https://NEW/` or remove it. Then close and reopen the chat on a phone, and check that "ካርታ" opens the new address.
7. **Keep `OLD` working as a redirect** for a few months. Reminders already sent carry "ካርታውን ክፈት" buttons with the old address, and people have shared the old link. Add this block to the Nginx file, using `OLD`'s existing certificate, then `nginx -t` and reload:

   ```nginx
   server {
       listen 443 ssl http2;
       listen [::]:443 ssl http2;
       server_name OLD;
       ssl_certificate     /etc/letsencrypt/live/OLD/fullchain.pem;
       ssl_certificate_key /etc/letsencrypt/live/OLD/privkey.pem;
       return 301 https://NEW$request_uri;
   }
   ```

   Also add `OLD` to the `server_name` of the port-80 block. When `OLD` is finally retired: remove its block and DNS record, then `certbot delete --cert-name OLD`.
8. **Check:** `curl -s https://NEW/api/health`, the map on a phone, and the "ካርታ" button in the bot.

## Troubleshooting

**The bot logs "409 Conflict" and stops.** Two processes are polling with the same token, and Telegram allows one. Almost always, the real token is in a local `.env` and someone ran `npm run bot:dev` with it.

- Locally, use only the dev bot.
- On the server, `pm2 status` must show exactly one `temro80-bot`.
- If the token leaked, revoke it: BotFather → `/mybots` → the bot → API Token → Revoke. Then put the new token in the server `.env` and run `pm2 restart temro80-bot`.

**The bot is "stopped" or "errored" in `pm2 status`.** Look at `pm2 logs temro80-bot --lines 50 --nostream`.

- **Exit code 78:** a setting is wrong (missing or rejected token, or the dev bot in production). PM2 does not restart on 78 on purpose: fix `.env`, then `pm2 restart temro80-bot`.
- **Crashed 10 times in a row:** PM2 gives up. Fix the cause, then `pm2 reset temro80-bot && pm2 restart temro80-bot`.

**502 Bad Gateway** (Nginx's error page). Nginx is up but the web app is not answering on 127.0.0.1:3080.

- `pm2 status`: is `temro80-web` online?
- `curl -s http://127.0.0.1:3080/api/health`
- `pm2 logs temro80-web --lines 50 --nostream`. "Could not find a production build" means `~/temro80-releases/current` does not point at a finished release: `ls -l ~/temro80-releases`, then `cd ~/temro80 && FORCE=1 bash deploy/update.sh`.
- `tail -n 20 /var/log/nginx/temro80.error.log`
- **Nginx is down for every site:** run `nginx -t`. If it blames our file, remove our link (`rm /etc/nginx/sites-enabled/temro80.conf`), `nginx -t` again, then `systemctl reload nginx` (or `systemctl start nginx` if it had stopped), and fix our file before putting the link back.

**Certificate errors.**

- `certbot certificates --cert-name 80th.temro.org` shows the expiry date.
- `certbot renew --dry-run --cert-name 80th.temro.org` shows why a renewal would fail. Usual causes: port 80 blocked (ufw or the Hostinger panel firewall), the DNS record no longer pointing at this server, or the record switched to Cloudflare's proxy.
- After fixing it: `certbot renew --cert-name 80th.temro.org`, then `nginx -t && systemctl reload nginx`.

**`/api/health` says `"bot":"down"` (HTTP 503).** The bot has not written its heartbeat for three minutes.

- `pm2 status temro80-bot`, then `pm2 logs temro80-bot --lines 50 --nostream`. Usual causes: a `409` (another process polls with the same token), a wrong `TELEGRAM_BOT_TOKEN`, or the database down (then `"db"` is down too).
- `pm2 restart temro80-bot`; within a minute the health check says `"bot":"up"`.

**`/api/health` says `"db":"down"` (HTTP 503).**

- `docker ps --filter name=temro80-db` and `docker logs temro80-db --tail 50`
- Start it with `docker compose -f deploy/docker-compose.prod.yml --env-file .env up -d --wait`.
- Check that `DATABASE_URL` in `.env` has the same password and port as `POSTGRES_PASSWORD` and `DB_PORT`.

**The database was down during a build.** The build output has `[events] Database unreachable, using reference/events.json`, and the map shows the `events.json` data until its first refresh. Start the database, then `cd ~/temro80 && FORCE=1 bash deploy/update.sh`.

**Reminders at the wrong time, or not at all.**

- `timedatectl` must say `System clock synchronized: yes`; turn it on with `timedatectl set-ntp true`.
- The app always schedules in Africa/Addis_Ababa, whatever the server's time zone.
- `cd ~/temro80-releases/current && bash deploy/node24.sh npm run reminders:preview` shows what is due now and the next send times.
- The bot log has a `Reminder run (...)` line every 30 minutes from 09:00 to 21:00 Addis.

**Admin sign-in fails.**

- The sign-in page says the admin page is not set up: `ADMIN_SESSION_SECRET` is missing or shorter than 32 characters. Fix `.env`, then `pm2 restart temro80-web`.
- The bot answers `/admin` with "የአስተዳዳሪ ገጹ ገና አልተዘጋጀም።": `WEBAPP_URL` is empty. Set it, then `pm2 restart temro80-bot`.
- `/admin` gives someone the normal help reply: they are neither an owner (`ADMIN_CHAT_IDS`, which needs `pm2 restart temro80-web temro80-bot` after a change) nor on "አስተዳዳሪዎች".
- An admin is sent back to the program list with "ያንን ገጽ ለመክፈት ፈቃድ የለዎትም": they lack the permission for that page; an owner can give it on "አስተዳዳሪዎች".
- The link says it expired or was used: send `/admin` again for a new one.

**A committee message does not go out.** On "መልእክቶች", "በመጠባበቅ ላይ" for more than a minute between 07:00 and 21:00 means the bot is not sending: check `/api/health` and the bot log (`Broadcast #…` lines). Outside those hours it waits on purpose. Counts under "አልተሳካም" are in the log with the reason.

**Photo upload fails.** The page shows the reason. If `pm2 logs temro80-web` shows `EACCES`, the app cannot write to `UPLOAD_DIR`: check that the folder exists and belongs to root (`ls -ld /srv/temro80/uploads`, step 3). A photo that uploads but does not show on the map (404 at `/uploads/...`) means the Nginx `alias` does not match `UPLOAD_DIR`, or Nginx cannot read the folder (`sudo -u www-data ls /srv/temro80/uploads/speakers`).

**An update stops with an error.** Nothing changed on the live site: the script removes the unfinished release and `current` still points at the old one. Read the error (often `npm ci` without network, or the build), fix the cause, and run `bash deploy/update.sh` again. A full disk shows up as `ENOSPC`: check `df -h ~`, and remove release folders that are neither `current` nor the one before it with `git -C ~/temro80 worktree remove --force ~/temro80-releases/<folder>`.

**`deploy/update.sh` or `deploy/node24.sh` says "Node 24 is not active" or "TEMRO_NODE is ...".** Check what is installed with `ls ~/.nvm/versions/node`, and that `TEMRO_NODE` in `~/temro80/.env` is the full path of one of them (`.../v24.x.y/bin/node`). **Never fix it by changing the nvm default or `/usr/bin/node`**: the other apps run on them. If Node 24 is missing altogether, ask the developer before installing it (`nvm install 24`, never with `nvm alias default`).

**`pm2 reload` or `pm2 start` says `[temro80] ...`.** The PM2 settings (`deploy/ecosystem.config.cjs`) refuse to start our apps without Node 24, so nothing was started or reloaded; the message says what is wrong. Fix `TEMRO_NODE` as above, then `bash deploy/update.sh`.

**`pm2 describe temro80-web` shows another interpreter than Node 24.** Our apps were started some other way than `deploy/update.sh`. Run `pm2 delete temro80-web temro80-bot` (by name, never `all`), then `FORCE=1 bash deploy/update.sh`, then check again.

**The site does not come back after a reboot.** PM2 restores the list saved with `pm2 save`. If our apps are missing from `pm2 ls` after the reboot, they were not saved: `cd ~/temro80 && FORCE=1 bash deploy/update.sh` starts them and saves the list. Check `systemctl status pm2-root` too. Do not run `pm2 startup`, `pm2 unstartup` or `pm2 resurrect` on this shared server; ask the person responsible for it if PM2 itself does not start.
