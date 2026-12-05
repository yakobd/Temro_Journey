#!/usr/bin/env bash
# Update the server to the latest commit of the branch (default main), or roll back to a given commit.
#
#   bash deploy/update.sh            pull the latest main, then install, migrate, build and reload
#   bash deploy/update.sh <commit>   go to that commit instead (rollback; see DEPLOY.md, "Rollback")
#   FORCE=1 bash deploy/update.sh    rebuild and reload even if there is nothing new
#
# Steps: check -> git pull (fast-forward only) -> npm ci (only if package-lock.json changed)
# -> prisma generate -> database backup -> prisma migrate deploy -> build -> pm2 reload -> health check.
#
# It NEVER runs the seed (npm run db:seed): in production the database, not
# reference/events.json, holds the committee's edits. See DEPLOY.md.
#
# The map can show errors for the minute or two of `next build` (it rewrites .next while the
# old server is running). Run updates at a quiet time, and not around 09:00 or 18:00 Addis
# time, when reminders are sent.

set -euo pipefail

# Everything is inside main(), which bash reads in full before running it: git pull may
# rewrite this very file, and bash would otherwise go on reading the new version midway.
main() {
  cd "$(dirname "$0")/.."
  BRANCH="${BRANCH:-main}"
  TARGET="$1"
  LOGS="$HOME/logs/temro80"
  HEALTH_URL="http://127.0.0.1:3080/api/health"

  step() { printf '\n==> %s\n' "$*"; }
  fail() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

  mkdir -p "$LOGS"

  # --- Checks ------------------------------------------------------------------------
  [ -f .env ] || fail ".env is missing. Copy deploy/.env.production.example to .env and fill it in (DEPLOY.md, step 4)."
  if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
    git status --short --untracked-files=no
    fail "Files tracked by git were changed on the server (above). Undo them (git checkout -- <file>) or ask the developer; the server must match the repository."
  fi
  db_state="$(docker inspect -f '{{.State.Health.Status}}' temro80-db 2>/dev/null || echo missing)"
  [ "$db_state" = "healthy" ] || fail "The database container is '$db_state', not 'healthy'. Start it first: docker compose -f deploy/docker-compose.prod.yml --env-file .env up -d --wait"

  # --- Code ----------------------------------------------------------------------------
  before="$(git rev-parse HEAD)"
  step "Getting the code (now at ${before:0:7})"
  git fetch --prune origin
  if [ -n "$TARGET" ]; then
    git rev-parse --verify --quiet "$TARGET^{commit}" >/dev/null || fail "Unknown commit: $TARGET"
    git checkout --quiet --detach "$TARGET"
  else
    git checkout --quiet "$BRANCH"
    git merge --ff-only "origin/$BRANCH" || fail "origin/$BRANCH cannot be fast-forwarded onto the server's copy. Ask the developer."
  fi
  after="$(git rev-parse HEAD)"

  if [ "$before" = "$after" ] && [ "${FORCE:-0}" != "1" ]; then
    echo "Already at ${after:0:7} ($(git log -1 --format=%s)). Nothing to do (FORCE=1 rebuilds anyway)."
    exit 0
  fi
  echo "${before:0:7} -> ${after:0:7}"
  git log --oneline "$before..$after" 2>/dev/null | head -20 || true

  # --- Dependencies --------------------------------------------------------------------
  # npm ci deletes node_modules, which the running processes still use, so only when needed.
  # --include=dev: the build, the Prisma CLI and tsx (which runs the bot) are dev dependencies.
  if [ ! -d node_modules ] || ! git diff --quiet "$before" "$after" -- package-lock.json; then
    step "Installing dependencies (package-lock.json changed)"
    npm ci --include=dev
  else
    step "Dependencies unchanged; generating the Prisma client"
    npx prisma generate
  fi

  # --- Database ------------------------------------------------------------------------
  step "Backing up the database before migrating"
  bash deploy/backup-db.sh

  step "Applying database migrations"
  npx prisma migrate deploy

  # --- Build and restart ---------------------------------------------------------------
  step "Building the web app (the database must be up: the page is prerendered from it)"
  npm run build

  step "Restarting with PM2 (the bot finishes a reminder run in progress first, up to 30 s)"
  pm2 reload deploy/ecosystem.config.cjs --update-env
  pm2 save

  step "Health check"
  for _ in $(seq 1 30); do
    if curl -fsS "$HEALTH_URL"; then
      echo
      echo "$(date -Is) ${before:0:7} -> ${after:0:7} ok" >> "$LOGS/deploys.log"
      printf '\nDone: now at %s. Check the bot log: pm2 logs temro80-bot --lines 30\n' "${after:0:7}"
      exit 0
    fi
    sleep 2
  done
  echo "$(date -Is) ${before:0:7} -> ${after:0:7} HEALTH CHECK FAILED" >> "$LOGS/deploys.log"
  fail "No healthy answer from $HEALTH_URL after 60 s. See: pm2 logs temro80-web --lines 50. To go back: bash deploy/update.sh ${before:0:7}"
}

main "${1:-}"
exit
