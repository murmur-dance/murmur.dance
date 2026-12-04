#!/usr/bin/env bash
# Publish the next approved blog post. Run daily by .github/workflows/publish.yml; the policy is
# editorial/AUTHOR_BRIEF.md, "Publishing". Steps, stopping without merging at the first thing that is not as expected:
# 1. Cadence: if a post was added to main fewer than PUBLISH_EVERY_DAYS days ago (UTC merge dates), stop.
# 2. Take the open PR labelled LABEL whose post has the lowest weight (ties: lowest PR number). None: stop.
# 3. It must target main from a branch in this repo, not be a draft, add exactly one post (a .md file or one page
#    bundle) and change nothing else, have a passing `build` check on its head, and have no push or commit after
#    the label was applied: the approval covers what Scott reviewed.
# 4. Rename the post to today's date, merge it with main on a scratch branch, and run the site build and checks
#    there, including that every /blog/<slug>/ link in the post is a published page.
# 5. Push the rename to the PR branch, merge the PR (merge commit, pinned to the checked head), dispatch site.yml
#    (a merge made with GITHUB_TOKEN does not fire its push trigger) and comment on the PR.
# DRY_RUN=true runs steps 1-4 and reports what it would publish. Needs a full-history checkout and GH_TOKEN with
# contents, pull-requests and actions write.
set -euo pipefail
murmur="$(cd "${1:?usage: scripts/publish-next.sh <murmur-checkout>}" && pwd)"
repo="${GITHUB_REPOSITORY:?set GITHUB_REPOSITORY=owner/name}"
every="${PUBLISH_EVERY_DAYS:-2}"
label="${LABEL:-ready-to-publish}"
dry="${DRY_RUN:-false}"
cd "$(dirname "$0")/.."
say() { echo "publish: $*"; }
die() { echo "::error::publish: $*" >&2; exit 1; }
days_between() {
  python3 -I -c 'import datetime as d, sys; f = d.date.fromisoformat; print((f(sys.argv[2]) - f(sys.argv[1])).days)' "$1" "$2"
}
bot_email="41898282+github-actions[bot]@users.noreply.github.com"
bot=(-c user.name="github-actions[bot]" -c user.email="$bot_email")
tab=$'\t'
post_re=$'^A\tcontent/blog/[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9]+(-[a-z0-9]+)*(\\.md|/index\\.md)$'
today="$(date -u +%Y-%m-%d)"

git fetch -q origin main
base="$(git rev-parse origin/main)"

# 1. Cadence. First-parent merge diffs, so a post merged by hand counts on the day it was merged.
# Only new post files count: a figure added to a published post, or a post turned into a page bundle (a rename),
# is not a publication.
added="$(TZ=UTC git log "$base" --first-parent --diff-merges=first-parent --diff-filter=A --no-patch \
  --date=format-local:%Y-%m-%d --format=%cd -- ':(glob)content/blog/[0-9]*.md' ':(glob)content/blog/[0-9]*/index.md')"
last="${added%%$'\n'*}"
if [ -n "$last" ]; then
  gap="$(days_between "$last" "$today")"
  if [ "$gap" -lt "$every" ]; then
    say "the last post went out on $last ($gap day(s) ago); the cadence is one every $every days. Nothing to do."
    exit 0
  fi
fi

# 2. The labelled PR with the lowest weight.
prs="$(gh pr list -R "$repo" --state open --label "$label" --limit 100 --json number --jq '.[].number')"
[ -n "$prs" ] || { say "no open PR is labelled $label. Nothing to do."; exit 0; }
best=""; best_w=""; best_post=""
for n in $prs; do
  git fetch -q origin "+refs/pull/$n/head:refs/remotes/pr/$n"
  post="$(git diff --name-status --no-renames "$base...pr/$n" | { grep -E "$post_re" || true; } | cut -f2)"
  [ -n "$post" ] && [ "$(grep -c . <<<"$post")" -eq 1 ] || die "#$n is labelled $label but does not add exactly one post"
  w="$(git show "pr/$n:$post" | awk 'NR==1 && $0!="+++"{exit} NR>1 && $0=="+++"{exit} /^weight = [0-9]+$/{print $3; exit}')"
  [ -n "$w" ] || die "#$n: $post has no weight in its front matter"
  say "candidate #$n: $post (weight $w)"
  if [ -z "$best" ] || [ "$w" -lt "$best_w" ] || { [ "$w" -eq "$best_w" ] && [ "$n" -lt "$best" ]; }; then
    best="$n"; best_w="$w"; best_post="$post"
  fi
done
n="$best"; post="$best_post"
say "next: #$n, $post (weight $best_w)"

# 3. Eligibility.
info="$(gh pr view "$n" -R "$repo" --json state,baseRefName,headRefName,headRefOid,isDraft,isCrossRepository)"
jq -e '.state=="OPEN" and .baseRefName=="main" and (.isDraft|not) and (.isCrossRepository|not)' <<<"$info" >/dev/null ||
  die "#$n must be an open, non-draft PR into main from a branch in $repo"
head_ref="$(jq -r .headRefName <<<"$info")"; head_sha="$(jq -r .headRefOid <<<"$info")"
[ "$(git rev-parse "pr/$n")" = "$head_sha" ] || die "#$n: its head moved while this ran; the next run retries"
changed="$(git diff --name-status --no-renames "$base...$head_sha")"
case "$post" in
  */index.md) other="$(grep -v -E "^A$tab${post%/index.md}/" <<<"$changed" || true)" ;;
  *) other="$(grep -v -x -F "A$tab$post" <<<"$changed" || true)" ;;
