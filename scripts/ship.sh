#!/bin/bash
# Ship the current branch: check, commit, push, open a pull request, wait for CI, squash-merge, return to main.
#
#   scripts/ship.sh "<commit and PR title>" "<PR body>"
#
# Run it from a feature branch (it refuses on main). The whole run is also written to /tmp/ship-<branch>.log, which is
# emptied at the start of every run, so a watcher never sees an earlier run's lines. The last line is always
#   SHIP RESULT: merged PR <n>        or        SHIP RESULT: failed - <reason>
# To wait for it from a watcher, note the time before starting the script and accept only a log written after that, since the log
# of an earlier run of the same branch is still there until this run starts:
#   start=$(date +%s); scripts/ship.sh ... &
#   until [ "$(stat -c %Y /tmp/ship-<branch>.log)" -ge "$start" ] && grep -q "SHIP RESULT" /tmp/ship-<branch>.log; do sleep 10; done
# Optional environment: REPO (default adambeltz2/tendfile), CI_WAIT_MINUTES (default 30), ATTRIBUTION_SESSION (a session URL).
set -u
cd "$(git rev-parse --show-toplevel)" || exit 1

REPO="${REPO:-adambeltz2/tendfile}"
CI_WAIT_MINUTES="${CI_WAIT_MINUTES:-30}"
title="${1:-}"
body="${2:-}"
b=$(git rev-parse --abbrev-ref HEAD)

if [ "$b" = main ] || [ "$b" = HEAD ]; then
  echo "SHIP RESULT: failed - on $b, not a feature branch. Create a branch first."
  exit 1
fi
if [ -z "$title" ]; then
  echo "SHIP RESULT: failed - usage: scripts/ship.sh \"<title>\" \"<body>\""
  exit 1
fi

log="/tmp/ship-${b//\//-}.log"
: >"$log"
exec > >(tee -a "$log") 2>&1

fail() {
  echo "SHIP RESULT: failed - $1"
  exit 1
}

trailer=""
tail_pr=""
if [ -n "${ATTRIBUTION_SESSION:-}" ]; then
  trailer="

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: $ATTRIBUTION_SESSION"
  tail_pr="

🤖 Generated with [Claude Code](https://claude.com/claude-code)

$ATTRIBUTION_SESSION"
fi

# Files the change adds must live in a known place; anything else untracked is a stray and stops the run.
stray=$(git ls-files --others --exclude-standard | grep -Ev '^(src|test|tests|web|docs|scripts|sample-vault|\.github)/|^(BACKLOG|CHANGELOG|CONTRIBUTING|README|CLAUDE)\.md$' || true)
[ -z "$stray" ] || fail "untracked files outside the usual folders, add or remove them first: $(echo "$stray" | tr '\n' ' ')"

# Commit and push first, so the working tree is clean for the whole run (the Stop hook flags a dirty tree) and CI starts at once.
npx prettier --write src test tests web scripts >/dev/null 2>&1
git add -A
if git diff --cached --quiet; then
  [ "$(git rev-list --count origin/main..HEAD)" -gt 0 ] || fail "nothing to commit"
else
  git commit -q -m "$title$trailer" || fail "commit"
fi

pushed=""
for i in 1 2 3; do
  git push -q -u origin "$b" 2>/dev/null && pushed=1 && break
  sleep 3
done
[ -n "$pushed" ] || fail "push"
# This clone only fetches main, so a push never records origin/<branch>; without it the Stop hook thinks the commits are unpushed.
git fetch -q origin "+refs/heads/$b:refs/remotes/origin/$b" 2>/dev/null || true

# A run after a red CI on the same branch reuses the open pull request instead of failing to open a second one.
n=$(gh api "repos/$REPO/pulls?state=open&head=${REPO%%/*}:$b" --jq '.[0].number // empty' 2>/dev/null || true)
if [ -n "$n" ]; then
  echo "Updated PR $n"
else
  n=$(gh api "repos/$REPO/pulls" -f title="$title" -f head="$b" -f base=main -f body="$body$tail_pr" --jq .number) || fail "could not open the pull request"
  echo "Opened PR $n"
fi
sha=$(git rev-parse HEAD)

# The local checks run while CI does. Nothing is merged unless both are green.
npm run format:check 2>&1 | tail -1
typeerrs=$(npm run typecheck 2>&1 | grep error | head -3)
[ -z "$typeerrs" ] || { echo "$typeerrs"; fail "type check, PR $n left open"; }
unit=$(npm test 2>&1 | grep -E "Tests|FAIL")
echo "$unit"
echo "$unit" | grep -q "FAIL" && fail "unit tests, PR $n left open"
npm run build >/dev/null 2>&1 || fail "build, PR $n left open"
r=$(timeout 900 npm run e2e:quick 2>&1 | grep -E "✘|passed|failed" | head -5)
echo "$r"
echo "$r" | grep -q "failed" && fail "browser tests, PR $n left open"
git diff --quiet || fail "the checks changed tracked files (run prettier), PR $n left open"

# Wait until every check on this commit has finished. Never merge while any is queued or running, and never on silence.
sleep 15
deadline=$((SECONDS + CI_WAIT_MINUTES * 60))
state=""
while [ "$SECONDS" -lt "$deadline" ]; do
  s=$(gh api "repos/$REPO/commits/$sha/check-runs" --jq '[.check_runs[]|.status+":"+(.conclusion//"")]|join(" ")' 2>/dev/null || true)
  case "$s" in
    "" | *queued* | *in_progress* | *pending* | *waiting*) sleep 25 ;;
    *)
      state="$s"
      break
      ;;
  esac
done
[ -n "$state" ] || fail "CI did not finish within $CI_WAIT_MINUTES minutes, PR $n left open"
echo "$state"
case "$state" in
  *failure* | *cancelled* | *timed_out* | *action_required* | *startup_failure*) fail "CI is red, PR $n left open" ;;
esac

merged=""
for i in 1 2 3 4; do
  gh api -X PUT "repos/$REPO/pulls/$n/merge" -f merge_method=squash >/dev/null 2>&1
  if [ "$(gh api "repos/$REPO/pulls/$n" --jq .merged)" = true ]; then
    merged=1
    break
  fi
  sleep 4
done
[ -n "$merged" ] || fail "merge of PR $n did not go through"

git fetch -q
if [ "$(git rev-parse --abbrev-ref HEAD)" = "$b" ]; then
  git checkout -q -B main origin/main
  git branch -D "$b" -q
fi
echo "SHIP RESULT: merged PR $n"
