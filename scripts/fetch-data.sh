#!/usr/bin/env bash
# Pull everything the site shows from GitHub into data-raw/, then shape it into public/data/.
#
#   scripts/fetch-data.sh
#
# Needs: gh (signed in), python3. Read-only on GitHub. Takes a few minutes: one
# compare call per fork of denoland/celld, eight at a time.
set -euo pipefail
HERE=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
RAW=$HERE/data-raw
mkdir -p "$RAW" "$HERE/src/data"
UPSTREAM=denoland/celld

echo "upstream issues"
gh api --paginate "repos/$UPSTREAM/issues?state=all&per_page=100" > "$RAW/upstream-issues.json"

echo "upstream comments"
gh api --paginate "repos/$UPSTREAM/issues/comments?per_page=100" > "$RAW/upstream-comments.json"

echo "forks"
gh api --paginate "repos/$UPSTREAM/forks?per_page=100&sort=newest" > "$RAW/forks.json"

echo "compare each fork with upstream main"
mkdir -p "$RAW/compare"
python3 -I "$HERE/scripts/shape-data.py" heads "$RAW" > "$RAW/fork-heads.txt"
# A fork's comparison is kept while the fork's pushed_at is the one it was made at, so a run
# only asks again for forks that pushed since; a failed call is asked again on the next run.
compare_one() {
  local owner=$1 name=$2 branch=$3 pushed=$4 out stamp
  out="$RAW/compare/${owner}__${name}.json"
  stamp="$RAW/compare/${owner}__${name}.pushed"
  [ -s "$out" ] && [ "$(cat "$stamp" 2>/dev/null)" = "$pushed" ] && return 0
  if gh api "repos/$UPSTREAM/compare/main...${owner}:${name}:${branch}" \
    --jq '{ahead_by, behind_by, status, last: (.commits[-1] // null | if . then {sha: .sha, date: .commit.committer.date, message: (.commit.message | split("\n")[0])} else null end)}' \
    > "$out" 2>/dev/null; then
    printf '%s' "$pushed" > "$stamp"
  else
    echo '{"error": true}' > "$out"; rm -f "$stamp"
  fi
}
export -f compare_one; export RAW UPSTREAM
xargs -P 8 -L 1 bash -c 'compare_one "$@"' _ < "$RAW/fork-heads.txt"

echo "issues of forks that take them"
mkdir -p "$RAW/fork-issues"
python3 -I "$HERE/scripts/shape-data.py" issue-repos "$RAW" | while read -r repo; do
  gh api --paginate "repos/$repo/issues?state=all&per_page=100" > "$RAW/fork-issues/${repo//\//__}.json" 2>/dev/null || true
done
gh api --paginate "repos/Cell-Objects/mitosis/issues?state=all&per_page=100" > "$RAW/fork-issues/Cell-Objects__mitosis.json" 2>/dev/null || true

echo "comments on the issues of those forks"
mkdir -p "$RAW/fork-comments"
for file in "$RAW"/fork-issues/*.json; do
  repo=$(basename "$file" .json); repo=${repo/__//}
  gh api --paginate "repos/$repo/issues/comments?per_page=100" > "$RAW/fork-comments/${repo//\//__}.json" 2>/dev/null || true
done

echo "mitosis"
gh api repos/Cell-Objects/mitosis > "$RAW/mitosis-repo.json"
gh api "repos/Cell-Objects/mitosis/compare/upstream-v0.6.3...main" \
  --jq '{ownCommits: .ahead_by, latest: (.commits[-1] | {sha: .sha, date: .commit.committer.date, message: (.commit.message | split("\n")[0])})}' > "$RAW/mitosis-compare.json"
python3 -I -c 'import json,sys; r=json.load(open(sys.argv[1])); r.update(json.load(open(sys.argv[2]))); json.dump(r, open(sys.argv[3],"w"))' \
  "$RAW/mitosis-repo.json" "$RAW/mitosis-compare.json" "$RAW/mitosis.json"

echo "shape public/data"
python3 -I "$HERE/scripts/shape-data.py" shape "$RAW" "$HERE/src/data" "$HERE/src/issues"
