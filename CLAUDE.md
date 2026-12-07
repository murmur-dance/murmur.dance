# CLAUDE.md: murmur.dance website

The website for murmur (github.com/murmur-dance/murmur). murmur's CLAUDE.md rules apply here too, especially: Scott
decides scope, names, what gets published and when anything is done; no number on the site that did not come from
the murmur repo; sim results stay labelled with their domain; reports are short.

- Experiments, build log and status are content of record in murmur. Never hand-copy or edit them here;
  `scripts/sync-content.sh` generates them at build time. If they are wrong, fix them in murmur.
- The blog lives here (`content/blog/`), following `editorial/AUTHOR_BRIEF.md`: one PR per post on a
  `blog-<slug>` branch, from a throwaway clone. Never merge a post PR or apply the `ready-to-publish` label:
  Scott approves with the label, and `publish.yml` publishes at most one post every two days.
  Corrections after publication are dated notes in their own PR; the body is not rewritten. Every number in a
  post comes from the murmur repo with its domain label and commit.
- Learn pages (`content/learn/`) follow `editorial/LEARN.md`: background for new readers, updated in place (an
  `updated` date, no dated notes), every number about the drone from the murmur repo with its commit, links only to
  published posts. `scripts/check-learn.sh` checks them in CI. The blog's before-you-read box reads
  `data/before-you-read.toml`; change it in its own PR, never in a post PR.
- Served at https://murmur.dance (Pages custom domain set via the Pages API/settings, not a CNAME file: Actions
  deploys ignore one). DNS is Scott's, at Porkbun.
- Third-party code: Zola is pinned by version and sha256 in CI; no themes.
- JavaScript and WebAssembly (`editorial/SIMS.md`): first-party only, and only on pages that carry a live sim. No
  npm, no bundler, no third-party code, no CDN. Every other page stays JavaScript-free: the script tag comes only from
  the `sim` component. Every sim sits next to its static equivalent (a figure, a table or text), which is what a reader
  without WebGPU or JavaScript gets, plus one line saying why. A sim starts only when the reader presses Start, pauses
  off screen and honours prefers-reduced-motion. It runs a murmur-sim module pinned to a murmur commit (murmur's CI
  artifact, never a local build; `static/sim/manifest.json`) and is labelled from the module's `sim_info`: "a live run
  of murmur-sim @ <sha7> in your browser, not a result of record". `scripts/check-sim.mjs` and
  `scripts/test-sim.mjs` check this in CI.
- Status lives on GitHub: issues with type:/priority:/area: labels on board murmur-dance/projects/1, milestones set by
  Scott. Work goes on a branch with a PR; Scott merges.
- Scratch in `~/.xtmp`, never in the tree.
