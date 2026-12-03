# CLAUDE.md: murmur.dance website

The website for murmur (github.com/murmur-dance/murmur). murmur's CLAUDE.md rules apply here too, especially: Scott
decides scope, names, what gets published and when anything is done; no number on the site that did not come from
the murmur repo; sim results stay labelled with their domain; reports are short.

- Content of record lives in murmur. Never hand-copy or edit murmur docs here; `scripts/sync-content.sh` generates
  them at build time. If site content is wrong, fix it in murmur.
- Blog posts publish only when Scott lists them in `published-posts.txt`.
- Served at https://murmur.dance (Pages custom domain set via the Pages API/settings, not a CNAME file: Actions
  deploys ignore one). DNS is Scott's, at Porkbun.
- Third-party code: Zola is pinned by version and sha256 in CI; no themes or JS dependencies.
- Status lives on GitHub: issues with type:/priority:/area: labels on board murmur-dance/projects/1, milestones set by
  Scott. Work goes on a branch with a PR; Scott merges.
- Scratch in `~/.xtmp`, never in the tree.
