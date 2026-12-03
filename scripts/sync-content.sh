#!/usr/bin/env bash
# Generate the site's murmur-derived pages from a murmur git checkout. The content of record for experiments,
# build log and status lives in murmur; this repo never holds a hand-edited copy. Blog posts are NOT generated:
# they live in content/blog/ in this repo, one PR each (editorial/AUTHOR_BRIEF.md). Fails closed: a missing
# source file or a missing "## Status" section fails the build instead of publishing a partial site.
# Writes (all gitignored): content/experiments.md, content/log.md, generated/status.md, generated/build.toml.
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

rm -rf "$site/generated" && mkdir -p "$site/generated"

# page <title> <weight> <source.md> <dest.md>: TOML front matter, then the source minus its leading "# " title line.
page() {
  { printf '+++\ntitle = "%s"\nweight = %s\n+++\n\n' "$1" "$2"
    awk 'NR==1 && /^# /{next} {print}' "$3"; } > "$4"
}
page "Experiments" 1 "$src/docs/EXPERIMENTS.md" "$site/content/experiments.md"
page "Build log" 2 "$src/BUILDLOG.md" "$site/content/log.md"

awk '/^## /{p=($0=="## Status"); next} p' "$src/README.md" > "$site/generated/status.md"
grep -q '[^[:space:]]' "$site/generated/status.md" || die "no '## Status' section in $src/README.md"

printf 'murmur_sha = "%s"\nbuilt_at = "%s"\n' "$sha" "$(date -u +%Y-%m-%dT%H:%MZ)" > "$site/generated/build.toml"
echo "sync-content: murmur@${sha:0:7}"
