#!/usr/bin/env bash
# Generate the site's murmur-derived content from a murmur git checkout. The content of record lives in murmur;
# this repo never holds a hand-edited copy. Fails closed: a missing source file, a missing "## Status" section in
# the README, or a listed-but-missing blog post fails the build instead of publishing a partial site.
# Writes (all gitignored): content/experiments.md, content/log.md, content/blog/NN-*.md, generated/status.md,
# generated/build.toml.
set -euo pipefail
src="${1:?usage: scripts/sync-content.sh <murmur-checkout>}"
site="$(cd "$(dirname "$0")/.." && pwd)"
die() { echo "sync-content: $*" >&2; exit 1; }

for f in README.md docs/EXPERIMENTS.md BUILDLOG.md; do
  [ -f "$src/$f" ] || die "missing $src/$f"
done
sha="$(git -C "$src" rev-parse HEAD)" || die "$src is not a git checkout"
dirty="$(git -C "$src" status --porcelain)" || die "cannot read git status of $src"
[ -z "$dirty" ] || die "$src has uncommitted changes; the site is built only from committed murmur content"

rm -rf "$site/generated" && mkdir -p "$site/generated" "$site/content/blog"
find "$site/content/blog" -name '[0-9]*.md' -delete

# page <title> <weight> <source.md> <dest.md>: TOML front matter, then the source minus its leading "# " title line.
page() {
  { printf '+++\ntitle = "%s"\nweight = %s\n+++\n\n' "$1" "$2"
    awk 'NR==1 && /^# /{next} {print}' "$3"; } > "$4"
}
page "Experiments" 1 "$src/docs/EXPERIMENTS.md" "$site/content/experiments.md"
page "Build log" 2 "$src/BUILDLOG.md" "$site/content/log.md"

awk '/^## /{p=($0=="## Status"); next} p' "$src/README.md" > "$site/generated/status.md"
grep -q '[^[:space:]]' "$site/generated/status.md" || die "no '## Status' section in $src/README.md"

n=0
while IFS= read -r name || [ -n "$name" ]; do
  case "$name" in ''|'#'*) continue ;; esac
  post="$src/blog/$name"
  [ -f "$post" ] || die "published-posts.txt lists $name, which is not in $src/blog/"
  title="$(awk 'NR==1 && /^# /{sub(/^# /,""); print}' "$post")"
  [ -n "$title" ] || die "$name does not start with a '# ' title line"
  weight="$(printf '%s' "$name" | sed -n 's/^\([0-9][0-9]*\)-.*/\1/p')"
  [ -n "$weight" ] || die "$name does not start with a number prefix (NN-)"
  page "${title//\"/\\\"}" "$((10#$weight))" "$post" "$site/content/blog/$name"
  n=$((n+1))
done < "$site/published-posts.txt"

printf 'murmur_sha = "%s"\nbuilt_at = "%s"\nposts = %d\n' "$sha" "$(date -u +%Y-%m-%dT%H:%MZ)" "$n" > "$site/generated/build.toml"
echo "sync-content: murmur@${sha:0:7}, $n published post(s)"
