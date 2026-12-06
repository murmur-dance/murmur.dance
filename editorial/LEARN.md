# Learn pages: author brief

The Learn section (`content/learn/`, murmur.dance/learn/) is the slow way into murmur: what is being built, why,
and why each step happens when it does, for a reader who has never met any of it. The blog is the story told to
builders; Learn is the background that lets everyone else read it. This file is the contract for a Learn page, the
way `AUTHOR_BRIEF.md` is for a post. `scripts/check-learn.sh` enforces the parts marked (checked).

## Audience and level

- A reader with a high-school education and curiosity. Assume no coding, no math beyond arithmetic, and no
  mechanics, aerodynamics or electronics.
- Define every term the first time a page uses it, in the sentence that uses it, and add it to the glossary
  (`content/learn/glossary.md`) with a link back to the page that explains it.
- One idea per page. If a page needs a second big idea to make sense, that idea gets its own page first.

## Tone

Friendly, plain and concrete: someone explaining a thing they find interesting to a friend at a kitchen table. Short
sentences, ordinary words, no jargon without a definition. Not condescending: the reader is new to this, not slow.
No marketing voice, no exclamation marks, no emoji.

## The everyday picture comes first

Every idea starts with something the reader has done or seen (balancing a broom, walking a familiar room with eyes
closed, standing on a bathroom scale in a lift), and only then turns to the drone, and then to murmur's version of
it, with the code or record it comes from. If you can't find the everyday picture, you don't have the explanation
yet.

## Shape of a page

- Main text about 800-1,500 words, not counting pop-outs, tables and code.
- A short lead with no heading, then `##` sections. End with where this shows up in murmur and why it comes at this
  point in the project ("why now"), then point to the next page.
- Front matter (checked): `title`, `description` (one sentence, shown in the Learn list), `weight` (the page's place
  on the path; the glossary is 99), `updated = YYYY-MM-DD`. A page with diagrams or illustrations is a
  page bundle, `content/learn/<slug>/index.md`, with its files beside it.
- The glossary and any other reference page set `[extra] reference = true`, which lists it unnumbered after the path.

## "Just enough math" pop-outs

Optional boxes, closed until opened. Skipping every one of them must lose nothing: the main text has to make sense
without them.

```
{% <math title="hover thrust equals weight"> %}
**Weight = mass × g**

- *mass* is ...
{% </math> %}
```

