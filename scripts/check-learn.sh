#!/usr/bin/env bash
# Check every Learn page against editorial/LEARN.md, and the before-you-read mapping. A page fails on any of:
# - no title, description, weight or updated (YYYY-MM-DD) in the front matter
# - a byline (authors) on a page other than Start here or How we work
# - an internal link to a post by file (@/blog/...): posts are renamed on publication, so link /blog/<slug>/
# - a /blog/<slug>/ link to a post that is not published (not in content/blog/ on this branch)
# - a murmur code link (github.com/murmur-dance/murmur/blob/ or /tree/) that is not pinned to a full commit SHA
# - a figure that breaks editorial/FIGURES.md (scripts/check-figures.py)
# - an illustration that breaks editorial/FIGURES.md, "Illustrations" (scripts/check-illustrations.py)
# data/before-you-read.toml fails if it lists a page that is not a Learn page in content/. (The build fails on that
# too, through get_page; this says why.) editorial/FIGURES.md fails if its copy of the illustration style prompt no
# longer matches editorial/illustration-style.txt. Prints one line per page and exits non-zero if anything fails.
# Blog posts are checked by scripts/check-posts.sh, which this does not change.
set -u
root="$(cd "$(dirname "$0")/.." && pwd)"
fail=0; n=0
shopt -s nullglob
for f in "$root"/content/learn/*.md "$root"/content/learn/*/index.md; do
  case "$f" in */_index.md) continue ;; esac
  n=$((n+1)); rel="${f#"$root"/}"; problems=()
  fm="$(awk 'NR==1 && $0!="+++"{exit} NR>1 && $0=="+++"{exit} NR>1{print}' "$f")"
  grep -qE '^title = ".+"' <<<"$fm" || problems+=("no title in front matter")
  grep -qE '^description = ".+"' <<<"$fm" || problems+=("no description in front matter (the Learn list shows it)")
  grep -qE '^weight = [0-9]+$' <<<"$fm" || problems+=("no weight (order on the path) in front matter")
  grep -qE '^updated = [0-9]{4}-[0-9]{2}-[0-9]{2}$' <<<"$fm" || problems+=("no updated = YYYY-MM-DD in front matter")
  if grep -qE '^authors = ' <<<"$fm"; then
    case "$rel" in content/learn/start-here/index.md|content/learn/how-we-work.md|content/learn/how-we-work/index.md) ;;
      *) problems+=("has a byline; only Start here and How we work are signed (editorial/LEARN.md)") ;; esac
  fi
  ! grep -q '@/blog/' "$f" || problems+=("links a post by file (@/blog/...); link /blog/<slug>/ instead")
  while IFS= read -r slug; do
    [ -n "$slug" ] || continue
    hits=("$root"/content/blog/[0-9]*-"$slug".md "$root"/content/blog/[0-9]*-"$slug"/index.md)
    [ ${#hits[@]} -gt 0 ] || problems+=("links /blog/$slug/, which is not a published post")
  done < <(grep -oE '\]\(/blog/[a-z0-9-]+/?[)#]' "$f" | sed -E 's#^\]\(/blog/##; s#/?[)#]$##' | sort -u)
  while IFS= read -r url; do
    [ -n "$url" ] && problems+=("murmur link not pinned to a full commit SHA: $url")
  done < <(grep -oE 'github\.com/murmur-dance/murmur/(blob|tree)/[^/)" ]+' "$f" | grep -vE '/(blob|tree)/[0-9a-f]{40}$' | sort -u)
  if grep -q '{{ *<figure' "$f"; then
    while IFS= read -r p; do [ -n "$p" ] && problems+=("$p"); done < <(python3 -I "$root/scripts/check-figures.py" "$f")
  fi
  if grep -q '{{ *<illustration' "$f"; then
    while IFS= read -r p; do [ -n "$p" ] && problems+=("$p"); done < <(
      python3 -I "$root/scripts/check-illustrations.py" "$f" "$root/editorial/illustration-style.txt")
  fi
  if [ ${#problems[@]} -eq 0 ]; then echo "ok    $rel"; else
    fail=1; for p in "${problems[@]}"; do echo "FAIL  $rel: $p"; done; fi
done
map="$root/data/before-you-read.toml"
if [ -f "$map" ]; then
  bad=0
  while IFS= read -r p; do [ -n "$p" ] && { bad=1; echo "FAIL  data/before-you-read.toml: $p"; }; done < <(
    python3 -I - "$map" "$root/content" <<'PY'
import os, sys, tomllib
data = tomllib.load(open(sys.argv[1], "rb"))
for slug, pages in data.get("posts", {}).items():
    for page in pages:
        if not page.startswith("learn/") or not os.path.isfile(os.path.join(sys.argv[2], page)):
            print(f"{slug} lists {page}, which is not a Learn page in content/")
PY
  )
  if [ "$bad" -eq 0 ]; then echo "ok    data/before-you-read.toml"; else fail=1; fi
fi
if grep -qF -- "$(cat "$root/editorial/illustration-style.txt")" "$root/editorial/FIGURES.md"; then
  echo "ok    editorial/FIGURES.md (style prompt matches editorial/illustration-style.txt)"
else
  fail=1; echo "FAIL  editorial/FIGURES.md: its style prompt differs from editorial/illustration-style.txt"
fi
echo "check-learn: $n page(s)"
exit "$fail"
