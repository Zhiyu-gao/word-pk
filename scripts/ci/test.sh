#!/usr/bin/env bash
# Run the word-pk automated test suite (permissions + game/vocab/mistakes/social/AI/rewards).
set -euo pipefail
cd "$(dirname "$0")/../.."
export WORDPK_BASE_URL="${WORDPK_BASE_URL:-http://127.0.0.1:82}"
exec /usr/bin/python3 -m pytest -q tests "$@"
