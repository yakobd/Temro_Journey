#!/usr/bin/env bash
# Update the server to the latest commit of main, or go back to a given commit, while the
# site keeps running. See DEPLOY.md, "Updating" and "Rollback".
#
#   bash deploy/update.sh            build the latest main as a new release, then switch to it
#   bash deploy/update.sh <commit>   switch to that commit (rollback): instant if its release
#                                    is still on disk, otherwise it is built first
#   FORCE=1 bash deploy/update.sh    build a new release even if the commit is already live
#
# Releases. The live site runs from ~/temro80-releases/current, a symlink to one release
# folder. Each update builds a new release next to it: a git worktree of the commit, with
# its own node_modules and .next build, and a link to the shared ~/temro80/.env. The live
# site keeps serving the old release the whole time. Only when the build has succeeded does
# `current` switch (atomically) and PM2 reload both apps from it: the web app is down for the
# second or two its restart takes, and the bot first finishes a reminder run in progress.
# If anything fails before the switch, the half-built release is removed and nothing changes.
#
# Steps: checks -> fetch -> new release (worktree, npm ci, prisma generate) -> database backup
# -> prisma migrate deploy -> build -> switch `current` -> pm2 reload -> health check -> keep
# the newest releases, remove older ones.
#
# It NEVER runs the seed (npm run db:seed): in production the database, not
# reference/events.json, holds the committee's edits. See DEPLOY.md.
#
# Node. npm, npx, prisma and the build run on Node 24 (deploy/node24.sh: TEMRO_NODE from .env,
# or `nvm use 24` for this script only); the script stops if Node 24 is not active. The nvm
# default and /usr/bin/node (Node 20, used by the server's other apps) are never changed.
# PM2's own commands run on the system Node, like those of the other apps; the PM2 settings
# (deploy/ecosystem.config.cjs) give both temro80 apps the Node 24 binary as interpreter.
# Only the temro80-web and temro80-bot processes are started or reloaded; no other app is touched.
#
# Settings (environment variables): BRANCH (main), RELEASES (~/temro80-releases),
# KEEP_RELEASES (2: the live one and the one before; each is about 1 GB with node_modules), FORCE,
# TEMRO_NODE (overrides the one in .env).

set -Eeuo pipefail

