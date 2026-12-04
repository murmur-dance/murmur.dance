#!/usr/bin/env python3
# Check one post's figure components against editorial/FIGURES.md. Prints one problem per line; no output means ok.
# Run by scripts/check-posts.sh for each post that calls {{ <figure ... /> }} (templates/components.html).
import os
import re
import sys

post = sys.argv[1]
text = open(post, encoding="utf-8").read()
problems = []
calls = re.findall(r"\{\{\s*<figure\b(.*?)/>\s*\}\}", text, re.S)
if calls and os.path.basename(post) != "index.md":
    problems.append("uses figures but is not a page bundle (<YYYY-MM-DD>-<slug>/index.md)")
colour_ok = re.compile(r"var\(--viz-[a-z0-9-]+\s*,\s*#[0-9a-fA-F]{3,8}\)")
for call in calls:
    args = dict(re.findall(r'(\w+)\s*=\s*"((?:[^"\\]|\\.)*)"', call))
    name = args.get("src", "?")
    if not re.search(r"\bdir\s*=\s*\{\s*page\.colocated_path\s*\}", call):
        problems.append(f"figure {name}: needs dir={{page.colocated_path}} (the bundle is renamed on publication)")
    for key in ("src", "alt", "caption", "source"):
        if not args.get(key, "").strip():
            problems.append(f"figure {name}: no {key}=")
    if "src" not in args:
        continue
    svg_path = os.path.join(os.path.dirname(post), args["src"])
    if not os.path.isfile(svg_path):
        problems.append(f"figure {name}: {args['src']} is not in the page bundle")
        continue
    svg = open(svg_path, encoding="utf-8").read()
    if not re.search(r"<title[\s>]", svg) or not re.search(r"<desc[\s>]", svg):
        problems.append(f"figure {name}: the SVG needs a <title> and a <desc> (provenance)")
    for bad, why in ((r"<script", "a <script>"), (r"\son\w+\s*=", "an on* event attribute"),
                     (r"<foreignObject", "a <foreignObject>"), (r"href\s*=\s*\"(https?:)?//", "an external href"),
                     (r"<\?xml", "an XML prolog")):
        if re.search(bad, svg, re.I):
            problems.append(f"figure {name}: the SVG has {why}")
    rest = colour_ok.sub("", svg)
    if re.search(r"(:\s*|=\s*\")#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(", rest) or re.search(
            r'\s(fill|stroke)\s*=\s*"(?!none"|transparent")[^"]*"', rest):
        problems.append(f"figure {name}: a colour outside var(--viz-..., #fallback); dark mode would miss it")
print("\n".join(problems))