esac
[ -z "$other" ] || die "#$n changes more than its post: $(tr '\t\n' ' ;' <<<"$other")"
reviewed="$head_sha"
while [ "$(git log -1 --format=%ae "$reviewed")" = "$bot_email" ] &&
      grep -q '^publish: date ' <<<"$(git log -1 --format=%s "$reviewed")"; do
  # A publish-date commit from an earlier run that stopped before merging: a pure rename, nothing else.
  [ -z "$(git diff --name-status -M100% "$reviewed^" "$reviewed" | grep -v '^R100' || true)" ] ||
    die "#$n: ${reviewed:0:7} looks like a publish-date commit but is not a pure rename"
  reviewed="$(git rev-parse "$reviewed^")"
done
[ "$reviewed" = "$head_sha" ] || say "#$n: ${head_sha:0:7} is an earlier run's date rename; checking ${reviewed:0:7}"
checks="$(gh api "repos/$repo/commits/$reviewed/check-runs" --jq '[.check_runs[] | select(.name=="build")] | sort_by(.started_at) | last // {}')"
build="$(jq -r '.conclusion // "missing"' <<<"$checks")"
[ "$build" = "success" ] || die "#$n: the build check on ${reviewed:0:7} is '$build', not success"
labelled="$(gh api --paginate "repos/$repo/issues/$n/events" \
  --jq ".[] | select(.event==\"labeled\" and .label.name==\"$label\") | .created_at" | tail -n 1)"
[ -n "$labelled" ] || die "#$n: no record of the $label label being applied"
pushed="$(jq -r '.started_at // ""' <<<"$checks")"
committed="$(gh api "repos/$repo/commits/$reviewed" --jq .commit.committer.date)"
for t in "$pushed" "$committed"; do
  [[ "$t" < "$labelled" ]] ||
    die "#$n: ${reviewed:0:7} (pushed or committed $t) is newer than the $label label ($labelled); re-apply the label to approve it"
done

# 4. Date it today, then build and check the site as it will be after the merge. All of it happens in a scratch
#    worktree, so this checkout (and this script) stays on main.
file="${post#content/blog/}"; date_was="${file:0:10}"; rest="${file:10}"
slug="${rest#-}"; slug="${slug%.md}"; slug="${slug%/index}"
work="$(mktemp -d)/site"
trap 'git worktree remove --force "$work" >/dev/null 2>&1 || true' EXIT
git worktree add -q --detach "$work" "$head_sha"
dated="$post"
if [ "$date_was" != "$today" ]; then
  case "$post" in
    */index.md) from="${post%/index.md}"; to="content/blog/$today-$slug"; dated="$to/index.md" ;;
    *) from="$post"; to="content/blog/$today-$slug.md"; dated="$to" ;;
  esac
  [ ! -e "$work/$to" ] || die "$to already exists"
  git -C "$work" mv "$from" "$to"
  git -C "$work" "${bot[@]}" commit -q -m "publish: date $slug $today (was $date_was)" \
    -m "Publication date set by publish.yml (editorial/AUTHOR_BRIEF.md, \"Publishing\")."
fi
new_head="$(git -C "$work" rev-parse HEAD)"
git -C "$work" switch -q --detach "$base"
git -C "$work" "${bot[@]}" merge -q --no-ff --no-edit "$new_head" || die "#$n does not merge cleanly into main"
(cd "$work" && scripts/sync-content.sh "$murmur" && scripts/check-posts.sh && zola build &&
  zola check --skip-external-links) || die "the site does not build and check with #$n merged"
[ -f "$work/public/blog/$slug/index.html" ] || die "the build has no public/blog/$slug/index.html"
# Links to other posts go by URL (the brief); each must be a page on the site as built, i.e. already published.
while IFS= read -r target; do
  [ -f "$work/public/blog/$target/index.html" ] ||
    die "#$n links /blog/$target/, which is not published; publish that post first"
done < <(grep -oE '\]\((https://murmur\.dance)?/blog/[a-z0-9-]+/?' "$work/$dated" | sed -E 's#.*/blog/##; s#/$##' | sort -u)

if [ "$dry" = "true" ]; then
  say "dry run: would publish #$n as $dated at ${new_head:0:7}. Nothing pushed or merged."
  exit 0
fi

# 5. Publish.
[ "$(git ls-remote origin refs/heads/main | cut -f1)" = "$base" ] || die "main moved during the run; the next run retries"
[ "$new_head" = "$head_sha" ] || git push -q origin "$new_head:refs/heads/$head_ref"
for try in 1 2 3 4 5 6 7 8 9 10; do
  [ "$(gh pr view "$n" -R "$repo" --json headRefOid --jq .headRefOid)" = "$new_head" ] && break
  [ "$try" -lt 10 ] || die "#$n: GitHub has not picked up the pushed head ${new_head:0:7}"
  sleep 3
done
gh pr merge "$n" -R "$repo" --merge --match-head-commit "$new_head"
gh workflow run site.yml -R "$repo" --ref main
run_url="${GITHUB_SERVER_URL:-https://github.com}/$repo/actions/runs/${GITHUB_RUN_ID:-local}"
gh pr comment "$n" -R "$repo" --body "Published $today by [publish.yml]($run_url): https://murmur.dance/blog/$slug/" >/dev/null
say "published #$n as $dated; site deploy dispatched"