# Everything is inside main(), which bash reads in full before running it: git may rewrite
# this very file, and bash would otherwise go on reading the new version midway.
main() {
  cd "$(dirname "$0")/.."
  APP="$(pwd)"
  BRANCH="${BRANCH:-main}"
  RELEASES="${RELEASES:-$HOME/temro80-releases}"
  KEEP_RELEASES="${KEEP_RELEASES:-2}"
  TARGET="$1"
  LOGS="$HOME/logs/temro80"
  HEALTH_URL="http://127.0.0.1:3080/api/health"
  CURRENT="$RELEASES/current"

  step() { printf '\n==> %s\n' "$*"; }
  fail() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }
  # Loads $release/deploy/ecosystem.config.cjs (as PM2 will) and stops unless both apps get
  # the same Node 24 binary this script builds with. Catches a missing Node 24, and old
  # releases whose settings still say plain "node" (which would be the system Node 20).
  check_pm2_settings() {
    node -e '
      const [file, node24] = process.argv.slice(1);
      for (const app of require(file).apps) {
        if (app.interpreter !== node24) {
          console.error(`${app.name}: interpreter is "${app.interpreter}", not ${node24}.`);
          console.error("Both temro80 apps must run on the Node 24 this script builds with: check TEMRO_NODE in .env.");
          process.exit(1);
        }
        console.log(`${app.name}: ${app.interpreter}`);
      }' "$release/deploy/ecosystem.config.cjs" "$NODE24"
  }

  mkdir -p "$LOGS" "$RELEASES"

  # --- Checks ------------------------------------------------------------------------
  [ -f .env ] || fail ".env is missing. Copy deploy/.env.production.example to .env and fill it in (DEPLOY.md, step 4)."

  # PM2's CLI runs on the system Node, as for the other apps: PATH without any nvm folder.
  SYSTEM_PATH="$(printf '%s' "$PATH" | tr ':' '\n' | { grep -v '/\.nvm/versions/' || true; } | paste -sd: -)"
  PM2_BIN="$(PATH="$SYSTEM_PATH" command -v pm2)" || fail "pm2 was not found on the system PATH. It is already installed for the other apps: do not install another one."
  pm2() { PATH="$SYSTEM_PATH" "$PM2_BIN" "$@"; }

  step "Node 24 for npm, npx, prisma and the build"
  # shellcheck source=deploy/node24.sh
  . "$APP/deploy/node24.sh"
  use_node24
  NODE24="$(command -v node)"
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    git status --short --untracked-files=no
    fail "Files tracked by git were changed in $APP (above). Undo them (git checkout -- <file>) or ask the developer; the server must match the repository."
  fi
  db_state="$(docker inspect -f '{{.State.Health.Status}}' temro80-db 2>/dev/null || echo missing)"
  [ "$db_state" = "healthy" ] || fail "The database container is '$db_state', not 'healthy'. Start it first: docker compose -f deploy/docker-compose.prod.yml --env-file .env up -d --wait"

  # --- Which commit ----------------------------------------------------------------------
  live_release=""
  live_commit="none"
  if [ -L "$CURRENT" ]; then
    live_release="$(readlink -f "$CURRENT")"
    live_commit="$(git -C "$live_release" rev-parse HEAD)"
  fi

  step "Getting the code (live: ${live_commit:0:7})"
  git fetch --prune origin
  # The clone itself always follows main, so these scripts and DEPLOY.md stay current.
  git checkout --quiet "$BRANCH"
  git merge --ff-only --quiet "origin/$BRANCH" || fail "origin/$BRANCH cannot be fast-forwarded onto $APP. Ask the developer."
  if [ -n "$TARGET" ]; then
    commit="$(git rev-parse --verify --quiet "$TARGET^{commit}")" || fail "Unknown commit: $TARGET"
  else
    commit="$(git rev-parse HEAD)"
  fi
  short="${commit:0:7}"

  if [ "$commit" = "$live_commit" ] && [ "${FORCE:-0}" != "1" ]; then
    echo "Already live: $short ($(git log -1 --format=%s "$commit")). Nothing to do (FORCE=1 builds it again)."
    exit 0
  fi
  echo "${live_commit:0:7} -> $short"
  git log --oneline "$live_commit..$commit" 2>/dev/null | head -20 || true

  # --- Release ---------------------------------------------------------------------------
  # A finished release of this commit still on disk (a rollback): switch to it, no build.
  reuse=""
  if [ "${FORCE:-0}" != "1" ]; then
    for dir in $(ls -1dr "$RELEASES"/*-"$short" 2>/dev/null); do
      if [ -f "$dir/.next/BUILD_ID" ] && [ "$dir" != "$live_release" ]; then reuse="$dir"; break; fi
    done
  fi

  if [ -n "$reuse" ]; then
    release="$reuse"
    step "Release of $short is still on disk: switching back to it without building ($release)"
    echo "Note: database migrations are not undone (DEPLOY.md, \"Rollback\")."
    check_pm2_settings
  else
    release="$RELEASES/$(date +%Y%m%d-%H%M%S)-$short"
    step "Creating release $release"
    git worktree prune
    git worktree add --detach --quiet "$release" "$commit"
    # If anything below fails, remove the half-built release: the live one is untouched.
    trap 'printf "\nRemoving the unfinished release %s\n" "$release" >&2; git -C "$APP" worktree remove --force "$release" 2>/dev/null || rm -rf "$release"; git -C "$APP" worktree prune' ERR
    ln -s "$APP/.env" "$release/.env"
    cd "$release"

    step "Checking the release's PM2 settings (both apps on Node 24)"
    check_pm2_settings

    # --include=dev: the build, the Prisma CLI and tsx (which runs the bot) are dev dependencies.
    step "Installing dependencies into the release"
    npm ci --include=dev --prefer-offline --no-audit --no-fund
    # Explicitly, rather than trusting the postinstall hook: newer npm versions can skip install scripts.
    step "Generating the Prisma client"
    npx prisma generate

    step "Backing up the database before migrating"
    bash "$APP/deploy/backup-db.sh"

    step "Applying database migrations (the live release keeps running)"
    npx prisma migrate deploy

    step "Building (the database must be up: the page is prerendered from it; the live site is not affected)"
    npm run build
    trap - ERR
  fi

  # --- Switch and reload -----------------------------------------------------------------
  step "Switching current -> $(basename "$release")"
  ln -sfn "$release" "$RELEASES/.current.new"
  mv -T "$RELEASES/.current.new" "$CURRENT"

  # PM2 runs both apps with cwd ~/temro80-releases/current (deploy/ecosystem.config.cjs), so a
  # reload starts them from the release the symlink now points to.
  if pm2 describe temro80-web >/dev/null 2>&1; then
    step "Reloading with PM2 (the bot finishes a reminder run in progress first, up to 30 s)"
    pm2 reload "$CURRENT/deploy/ecosystem.config.cjs" --update-env
  else
    step "Starting with PM2 (first release)"
    pm2 start "$CURRENT/deploy/ecosystem.config.cjs"
  fi
  pm2 save

  step "Health check"
  healthy=0
  for _ in $(seq 1 30); do
    if curl -fsS "$HEALTH_URL"; then healthy=1; echo; break; fi
    sleep 2
  done

  # --- Keep the newest releases -----------------------------------------------------------
  # The live one and the one before it are always kept, so a rollback can be instant.
  keep="$(readlink -f "$CURRENT")"
  previous="$live_release"
  count=0
  for dir in $(ls -1dt "$RELEASES"/[0-9]*-* 2>/dev/null); do
    dir="$(readlink -f "$dir")"
    count=$((count + 1))
    if [ "$dir" = "$keep" ] || [ "$dir" = "$previous" ] || [ "$count" -le "$KEEP_RELEASES" ]; then continue; fi
    echo "Removing old release $(basename "$dir")"
    git -C "$APP" worktree remove --force "$dir" 2>/dev/null || rm -rf "$dir"
  done
  git -C "$APP" worktree prune

  if [ "$healthy" = 1 ]; then
    echo "$(date -Is) ${live_commit:0:7} -> $short ok ($(basename "$release"))" >> "$LOGS/deploys.log"
    printf '\nDone: %s is live. Check the bot log: pm2 logs temro80-bot --lines 30\n' "$short"
    exit 0
  fi
  echo "$(date -Is) ${live_commit:0:7} -> $short HEALTH CHECK FAILED ($(basename "$release"))" >> "$LOGS/deploys.log"
  back="${live_commit:0:7}"
  [ "$live_commit" = "none" ] && back="<commit>"
  # The last answer, which says which part is down ("db" or "bot"); -f above hid it.
  curl -sS --max-time 5 "$HEALTH_URL" || true
  echo
  fail "No healthy answer from $HEALTH_URL after 60 s. The answer just above says which part is down (db or bot). See: pm2 logs temro80-web --lines 50, pm2 logs temro80-bot --lines 50. To go back (instant, no build): bash deploy/update.sh $back"
}

main "${1:-}"
exit