- One equation per pop-out, in bold on its own line, then every symbol explained in words with its unit.
- Then one worked example with everyday numbers, and where it fits, one with murmur's numbers (cited as below).
- Equations in plain text, Unicode (×, ÷, ², −) and `<sub>`/`<sup>` only. No LaTeX, no images of equations.
- The body is Markdown: lists and small tables work. Each tag sits on its own line with a blank line before and after
  (the component's notes in `templates/components.html` say why).

## Code tabs

The `codetabs` component shows the same idea twice, as plain-English pseudo-code (selected by default) and as the
real Rust, in CSS-only tabs. Use it for the one piece of code a page is about, at most once per page.

````
{% <codetabs id="gyro" rust_href="https://github.com/murmur-dance/murmur/blob/<full-sha>/crates/core/src/math.rs#L120-L130"> %}
```text
for each new gyro reading ...
```
<!-- rust -->
```rust
the excerpt, copied verbatim from that file at that commit
```
{% </codetabs> %}
````

- The Rust is copied exactly from murmur at a full 40-character commit SHA, and `rust_href` points at those lines
  (checked: pinned). The tab ends with a link labelled `<file>@<sha7>`.
- The pseudo-code follows the Rust line for line where it can, in words, with short lines (about 40 characters) so it
  fits a phone.
- After the tabs, a sentence or two in the main text says which Rust names match which words.

## Diagrams

Hand-written SVG in the page bundle, placed with the `figure` component, with
`source="Diagram drawn for this page; not data."`. The rules are in `FIGURES.md`, "Diagrams" (checked by
`scripts/check-figures.py`). Real `<text>` labels, simple shapes, readable at phone width.

## Illustrations

Scenes (a hand releasing the drone, a room set up for a show) can be WebP illustrations in the approved style, placed
with the `illustration` component. Never for anything that explains with labels or arrows; that is a diagram. The
rules, the provenance file and the style prompt are in `FIGURES.md`, "Illustrations" (checked by
`scripts/check-illustrations.py`).

## Live sims

A page may carry one live sim: murmur's own simulator running in the reader's browser, next to its static equivalent
(a diagram, a table or text), which stays. Put it under a short `### Try it` heading after that equivalent, with at
most a few sentences of instructions, and no number from the live run in the prose. The rules, the `sim` component and
how to test it are in `SIMS.md`.

## Numbers

The engineering rule holds here unchanged: **no number about murmur's drone unless it comes from the murmur repo**.

- Cite it with the file and the commit, as a link pinned to a full SHA
  (`[crates/sim/src/lib.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/<full-sha>/crates/sim/src/lib.rs#L32-L44)`)
  (checked: every murmur code link is pinned).
- Label it as the repo labels it: PLACEHOLDER, and the domain (sim, IMU-model sim, bench, flight). A sim number
  never stands in for a hardware number.
- Arithmetic on a cited number is fine when the page shows the arithmetic (45 g × 9.81 = 0.44 N).
- Physics constants (g = 9.81 m/s²) and clearly everyday examples (a 1 kg bag of sugar, a scale that reads 2 kg
  heavy) need no citation. Never invent a number about murmur's drone, not even as an example: an example that needs
  numbers uses everyday ones, and they are plainly not the drone's.

## Links

- To blog posts: only posts published on main (in `content/blog/`), by URL, `/blog/<slug>/`, never `@/blog/...`
  (checked both ways). A queued post is named, not linked, until it is published.
- To other Learn pages: `@/learn/<page>.md` or `@/learn/<slug>/index.md`, with `#anchor` where useful; `zola check`
  fails on a missing page or anchor. A planned page that doesn't exist yet is named, not linked.
- To murmur: pinned to a commit, as above.

## Bylines

Start here and How we work are Scott's: `authors = ["Scott Friedman"]`, first person, in the voice of his posts.
Every other Learn page is unbylined and doesn't say "I" (checked: only those two may have `authors`).

## Updated in place

Learn pages describe the project as it is, so they change when it changes. Edit the page itself and set
`updated` to the day of the change; the page shows "Updated <date>" under its title. There are no dated correction
notes on Learn pages (that is the blog's rule, because a post is a record of a moment). Learn pages have no `date`,
so they stay out of the feed. The git history keeps every earlier version.

## The before-you-read box

Every blog post shows a small box under its title: "New here? Start with Start here", the Learn pages that post
leans on, and the glossary. The mapping from post slug to Learn pages is `data/before-you-read.toml`. A mapped page
that does not exist fails the build, so map a post only to pages already on main. Change the mapping in its own PR,
never in a post PR: `publish.yml` refuses a post PR that changes anything but its post. A post that isn't mapped still
gets the box, without the list.

## Review, before a Learn PR is opened

1. Work on a `learn-<slug>` branch in a throwaway clone. One page, or a few closely related ones, per PR.
2. `scripts/sync-content.sh <murmur-checkout> && scripts/check-posts.sh && scripts/check-learn.sh && zola build &&
   zola check --skip-external-links`, all passing.
3. Look at every new or changed page in light and dark (the site follows `prefers-color-scheme`), at desktop width and
   at phone width (about 360 px): each pop-out open and closed, both code tabs, every diagram, and the page with CSS
   off (both code blocks should show).
4. List every claim about murmur in the PR body with the file and commit it rests on. The website coordinator routes
   that list to an engineering session for an accuracy review against murmur's code; a claim the code doesn't support
   is rewritten or cut.
5. Scott decides what is done and merges.

## Roadmap

The path so far, and the pages planned after it. Only pages that exist are linked from the site.

1. Start here (Scott's)
2. How a quadcopter flies
3. What the drone can feel
4. Which way is up: attitude estimation, combining the gyro and the accelerometer
5. Holding still: feedback control
6. Practising in a simulator
7. The throw
8. Where am I? Dead reckoning, Lighthouse and the Kalman filter
9. Measuring the real thing
10. How we work (Scott's): registration before code, pass lines, tests that test the tests, the git history as lab
    notebook, the Claude sessions
11. Reading the code in the posts

Reference: Glossary.
