# Deploying Temro 80 to the VPS

This runbook takes the project from an empty Hostinger VPS (Ubuntu) to a live site and bot. Run the commands one at a time over SSH, in this order. Each step says what you should see.

```
visitor ─▶ path (A): Cloudflare (proxied, SSL Full (strict)) ─▶ Nginx :443 with the Cloudflare origin certificate
           path (B): straight to Nginx :443 with a Let's Encrypt certificate (DNS only, e.g. 80th.temro.org)
              │  http
              ▼
          PM2 "temro80-web": next start on 127.0.0.1:3080
          PM2 "temro80-bot": Telegram long polling + reminder scheduler (one process only)
              │
              ▼
          Postgres 16 in Docker on 127.0.0.1:5433 (deploy/docker-compose.prod.yml)
          + daily backup by cron (deploy/backup-db.sh)
```

**Placeholders.** Wherever you see these, put the real value:

| Placeholder | What it is | Where |
| --- | --- | --- |
| `DOMAIN` | The site's domain. Planned: `80th.temro.org` (path B in step 10) | `.env` (`WEBAPP_URL`), `/etc/nginx/sites-available/temro80.conf` (the `sed` commands in step 10 replace it), the certificate (path A: file names; path B: `certbot -d`), the DNS record, the checks below |
| `<SERVER_IP>` | The VPS's public IPv4 address (Hostinger panel) | SSH commands, the DNS record |
| `<user>` | Your Linux user on the server (not root) | SSH commands |
| `CHANGE_ME` (5×) | Database password (twice), real bot token, real bot username, admin chat ids | `.env` (step 4) |
| `<email>` | Your email for Let's Encrypt expiry notices (path B only) | The `certbot` command, step 10 B4 |
| `<real_bot>` | The real bot's username, without `@` | Same as `NEXT_PUBLIC_BOT_USERNAME`; used in the checks below |

---

## 1. Before you start

You need:

