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

## What a post covers

A post tells one story arc: a question followed through however many sessions it took, to a result worth reading
(a pass line met or missed, a wrong prediction that changed the plan, a finding that sets the next question). It
is not a session report. murmur's `BUILDLOG.md` and `docs/sessions/NN.md` are the per-session record; the blog
is the edited version. A session doesn't need a post of its own, and an arc that is still open can wait for its
result. When a later session changes or limits an earlier finding, the arc post tells it straight. Correction
notes are for posts that are already published.

## Required sections, in this order (experiment and build posts)

Posts in the `Build log` or `Deep dive` category use these `##` headings, in this order. `scripts/check-posts.sh`
enforces the headings and their order in CI.

1. Lead: 2-3 sentences above `<!-- more -->`, no heading. It becomes the excerpt on the blog index.
2. `## The question`: what was unknown, and why it mattered for the drone. Include one "why now" sentence: why this
   question comes at this point in the project, rather than earlier or later.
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
- Link the repo at a commit, the experiment row, and the issues.
- Link the Learn page for a concept on its first use in a post, so a new reader has somewhere to go:
  `[accelerometer](@/learn/what-the-drone-can-feel/index.md)`. Learn pages are never renamed, so the `@/` form is
  right for them, and `zola check` fails on a broken one. Link only Learn pages that are on main (`editorial/LEARN.md`).
- Link another post by its URL, `/blog/<short-slug>/`, never `@/blog/<file>.md`. The file name changes on the day
  a post is published, and the URL never does. Link only to posts with a lower weight: they go out first. The
  publish workflow refuses to publish a post whose post links don't resolve on the site it builds.
- Code samples are Apache-2.0, copyright 2026 Scott Friedman.

## Visuals

Tables and figures carry the result wherever they fit, and they're also the main way to stay under the cap.
`editorial/FIGURES.md` is the contract.
- **Tables** for comparisons, and for any number meant to be read exactly. If every cell would carry the same
  value, make it prose.
- **Figures** when the result has a shape: a sweep with a cliff, a distribution, a time series, a before and
  after. Use an SVG generated by a script committed in murmur, placed with the `figure` component in a page
  bundle. The caption states the finding, and `source=` names the command, the commit and the seeds. Every
  plotted value also appears in a table in the post.
- No JavaScript (the site ships none). Draw diagrams as SVG under the same contract.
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
  from the rest: `/blog/<short-slug>/`. The URL follows neither the title nor the date, so a retitle or a new
  date keeps the link. (trnsci's URLs follow the title.)
- The date is the publication date. Open the PR with the day you write it; the publish workflow renames the file
  to the day it goes out. The sessions and commits a post draws on are named in the post.
- `weight` is the post's number in the series (the first post is 0). It sets the order on the blog index
  (newest first) and the publication order (the lowest approved weight goes out first). The next post takes the
  next free number; regrouping drafts renumbers them.
- Categories: one of `Build log`, `Deep dive`, `Editorial`, `Announcements`, plus subsystem names as needed
  (`estimator`, `controller`, `sim`, `throw`, `swarm`, `hardware`, `show`, `acoustics`).

## The before-you-read box

Every post shows a small box under its title pointing new readers to Start here, to the Learn pages the post leans on,
and to the glossary (`templates/page.html`). Nothing in the post changes for it: the box reads
`data/before-you-read.toml`, which maps a post's slug to Learn pages. Change that mapping in its own PR, never in a post
PR, because `publish.yml` refuses a post PR that changes anything but its post. A mapped page has to exist on main, or
the build fails.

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
6. **Do not merge it, and never apply the `ready-to-publish` label.** Scott reviews in PR comments and approves
   by applying the label. Publishing is then scheduled (next section).

A post that lands on main without review is a process miss and gets reverted and replayed through a PR.

## Publishing

At most one post goes out every two days. `.github/workflows/publish.yml` runs daily at 15:17 UTC. If no post has
been added to main in the last two days (UTC dates), it takes the open `ready-to-publish` PR with the lowest
weight, renames the post to that day's date, builds and checks the site as it will be after the merge, merges the
PR and deploys. The post is then live at `murmur.dance/blog/<short-slug>/` and in the feed. Nothing without the
label is published.

It stops without publishing, and the run fails so it shows, when the next labelled PR:
- changes anything besides its one post;
- has no passing `build` check;
- has a commit, push or check re-run after the label was applied. The approval covers what Scott reviewed, so
  he re-applies the label.

Scott holds a post by removing the label, and publishes early by running the workflow by hand with `dry_run`
off (a manual run defaults to a dry run that only reports). A post he merges by hand counts toward the cadence;
rename it to the publication date first.

## After publication

The body doesn't change. Corrections and updates go in their own PR as a dated note directly after
`<!-- more -->`:

```markdown
> **Correction (2026-12-10).** What was wrong, what is right, and the commit or issue that shows it.
```

Use `Update (YYYY-MM-DD)` for later results that change the reading, such as hardware data superseding a sim
number. Adding a figure or table to a published post is an update too: it gets its own PR, and an
`Update (YYYY-MM-DD)` note says what was added. No number or claim changes. Converting the post to a page bundle
for its figures keeps the URL. If the lead itself is wrong, edit it minimally as well, because the index shows the lead without the note.
