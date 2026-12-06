# murmur.dance

Website for [murmur](https://github.com/murmur-dance/murmur), an indoor micro-drone ecosystem built in public.
Served at <https://murmur.dance/> by GitHub Pages (custom domain on this repo's Pages settings; the domain is
verified for the murmur-dance org; DNS at Porkbun: apex A/AAAA to the GitHub Pages addresses, `www` CNAME to
`murmur-dance.github.io`).

The content of record lives in the murmur repo. This repo holds only the landing copy, templates and styling;
`scripts/sync-content.sh` generates the experiments table, build log and status from a murmur
checkout at build time, and fails the build if a source is missing. CI rebuilds on every push here and daily, so
the site follows what has been merged to murmur `main`. The footer names the murmur commit it was built from.

Blog posts live here, in `content/blog/`, one pull request per post. An open PR is a draft. Scott approves a
post with the `ready-to-publish` label, and `.github/workflows/publish.yml` publishes at most one every two days,
lowest weight first. The process, voice and required sections are in `editorial/AUTHOR_BRIEF.md` (template
`editorial/_template.md`, agent prompts `editorial/PROMPTS.md`); `scripts/check-posts.sh` enforces the
structure and the 2,000-word prose cap in CI. Feed: <https://murmur.dance/atom.xml>.

Learn pages live in `content/learn/`: background for readers new to drones, read in order, updated in place. The
brief is `editorial/LEARN.md`, and `scripts/check-learn.sh` checks them in CI. Each blog post shows a "Before you
read" box pointing to the Learn pages it leans on, mapped in `data/before-you-read.toml`.

A few pages carry a live sim: murmur's own simulator, compiled to WebAssembly in murmur's CI and pinned to a commit,
running in the reader's browser and drawn with WebGPU, next to a static figure that is what readers without WebGPU
or JavaScript get. Those pages are the only ones with JavaScript, all of it first-party. The rules, and how to update
the pinned module, are in `editorial/SIMS.md`.

## Run locally

```
git clone https://github.com/murmur-dance/murmur ../murmur-main   # a clean checkout of murmur main
scripts/sync-content.sh ../murmur-main
scripts/check-posts.sh
scripts/check-learn.sh
node scripts/check-sim.mjs && node --test scripts/test-sim.mjs   # live sims; Node built-ins only
zola build && zola check --skip-external-links
node scripts/check-sim.mjs public
zola serve                                                       # Zola 0.23.6
```

## License

Apache-2.0. Copyright 2026 Scott Friedman.
