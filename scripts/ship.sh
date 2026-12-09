#!/bin/bash
# Ship the current branch: commit, push, open a pull request, check, wait for CI, squash-merge, return to main.
#
#   scripts/ship.sh [--background] "<commit and PR title>" "<PR body>"
#
# Run it from a feature branch (it refuses on main). The first part (format, commit, push, open or reuse the pull request) is
# quick. The rest (type check, unit tests, build, browser tests, waiting for CI, merging) takes minutes. With --background the
# quick part runs in front, so the working tree is clean and pushed when the command returns, and the rest carries on detached.
#
# The whole run is also written to /tmp/ship-<branch>.log, which is emptied when a run starts, and the last line is always
#   SHIP RESULT: merged PR <n>        or        SHIP RESULT: failed - <reason>
# To wait for it, note the time before starting and accept only a log written after that:
#   start=$(date +%s); scripts/ship.sh --background ...
#   until [ "$(stat -c %Y /tmp/ship-<branch>.log)" -ge "$start" ] && grep -q "SHIP RESULT" /tmp/ship-<branch>.log; do sleep 10; done
# Optional environment: REPO (default adambeltz2/tendfile), CI_WAIT_MINUTES (default 30), ATTRIBUTION_SESSION (a session URL).
set -u
self="$(cd "$(dirname "$0")" && pwd)/$(basename "$0")"
cd "$(git rev-parse --show-toplevel)" || exit 1

REPO="${REPO:-adambeltz2/tendfile}"
CI_WAIT_MINUTES="${CI_WAIT_MINUTES:-30}"

mode=normal
case "${1:-}" in
  --background)
    mode=background
    shift
    ;;
  --finish) # internal: the second part of a --background run, for the pull request number in $2
    mode=finish
    n="${2:-}"
    shift 2
    ;;
esac
title="${1:-}"
body="${2:-}"
b=$(git rev-parse --abbrev-ref HEAD)

if [ "$b" = main ] || [ "$b" = HEAD ]; then
  echo "SHIP RESULT: failed - on $b, not a feature branch. Create a branch first."
  exit 1
fi
if [ "$mode" != finish ] && [ -z "$title" ]; then
  echo "SHIP RESULT: failed - usage: scripts/ship.sh [--background] \"<title>\" \"<body>\""
  exit 1
fi

log="/tmp/ship-${b//\//-}.log"
if [ "$mode" = finish ]; then
  exec >>"$log" 2>&1
else
  : >"$log"
  exec > >(tee -a "$log") 2>&1
fi

fail() {
  echo "SHIP RESULT: failed - $1"
  exit 1
}

# Part one: commit, push, and open (or reuse) the pull request. Sets n.
start_pr() {
  local trailer="" tail_pr=""
  if [ -n "${ATTRIBUTION_SESSION:-}" ]; then
    trailer="

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>
Claude-Session: $ATTRIBUTION_SESSION"
    tail_pr="

🤖 Generated with [Claude Code](https://claude.com/claude-code)

$ATTRIBUTION_SESSION"
  fi

  # Files the change adds must live in a known place; anything else untracked is a stray and stops the run.
  local stray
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

  local pushed="" i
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
}

# Part two: the local checks (they run while CI does), the wait for CI, and the merge. Nothing is merged unless both are green.
check_and_merge() {
  local sha typeerrs unit r deadline state s merged i
  sha=$(git rev-parse HEAD)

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
}

if [ "$mode" != finish ]; then
  start_pr
fi
if [ "$mode" = background ]; then
  nohup "$self" --finish "$n" >/dev/null 2>&1 &
  echo "Committed and pushed to PR $n. The checks and the merge continue in the background; the last line of $log says how it ended."
  exit 0
fi
check_and_merge