- SSH access to the VPS as a user with `sudo` (not root). If you only have root, create a user first: `adduser <user> && usermod -aG sudo <user>`, then log in as that user.
- **The real bot.** In Telegram, open [@BotFather](https://t.me/BotFather), send `/newbot`, and pick a username that does **not** end in `dev_bot` (the bot refuses to start in production with such a username). Keep the token it gives you secret; only the server will have it.
- Your Telegram chat id for the admin summaries: send `/start` to [@userinfobot](https://t.me/userinfobot).
- Access to the domain's DNS settings (Cloudflare, or wherever the domain is managed).
- Read access to the GitHub repository from the server (step 3).

## 2. Server preparation

Log in:

```bash
ssh <user>@<SERVER_IP>
```

**System packages:**

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl nginx ufw
```

**Clock.** Reminders are sent by the clock, so it must be right:

```bash
timedatectl
```

You should see `System clock synchronized: yes`. If not: `sudo timedatectl set-ntp true`. The server's time zone does not matter to the app (it always uses Africa/Addis_Ababa), but it sets the time of the backup cron job. To keep things simple you can set it to Addis: `sudo timedatectl set-timezone Africa/Addis_Ababa`.

**Docker** (skip if `docker --version` already works):

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
exit
```

Log in again (the group change needs a new login), then check: `docker run --rm hello-world`.

**Node 24 with nvm.** Check the latest nvm version at https://github.com/nvm-sh/nvm (v0.40.3 below):

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.3/install.sh | bash
source ~/.bashrc
nvm install 24
nvm alias default 24
node -v        # v24.x
```

**PM2 and log rotation:**

```bash
npm install -g pm2
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 14
pm2 set pm2-logrotate:compress true
```

**Firewall.** Only SSH (22), http (80) and https (443) may be open:

```bash
sudo ufw status verbose
```

If it says `inactive`, or other ports are allowed:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw enable
sudo ufw status verbose     # 22, 80, 443 only (v4 and v6)
```

Allow OpenSSH **before** `ufw enable`, or you lock yourself out. Hostinger also has a firewall in its panel; if it is in use, it must allow the same three ports.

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

All commands from here on run in `~/temro80`.

## 4. Settings (.env)

```bash
cp deploy/.env.production.example .env
chmod 600 .env
openssl rand -hex 24      # copy this: it is the database password
nano .env
```

Fill in every `CHANGE_ME` and `DOMAIN` (each line has a comment):

- `POSTGRES_PASSWORD`: the password you just generated.
- `DATABASE_URL`: the same password in place of `CHANGE_ME`.
- `TELEGRAM_BOT_TOKEN`: the real bot's token.
- `NEXT_PUBLIC_BOT_USERNAME`: the real bot's username, without `@`.
- `WEBAPP_URL`: `https://DOMAIN/`.
- `ADMIN_CHAT_IDS`: your chat id, plus any other admins' ids, comma-separated.

Save with Ctrl+O, Enter, then Ctrl+X.

The file is `.env`, not `.env.production`. Next.js, the bot, the Prisma CLI and docker compose all read `.env`, so one file serves them all.

## 5. Start Postgres

```bash
docker compose -f deploy/docker-compose.prod.yml --env-file .env up -d --wait
docker ps --filter name=temro80-db      # STATUS: Up ... (healthy)
sudo ss -tlnp | grep 5433               # 127.0.0.1:5433 only, never 0.0.0.0
```

The data lives in the Docker volume `temro80_pgdata`. It survives restarts and `docker compose down`; only `down -v` deletes it. Never run that.

## 6. Install and create the tables

```bash
npm ci --include=dev
npx prisma migrate deploy
```

`--include=dev` is needed: the build, the Prisma CLI and `tsx` (which runs the bot) are dev dependencies. `migrate deploy` should end with "All migrations have been successfully applied."

## 7. Load the programs: ONCE, and never again

```bash
npm run db:seed
```

> ### ⚠️ Run the seed exactly once, now, on the empty database. Never again in production.
>
> The seed copies `reference/events.json` into the database, and it **overwrites** titles, dates, times, venues and speakers of programs that already exist. Once the committee starts editing programs in the database (with Prisma Studio now, the admin page later), the database is the only true copy. Running the seed again would silently undo their edits. Reminders would then go out with the old dates and details to every subscriber.
>
> `deploy/update.sh` never runs it. If a new program ever has to come from `events.json`, ask the developer; do not run `npm run db:seed` on the server.

## 8. Build

```bash
npm run build
```

**The database must be up during the build.** The map page is prerendered from the database. If the build cannot reach it, it quietly uses `reference/events.json` instead, and you will see `[events] Database unreachable, using reference/events.json` in the build output. If that line appears, start the database and build again.

The route list at the end shows `/` and `ƒ /api/health`.

## 9. Start with PM2

```bash
pm2 start deploy/ecosystem.config.cjs
pm2 status                                  # temro80-web and temro80-bot: online
curl -s http://127.0.0.1:3080/api/health    # {"ok":true,"db":"up","time":"..."}
pm2 logs temro80-bot --lines 30 --nostream
```

The bot log should show `Database OK: 14 published programs.`, `Signed in as @<real_bot>.`, `Menu button and "ካርታውን ክፈት" open https://DOMAIN/` and `Polling for updates.` If it shows `Refusing to start ... dev bot`, the token in `.env` belongs to the dev bot. Fix `.env`, then `pm2 restart temro80-bot`.

Start on boot:

```bash
pm2 save
pm2 startup
```

`pm2 startup` prints a `sudo env PATH=... pm2 startup systemd ...` line. Copy that line, run it, then `pm2 save` again.

If you ever upgrade Node with nvm, run `pm2 unstartup`, then `pm2 startup` again (the path changes).

## 10. HTTPS: path (A) or path (B)

Pick the path that matches the domain's DNS record, and follow only that one:

- **Path (A), Cloudflare proxied** (orange cloud): Cloudflare serves the site to visitors, and a Cloudflare origin certificate secures the hop to this server. Nginx file: `deploy/nginx/temro80.conf`.
- **Path (B), Let's Encrypt:** for a record that is "DNS only" (grey cloud) or a domain that is not on Cloudflare at all. Visitors connect to this server directly with a free Let's Encrypt certificate, renewed automatically by certbot. Nginx file: `deploy/nginx/temro80-letsencrypt.conf`.

**80th.temro.org will use path (B).**

Both paths end with the same check from your own computer: `curl -s https://DOMAIN/api/health` gives `{"ok":true,"db":"up",...}`.

### Path (A): Cloudflare proxied

**A1. Origin certificate.** In the Cloudflare dashboard for the domain:

1. **SSL/TLS → Origin Server → Create Certificate.** Choose "Generate private key and CSR with Cloudflare", key type RSA (2048), hostnames `DOMAIN` only, validity 15 years, format PEM.
2. Save both texts on the server. The private key is shown **only once**.

```bash
sudo mkdir -p /etc/ssl/cloudflare
sudo nano /etc/ssl/cloudflare/DOMAIN.pem      # paste "Origin Certificate", save
sudo nano /etc/ssl/cloudflare/DOMAIN.key      # paste "Private Key", save
sudo chmod 600 /etc/ssl/cloudflare/DOMAIN.key
```

**A2. Nginx:**

```bash
sudo cp deploy/nginx/temro80.conf /etc/nginx/sites-available/temro80.conf
sudo sed -i 's/DOMAIN/your.real.domain/g' /etc/nginx/sites-available/temro80.conf   # your domain here
grep -n "server_name\|ssl_certificate" /etc/nginx/sites-available/temro80.conf      # check: no "DOMAIN" left
sudo ln -s /etc/nginx/sites-available/temro80.conf /etc/nginx/sites-enabled/temro80.conf
sudo nginx -t
sudo systemctl reload nginx
```

`nginx -t` must say "syntax is ok" and "test is successful". On Nginx 1.25.1 and later it may warn that `listen ... http2` is deprecated; that is harmless.

Test it on the server itself, before DNS:

```bash
curl -sk --resolve DOMAIN:443:127.0.0.1 https://DOMAIN/api/health     # {"ok":true,...}
```

**A3. DNS record and SSL mode** (Cloudflare dashboard):

1. **DNS → Records → Add record:** type `A`, name `@` (or the subdomain part, e.g. `temro80`), IPv4 `<SERVER_IP>`, proxy status **Proxied** (orange cloud). If the VPS has IPv6, add an `AAAA` record the same way.
2. **SSL/TLS → Overview:** set the mode to **Full (strict)**.
   The mode applies to the whole domain. If other sites on the same domain need another mode, leave the global one alone. Instead add **Rules → Configuration Rules** for hostname equals `DOMAIN`, with SSL set to Full (strict).
3. **SSL/TLS → Edge Certificates:** "Always Use HTTPS" on, "Minimum TLS Version" 1.2.
4. **Speed → Optimization:** make sure **Rocket Loader is off** (it rewrites scripts and breaks the map).
5. Do not add a "Cache Everything" rule for the site. The page already tells Cloudflare how long to cache.

After a minute or two, run the check from your own computer.

### Path (B): Let's Encrypt (DNS only, or not on Cloudflare)

**B1. DNS record.** Where the domain's DNS is managed, add an `A` record for `DOMAIN` (e.g. name `80th` in the `temro.org` zone) pointing to `<SERVER_IP>`. On Cloudflare, set its proxy status to **DNS only** (grey cloud). Add an `AAAA` record only if the VPS has IPv6. Wait until it resolves to the server:

```bash
sudo apt install -y dnsutils     # for dig, if missing
dig +short DOMAIN                # must print <SERVER_IP>; if empty or different, wait a few minutes
```

Let's Encrypt checks the domain over port 80, so 80 must stay open (the firewall in step 2 allows it).

**B2. Install certbot with the Nginx plugin:**

```bash
sudo apt install -y certbot python3-certbot-nginx
```

**B3. A temporary http-only site**, so the plugin finds `DOMAIN` in Nginx:

```bash
sudo tee /etc/nginx/sites-available/temro80.conf > /dev/null <<'NGINX'
server {
    listen 80;
    listen [::]:80;
    server_name DOMAIN;
    location / { return 404; }
}
NGINX
sudo sed -i 's/DOMAIN/your.real.domain/g' /etc/nginx/sites-available/temro80.conf   # your domain here
sudo ln -s /etc/nginx/sites-available/temro80.conf /etc/nginx/sites-enabled/temro80.conf
sudo nginx -t && sudo systemctl reload nginx
```

**B4. Get the certificate:**

```bash
sudo certbot certonly --nginx -d DOMAIN -m <email> --agree-tos --no-eff-email \
  --deploy-hook "systemctl reload nginx"
```

It should end with "Successfully received certificate", saved at `/etc/letsencrypt/live/DOMAIN/fullchain.pem` and `privkey.pem`. Let's Encrypt sends expiry warnings to `<email>`.

`certonly` only gets the certificate; it does not touch the Nginx files. The `--deploy-hook` makes certbot reload Nginx after every renewal, so the new certificate is used.

**B5. The real site.** This replaces the temporary one:

```bash
sudo cp deploy/nginx/temro80-letsencrypt.conf /etc/nginx/sites-available/temro80.conf
sudo sed -i 's/DOMAIN/your.real.domain/g' /etc/nginx/sites-available/temro80.conf   # your domain here
grep -n "server_name\|ssl_certificate" /etc/nginx/sites-available/temro80.conf      # check: no "DOMAIN" left
sudo nginx -t
sudo systemctl reload nginx
```

**B6. Automatic renewal.** Certificates last 90 days. The certbot package installs a systemd timer that renews them about 30 days before expiry. Check the timer and do a test run:

```bash
systemctl list-timers | grep certbot      # certbot.timer, with the next run time
sudo certbot renew --dry-run              # must end with "Congratulations, all simulated renewals succeeded"
sudo certbot certificates                 # DOMAIN, expiry date, "VALID: .. days"
```

Run `sudo certbot renew --dry-run` again whenever you change the Nginx file or the firewall.

If you later turn on Cloudflare's proxy (orange cloud) for this record, the Let's Encrypt certificate also satisfies **Full (strict)**. In that case, also copy the "Real client IPs from Cloudflare" lines from `temro80.conf` into the 443 server block.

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

**Menu button.** On a phone, open the real bot. The button at the bottom left of the message field says "ካርታ". Tap it: the map must open inside Telegram. If the button is missing, check that `WEBAPP_URL` is `https://DOMAIN/`, then `pm2 restart temro80-bot`. You may also need to close and reopen the chat.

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

Check it with `crontab -l`. Backups older than 14 days are deleted automatically. They sit on the same server, so now and then copy one somewhere else, e.g. from your computer: `scp <user>@<SERVER_IP>:backups/temro80/temro80-*.sql.gz .`.

## 13. Verification checklist

- [ ] `curl -s https://DOMAIN/api/health` from your computer gives `{"ok":true,"db":"up",...}`.
- [ ] Path (A): `curl -sI https://DOMAIN/ | grep -i -E "^server|cf-ray|strict-transport"` shows `server: cloudflare`, a `cf-ray` and the HSTS header.
- [ ] Path (B): `echo | openssl s_client -connect DOMAIN:443 -servername DOMAIN 2>/dev/null | openssl x509 -noout -issuer -enddate` shows a Let's Encrypt issuer and an end date about 90 days ahead, and `sudo certbot renew --dry-run` succeeds.
- [ ] **The map on a phone**, on mobile data and on Wi-Fi: the "you are here" dot sits at today's date, the countdown ticks, and pins open their cards. "አስታውሰኝ" → "በቴሌግራም ይመዝገቡ" opens **the real bot**, not the dev bot. There is no demo date slider at the bottom of the sheet.
- [ ] **The real bot:** `/start` shows the welcome; "ሁሉንም መርሐግብሮች አስታውሰኝ" confirms with the next three reminders; `/my` lists the programs. The "ካርታ" menu button opens the map inside Telegram.
- [ ] **Next send time:** `npm run reminders:preview` on the server. On a day with no sends, it lists the next three send times. Preview one of them, e.g. `npm run reminders:preview -- --at "2026-12-13T09:00:00+03:00"`: your own subscription from the previous check should be in the list.
- [ ] **Test message:** `npm run reminders:test -- --event yaredawi-zema --offset 7` sends one reminder to the admin chats only, and writes no log. Each admin must have pressed START in the real bot.
- [ ] **Admin summary:** after the next real send time (09:00 or 18:00 Addis), each admin gets one line starting with "📬 ማሳሰቢያዎች". It only arrives when something was sent, skipped or failed.
- [ ] **Logs:** `pm2 logs temro80-bot --lines 50 --nostream` shows `Reminder schedule (Africa/Addis_Ababa)`, `Polling for updates.`, and no `409` or `ERROR`. `pm2 status` shows both apps online with few restarts (↺).
- [ ] **Graceful restart:** `pm2 restart temro80-bot`. The log shows `SIGINT received, shutting down.`, then `Stopped.`, then a fresh start.
- [ ] **Reboot** (before announcing the site): `sudo reboot`. After a minute, log in: `pm2 status` shows both online, `docker ps` shows the database, and the site answers.
- [ ] The backup cron job is installed (`crontab -l`).

---

## Updating

When the developer has pushed a new version to `main`:

```bash
cd ~/temro80
bash deploy/update.sh
```

It runs these steps in order:

1. Checks that `.env` exists, that nobody edited tracked files on the server, and that the database is healthy.
2. Fast-forwards to the latest `main`.
3. Runs `npm ci` only if `package-lock.json` changed.
4. Generates the Prisma client.
5. **Backs up the database.**
6. Applies migrations.
7. Builds.
8. Runs `pm2 reload` and `pm2 save`.
9. Checks `/api/health`, and appends a line to `~/logs/temro80/deploys.log`.

It **never runs the seed**.

Pick a quiet time. While `next build` runs (a minute or two), the map may show errors. Avoid roughly 08:45–09:30 and 17:45–18:30 Addis time, when reminders go out. The bot itself waits for a reminder run in progress (up to 30 seconds) before it restarts, so no reminder is lost.

`FORCE=1 bash deploy/update.sh` rebuilds and reloads even when there is nothing new. Use it, for example, after changing `NEXT_PUBLIC_BOT_USERNAME`, which is baked in at build time.

Changed only `.env` (e.g. `ADMIN_CHAT_IDS`)? `pm2 restart temro80-bot` is enough for bot settings. `NEXT_PUBLIC_*` values need a rebuild (`FORCE=1`).

## Rollback

If an update breaks something, go back to the commit that worked:

```bash
cat ~/logs/temro80/deploys.log       # e.g. "2027-01-10T22:05:12+03:00 1a2b3c4 -> 5d6e7f8 ok"
bash deploy/update.sh 1a2b3c4        # the "before" commit of the bad update
```

That checks out the old commit, builds it and reloads. The server then stays on that commit (a "detached HEAD"). Once the developer has pushed a fix, a plain `bash deploy/update.sh` returns to `main`.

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

## Editing programs before the admin page exists

Use Prisma Studio **on your own computer**, connected to the server's database through an SSH tunnel. The database port is never opened to the internet, and nothing extra runs on the server.

**1. Open the tunnel** (Git Bash on your computer; leave this window open):

```bash
ssh -N -L 5544:127.0.0.1:5433 <user>@<SERVER_IP>
```

Local port 5544 points at the server's database. It is chosen so it cannot be confused with your local dev database.

**2. Start Studio against it** (a second Git Bash window, in your project folder):

```bash
DATABASE_URL="postgresql://temro:<the POSTGRES_PASSWORD from the server .env>@127.0.0.1:5544/temro80" npx prisma studio --port 5556
```

The `DATABASE_URL` given on the command line takes priority over your local `.env`. **Check you are on the server's database**: the Subscriber table holds real people, not just you.

**3. Edit the `Event` table.** Rules:

- `startsAt` is shown in **UTC**. Addis time is UTC+3, so 09:30 Addis is `06:30` UTC on the same day. Every program is on a **Sunday**.
- When you confirm a time, also set `startTimeConfirmed` to true and `timeLabel` to the Ethiopian-clock wording (e.g. `ከጠዋቱ 3:30 ጀምሮ`).
- Use the committee's spelling (መርሐግብር, እሑድ, ኅዳር, ኹላችኹም, አባ ኃይለ ገብርኤል). Never fill in speakers, topics or venues that are not confirmed.
- Changing a date moves the reminders that are not yet sent. Reminders already sent are not sent again.
- **Never delete an Event row.** That also deletes its subscriptions and reminder logs. To hide a program, set `published` to false.
- Do not edit `ReminderLog`; it is what stops a reminder from being sent twice.

Click "Save changes".

**4. Check the map:** open https://DOMAIN and wait a minute. The page refreshes its data every 60 seconds. The first reload after that triggers the refresh, and the next reload shows it. The bot reads the database directly, so `/my` and the next reminders use the change at once.

**5. Close everything:** Ctrl+C in both windows.

---

## Changing the domain later

The domain is in several places. When it changes (from `OLD` to `NEW`), update all of them, in this order:

1. **DNS:** add the record for `NEW` pointing to `<SERVER_IP>`. Path (A): proxied. Path (B): DNS only.
2. **Certificate for `NEW`.**
   - Path (A): create a new Cloudflare origin certificate for `NEW` (step 10 A1), saved as `/etc/ssl/cloudflare/NEW.pem` and `.key`.
   - Path (B): `sudo certbot certonly --nginx -d NEW -m <email> --agree-tos --no-eff-email --deploy-hook "systemctl reload nginx"`. While the Nginx file has no block for `NEW` yet, first add `NEW` to the `server_name` of the port-80 block and reload.
3. **Nginx:** in `/etc/nginx/sites-available/temro80.conf`, change `server_name` (both server blocks) and the two certificate paths to `NEW`. Then `sudo nginx -t && sudo systemctl reload nginx`.
4. **`.env`:** `WEBAPP_URL=https://NEW/`.
5. **Rebuild and reload:** `cd ~/temro80 && FORCE=1 bash deploy/update.sh`. It builds and runs `pm2 reload` for both apps. On restart the bot sets the menu button and "ካርታውን ክፈት" to the new address; check that the bot log shows `open https://NEW/`.
6. **BotFather:** if a menu button or a Mini App link was ever set by hand there (`/mybots` → the bot → Bot Settings → Menu Button, or Configure Mini App), change it to `https://NEW/` or remove it. Then close and reopen the chat on a phone, and check that "ካርታ" opens the new address.
7. **Keep `OLD` working as a redirect** for a few months. Reminders already sent carry "ካርታውን ክፈት" buttons with the old address, and people have shared the old link. Add this block to the Nginx file, using `OLD`'s existing certificate, then `nginx -t` and reload:

   ```nginx
   server {
       listen 443 ssl http2;
       listen [::]:443 ssl http2;
       server_name OLD;
       ssl_certificate     /etc/letsencrypt/live/OLD/fullchain.pem;   # path (A): /etc/ssl/cloudflare/OLD.pem
       ssl_certificate_key /etc/letsencrypt/live/OLD/privkey.pem;     # path (A): /etc/ssl/cloudflare/OLD.key
       return 301 https://NEW$request_uri;
   }
   ```

   Also add `OLD` to the `server_name` of the port-80 block. When `OLD` is finally retired: remove its block and DNS record, then (path B) `sudo certbot delete --cert-name OLD`.
8. **Path (A) only:** if you made a Cloudflare Configuration Rule for `OLD`, make one for `NEW`.
9. **Check:** `curl -s https://NEW/api/health`, the map on a phone, and the "ካርታ" button in the bot.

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
- `pm2 logs temro80-web --lines 50 --nostream`. "Could not find a production build" means: run `npm run build`, then `pm2 restart temro80-web`.
- `sudo tail -n 20 /var/log/nginx/temro80.error.log`

**Cloudflare error pages (path A):**

- **521:** Nginx is down, or the firewall blocks 443 (`sudo systemctl status nginx`, `sudo ufw status`).
- **522:** timeout reaching the server (Hostinger panel firewall?).
- **525/526:** TLS problem. Check the origin certificate paths in the Nginx file, that the certificate covers `DOMAIN`, and that `nginx -t` passes.

**Certificate errors with path (B).**

- `sudo certbot certificates` shows the expiry date.
- `sudo certbot renew --dry-run` shows why a renewal would fail. Usual causes: port 80 blocked (ufw or the Hostinger panel firewall), the DNS record no longer pointing at this server, or the record switched to Cloudflare's proxy.
- After fixing it: `sudo certbot renew`, then `sudo systemctl reload nginx`.

**`/api/health` says `"db":"down"` (HTTP 503).**

- `docker ps --filter name=temro80-db` and `docker logs temro80-db --tail 50`
- Start it with `docker compose -f deploy/docker-compose.prod.yml --env-file .env up -d --wait`.
- Check that `DATABASE_URL` in `.env` has the same password and port as `POSTGRES_PASSWORD` and `DB_PORT`.

**The database was down during a build.** The build output has `[events] Database unreachable, using reference/events.json`, and the map shows the `events.json` data until its first refresh. Start the database, then `FORCE=1 bash deploy/update.sh` (or `npm run build && pm2 reload deploy/ecosystem.config.cjs`).

**Reminders at the wrong time, or not at all.**

- `timedatectl` must say `System clock synchronized: yes`; turn it on with `sudo timedatectl set-ntp true`.
- The app always schedules in Africa/Addis_Ababa, whatever the server's time zone.
- `npm run reminders:preview` shows what is due now and the next send times.
- The bot log has a `Reminder run (...)` line every 30 minutes from 09:00 to 21:00 Addis.

**The site does not come back after a reboot.** `pm2 startup` was not completed (step 9), or Node was upgraded since. Run `pm2 unstartup`, then `pm2 startup`, run the printed `sudo` line, then `pm2 save`.
