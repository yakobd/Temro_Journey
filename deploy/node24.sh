#!/usr/bin/env bash
# Run a command with Node 24, for this one command only. The server's default Node is the
# system Node 20 (/usr/bin/node), which six other apps use; the nvm default stays "system".
# This script never changes either: it only puts Node 24 first on PATH for the command.
#
#   bash deploy/node24.sh npm ci --include=dev
#   bash deploy/node24.sh npx prisma migrate deploy
#   bash ~/temro80-releases/current/deploy/node24.sh npm run reminders:preview   (in that folder)
#
# deploy/update.sh sources it and calls use_node24 itself.
#
# Which Node 24: TEMRO_NODE (environment, or the .env next to this deploy/ folder) if set,
# otherwise `nvm use 24` (the newest installed 24.x). It stops with a clear message unless
# node, npm and npx all come from one Node 24 folder.

# The .env of the checkout this file sits in (in a release, a link to ~/temro80/.env).
_node24_env_file() { printf '%s/../.env' "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"; }

# TEMRO_NODE from the environment, else from .env (last assignment, quotes and CR removed).
_node24_setting() {
  if [ -n "${TEMRO_NODE:-}" ]; then printf '%s' "$TEMRO_NODE"; return; fi
  local env_file
  env_file="$(_node24_env_file)"
  [ -f "$env_file" ] || return 0
  sed -n 's/^[[:space:]]*TEMRO_NODE[[:space:]]*=[[:space:]]*//p' "$env_file" | tail -n 1 | tr -d "\"'\r"
}

_node24_fail() {
  printf '\nERROR: %s\n' "$*" >&2
  printf 'Node 24 is needed for this app. Never change the nvm default or /usr/bin/node to get it: other apps use them.\n' >&2
  exit 1
}

# Puts Node 24 first on PATH in the current shell, or exits with a message.
use_node24() {
  local nvm_dir="${NVM_DIR:-$HOME/.nvm}" wanted major bin
  wanted="$(_node24_setting)"

  if [ -n "$wanted" ]; then
    [ -x "$wanted" ] || _node24_fail "TEMRO_NODE is '$wanted', but there is no Node binary there. Check the path (ls $nvm_dir/versions/node) and fix it in .env."
    PATH="$(dirname "$wanted"):$PATH"
  elif [ -s "$nvm_dir/nvm.sh" ]; then
    # nvm.sh is not written for `set -euo pipefail`. `nvm use` changes PATH in this shell
    # only, never the nvm default.
    local saved_opts
    saved_opts="$(set +o)"
    set +euo pipefail
    # shellcheck disable=SC1091
    . "$nvm_dir/nvm.sh" --no-use
    nvm use --silent 24 >/dev/null 2>&1
    eval "$saved_opts"
  fi
  hash -r

  major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo none)"
  [ "$major" = "24" ] || _node24_fail "Node 24 is not active: 'node' is $(command -v node || echo missing) ($(node -v 2>/dev/null || echo 'no version')). Install it with 'nvm install 24' (without 'nvm alias default'), or set TEMRO_NODE in .env."
  bin="$(dirname "$(command -v node)")"
  if [ -n "$wanted" ] && [ "$(command -v node)" != "$wanted" ]; then
    _node24_fail "'node' is $(command -v node), not TEMRO_NODE ($wanted)."
  fi
  [ "$(command -v npm)" = "$bin/npm" ] && [ "$(command -v npx)" = "$bin/npx" ] ||
    _node24_fail "npm and npx do not come from the Node 24 folder $bin (npm: $(command -v npm), npx: $(command -v npx))."
  export PATH
  echo "Using Node $(node -v) from $bin (the nvm default and /usr/bin/node are unchanged)."
}

# Run directly: activate Node 24, then run the given command.
if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  set -euo pipefail
  [ "$#" -gt 0 ] || { echo "Usage: bash deploy/node24.sh <command> [args...]" >&2; exit 2; }
  use_node24 >&2
  exec "$@"
fi
