#!/usr/bin/env bash
# tools/commit.sh "message" path... : commits only these paths, then pushes. Safe with many agents at once.
set -uo pipefail
cd "$(dirname "$0")/.."
msg="$1"; shift; [ $# -gt 0 ] || { echo "Name the paths to commit." >&2; exit 1; }
exec 9>/tmp/rolltop-git.lock; flock -w 180 9 || { echo "git is busy" >&2; exit 1; }
git add -- "$@" && { git diff --cached --quiet -- "$@" && echo "Nothing new" || git commit -q -m "$msg" -- "$@" && git log --oneline -1; }
for i in 1 2 3; do timeout 60 git push -q origin HEAD:main 2>/tmp/rolltop-push.log && exit 0; sleep $((i*2)); done
echo "Committed here; the push failed and will go with the next commit: $(tail -1 /tmp/rolltop-push.log)"
