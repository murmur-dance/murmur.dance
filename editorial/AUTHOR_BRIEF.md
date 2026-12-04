# murmur blog: author brief

Every post on murmur.dance follows this brief. Adapted from the trnsci author brief; differences are noted.
The engineering rules in murmur's CLAUDE.md still hold in posts: every number comes from the repo, every
result carries its domain label, and failures stay in.

## Voice

First person, signed by Scott (`authors = ["Scott Friedman"]`). This is one person's build log, so "I"
is right. (trnsci leaves technical posts unsigned; murmur doesn't.)

Fair, objective, self-effacing, and lightly funny when it's earned. It should read like a builder talking to
another builder over coffee. Marketing voice and triumph-narrative voice are both out. So are emoji.

Self-effacement has to be concrete or it gets cut: "I predicted the mechanism and got its size wrong by 5x"
belongs in a post; "I'm no expert" does not.

## Stance

- **Warts included.** The bug, the wrong prediction and the failed pass line are the story, not a detour.
- **Measure, then claim.** "Works" means a number against a pass line written down before the measurement.
- **Label the domain.** `ideal-state sim`, `estimated-attitude, ideal-position sim`, `bench`, `flight`. A sim
  number never stands in for a flight number, and every post says what it does not show.
- **Placeholders stay labelled.** If a number rests on a PLACEHOLDER parameter, the post says so.

## Required sections, in this order (experiment and build posts)

Posts in the `Build log` or `Deep dive` category use these `##` headings, in this order. `scripts/check-posts.sh`
enforces the headings and their order in CI.

1. Lead: 2-3 sentences above `<!-- more -->`, no heading. It becomes the excerpt on the blog index.
2. `## The question`: what was unknown, and why it mattered for the drone.
3. `## What the physics suggests`: the reasoning before the run, and the registered prediction with its
   pass line. (trnsci: "What the architecture suggests".)
4. `## The setup`: protocol, conditions, domain label.
5. `## Implementation`: real code from the repo, not pseudocode, linked at a commit SHA.
6. `## What didn't work`: required. "Nothing" is almost never the right answer. Include wrong predictions.
   End with a named, trackable next step (an issue).
7. `## Numbers`: a table. Every number with units, its domain label, and the commit it came from. Link the
   experiment row in docs/EXPERIMENTS.md.
8. `## What this does not show`: required (murmur rule 5). What the check does not cover.
9. `## What's next`: link the GitHub issues by number.
10. `## Takeaway`: 3-5 sentences.

`Editorial` and `Announcements` posts (why the project exists, plans, opinions) have free structure, but they
still need a lead and `<!-- more -->`.

## Style and length

- **Length: 2,000 words of prose, hard cap.** No minimum; short is fine. Front matter, fenced code, tables,
  HTML comments, image captions and footnotes don't count. `scripts/check-posts.sh` measures prose and fails
  CI above 2,000. Over the cap means split the post into two, not trim the numbers.
- Absolute numbers with units ("93.3% of 300 throws", "0.57 m"), never just "better" or "most".
- Name the subsystem in the title.
- Link the repo at a commit, the experiment row, and the issues. Use relative links (`@/blog/...md`) between
  posts.
- Code samples are Apache-2.0, copyright 2026 Scott Friedman.

## Visuals

Visuals are the main way to stay under the cap. Prefer:
- **Tables** for comparisons. If every cell would carry the same value, make it prose.
- **Plots** as SVG, generated from sim output by a script committed in murmur. The caption names the script,
  commit and seed. Put images in a page bundle (`content/blog/<YYYY-MM-DD>-<slug>/index.md` plus the assets).
- No JavaScript diagram libraries (the site ships no JS). Draw diagrams as SVG if one is needed.
- Use admonition-style callouts sparingly; they drift toward marketing voice.

## Front matter

```toml
+++
title = "The accelerometer lies during a throw"
description = "One sentence for feeds and link previews."
authors = ["Scott Friedman"]
weight = 3
[taxonomies]
categories = ["Build log", "estimator"]
+++
```

- File name: `content/blog/<YYYY-MM-DD>-<short-slug>.md`. Zola takes the date from the file name, and the URL
  from the rest: `/blog/<short-slug>/`. The URL does not follow the title, so a retitle keeps the link.
  (trnsci's URLs follow the title.)
- The date is the session the work happened in, not the publication day.
- `weight` is the post's number in the series (the first post is 0). It sets the order on the blog index
  (newest first), since several posts can share a session date. The next post takes the next free number.
- Categories: one of `Build log`, `Deep dive`, `Editorial`, `Announcements`, plus subsystem names as needed
  (`estimator`, `controller`, `sim`, `throw`, `swarm`, `hardware`, `show`, `acoustics`).

## Submitting: PR only, no direct commits

1. Optional pitch: an issue in murmur-dance/murmur.dance labelled `blog-pitch`, with the title and a
   3-sentence abstract, on the project board.
2. Branch `blog-<short-slug>` in murmur.dance (agents: a throwaway clone, never a shared working tree).
3. Start from `editorial/_template.md` and write the post at `content/blog/<YYYY-MM-DD>-<short-slug>.md`.
4. Check locally. The experiments, build log and status pages that posts link to (`@/experiments.md`,
   `@/log.md`) are generated, not committed, so sync them from murmur main first; without that, `zola check`
   reports broken links:
   ```
   git clone --depth 1 https://github.com/murmur-dance/murmur.git ~/.xtmp/murmur-main
   scripts/sync-content.sh ~/.xtmp/murmur-main
   scripts/check-posts.sh
   zola check --skip-external-links
   ```
5. `gh pr create --repo murmur-dance/murmur.dance --title "blog: <title>"`. The body says "Ready for editorial
   review.", the prose word count, the check results, and a "Points to check" list of every number and where
   it came from. Use "Closes #N" for the pitch issue.
6. **Do not merge it yourself.** Scott reviews in PR comments and merges. Merging publishes: the deploy runs on
   push and the post is live at `murmur.dance/blog/<short-slug>/` within minutes.

A post that lands on main without review is a process miss and gets reverted and replayed through a PR.

## After publication

The body doesn't change. Corrections and updates go in their own PR as a dated note directly after
`<!-- more -->`:

```markdown
> **Correction (2026-12-10).** What was wrong, what is right, and the commit or issue that shows it.
```

Use `Update (YYYY-MM-DD)` for later results that change the reading, such as hardware data superseding a sim
number. If the lead itself is wrong, edit it minimally as well, because the index shows the lead without the note.
