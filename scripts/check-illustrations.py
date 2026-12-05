#!/usr/bin/env python3
# Check one Learn page's illustration components against editorial/FIGURES.md, "Illustrations". Prints one problem per
# line; no output means ok. Run by scripts/check-learn.sh for each page that calls {{ <illustration ... /> }}.
# The image's width (at most 1200 px) is checked by eye, not here.
import os
import re
import sys

page, style_file = sys.argv[1], sys.argv[2]
text = open(page, encoding="utf-8").read()
style = " ".join(open(style_file, encoding="utf-8").read().split())
problems = []
calls = re.findall(r"\{\{\s*<illustration\b(.*?)/>\s*\}\}", text, re.S)
if calls and os.path.basename(page) != "index.md":
    problems.append("uses illustrations but is not a page bundle (<slug>/index.md)")
for call in calls:
    args = dict(re.findall(r'(\w+)\s*=\s*"((?:[^"\\]|\\.)*)"', call))
    name = args.get("src", "?")
    if not re.search(r"\bdir\s*=\s*\{\s*page\.colocated_path\s*\}", call):
        problems.append(f"illustration {name}: needs dir={{page.colocated_path}}")
    for key in ("src", "alt", "caption"):
        if not args.get(key, "").strip():
            problems.append(f"illustration {name}: no {key}=")
    if "src" not in args:
        continue
    if not name.endswith(".webp"):
        problems.append(f"illustration {name}: not a .webp file")
        continue
    bundle = os.path.dirname(page)
    if not os.path.isfile(os.path.join(bundle, name)):
        problems.append(f"illustration {name}: not in the page bundle")
    prov_name = name[: -len(".webp")] + ".prompt.md"
    prov_path = os.path.join(bundle, prov_name)
    if not os.path.isfile(prov_path):
        problems.append(f"illustration {name}: no provenance file {prov_name} beside it")
        continue
    prov = open(prov_path, encoding="utf-8").read()
    for field, pattern in (("Tool", r"^- Tool: \S"), ("Model", r"^- Model: \S"),
                           ("Date", r"^- Date: \d{4}-\d{2}-\d{2}\s*$")):
        if not re.search(pattern, prov, re.M):
            problems.append(f"illustration {name}: {prov_name} has no '- {field}:' line" +
                            (" (YYYY-MM-DD)" if field == "Date" else ""))
    m = re.search(r"^## Prompt\s*$(.*)", prov, re.M | re.S)
    if not m:
        problems.append(f"illustration {name}: {prov_name} has no '## Prompt' section")
    elif not " ".join(m.group(1).split()).startswith(style):
        problems.append(f"illustration {name}: the prompt in {prov_name} does not start with the style prompt, verbatim "
                        "(editorial/illustration-style.txt)")
print("\n".join(problems))
