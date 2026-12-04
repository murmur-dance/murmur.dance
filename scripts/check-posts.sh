#!/usr/bin/env bash
# Check every blog post against editorial/AUTHOR_BRIEF.md. A post fails on any of:
# - a file name that is not <YYYY-MM-DD>-<slug>.md (or a page bundle <YYYY-MM-DD>-<slug>/index.md)
# - no title, categories, authors or weight (series number) in the front matter
# - no <!-- more --> marker
# - for "Build log" or "Deep dive" posts, missing required headings or headings out of order
# - an internal link to another post by file (@/blog/...): the file is renamed on publication, so posts link
#   by URL (/blog/<slug>/), which the publish workflow checks
# - a figure that breaks editorial/FIGURES.md (scripts/check-figures.py)
# - more than 2,000 words of prose. Front matter, fenced code, tables, HTML comments, images, figure components
#   ({{ <figure ... /> }}: alt, caption, source) and footnote definitions are not prose.
# Prints one line per post and exits non-zero if any post fails.
set -u
root="$(cd "$(dirname "$0")/.." && pwd)"
cap=2000
required=("The question" "What the physics suggests" "The setup" "Implementation" "What didn't work" \
  "Numbers" "What this does not show" "What's next" "Takeaway")
fail=0; n=0
shopt -s nullglob
for f in "$root"/content/blog/*.md "$root"/content/blog/*/index.md; do
  case "$f" in */_index.md) continue ;; esac
  n=$((n+1)); rel="${f#"$root"/}"; problems=()
  name="${rel#content/blog/}"
  [[ "$name" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9]+(-[a-z0-9]+)*(\.md|/index\.md)$ ]] ||
    problems+=("file name is not <YYYY-MM-DD>-<slug>.md")
  fm="$(awk 'NR==1 && $0!="+++"{exit} NR>1 && $0=="+++"{exit} NR>1{print}' "$f")"
  grep -qE '^title = ".+"' <<<"$fm" || problems+=("no title in front matter")
  grep -qE '^categories = \[.+\]' <<<"$fm" || problems+=("no categories in [taxonomies]")
  grep -qE '^weight = [0-9]+$' <<<"$fm" || problems+=("no weight (series number) in front matter")
  grep -qE '^authors = \[".+"\]' <<<"$fm" || problems+=("no authors in front matter")
  grep -q '<!-- more -->' "$f" || problems+=("no <!-- more --> marker after the lead")
  ! grep -q '@/blog/' "$f" || problems+=("links a post by file (@/blog/...); link /blog/<slug>/ instead")
  if grep -q '{{ *<figure' "$f"; then
    while IFS= read -r p; do [ -n "$p" ] && problems+=("$p"); done < <(python3 -I "$root/scripts/check-figures.py" "$f")
  fi
  if grep -qE '^categories = \[.*"(Build log|Deep dive)"' <<<"$fm"; then
    i=0
    while IFS= read -r h; do
      [ $i -lt ${#required[@]} ] && [ "$h" = "${required[$i]}" ] && i=$((i+1))
    done < <(grep -E '^## ' "$f" | sed 's/^## //')
    [ $i -eq ${#required[@]} ] || problems+=("required section missing or out of order: '## ${required[$i]}'")
  fi
  words="$(awk '
    NR==1 && $0=="+++" {fm=1; next}
    fm { if ($0=="+++") fm=0; next }
    /^```/ { code=!code; next }
    code { next }
    incomp { if ($0 ~ /\/>[[:space:]]*\}\}/) incomp=0; next }
    /^[[:space:]]*\{\{[[:space:]]*</ { if ($0 !~ /\/>[[:space:]]*\}\}/) incomp=1; next }
    { line=$0
      while (1) {
        if (incomment) { e=index(line,"-->"); if (!e) { line=""; break } line=substr(line,e+3); incomment=0 }
        s=index(line,"<!--"); if (!s) break
        rest=substr(line,s+4); e=index(rest,"-->")
        if (e) { line=substr(line,1,s-1) substr(rest,e+3) } else { line=substr(line,1,s-1); incomment=1; break }
      }
    }
    line ~ /^[[:space:]]*\|/ { next }
    line ~ /^[[:space:]]*!\[/ { next }
    line ~ /^\[\^[^]]*\]:/ { next }
    { w+=split(line, a, /[[:space:]]+/) - (line ~ /^[[:space:]]/) - (line ~ /[[:space:]]$/) }
    END { print w+0 }' "$f")"
  [ "$words" -le "$cap" ] || problems+=("$words words of prose, cap $cap: split the post")
  if [ ${#problems[@]} -eq 0 ]; then echo "ok    $rel ($words words of prose)"; else
    fail=1; for p in "${problems[@]}"; do echo "FAIL  $rel: $p"; done; fi
done
echo "check-posts: $n post(s)"
exit "$fail"
