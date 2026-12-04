# Blog prompts

Prompts to paste into a Claude Code session. The delivery rule is repeated at the top and the bottom on
purpose; keep both copies when forwarding.

## 1. Pointer block for murmur's CLAUDE.md

```markdown
## Blog posts
murmur.dance (repo murmur-dance/murmur.dance), not this repo, owns the blog.
1. Read https://github.com/murmur-dance/murmur.dance/blob/main/editorial/AUTHOR_BRIEF.md. It sets the voice
   (first person, signed by Scott, warts included), the ten required sections and the 2,000-word prose cap.
2. In a throwaway clone of murmur.dance (never a shared working tree), branch `blog-<short-slug>`, copy
   `editorial/_template.md` to `content/blog/<YYYY-MM-DD>-<short-slug>.md`, and run `scripts/check-posts.sh`.
3. Open a PR against murmur-dance/murmur.dance titled `blog: <title>`. Do not merge it or apply `ready-to-publish`:
   Scott approves with that label, and `publish.yml` publishes at most one post every two days.
```

## 2. Drafting a post for an arc

> **Delivery rule: a PR against murmur-dance/murmur.dance, from a throwaway clone. Do not merge or label it.**
>
> Write the blog post for the <arc> arc, murmur sessions NN-MM. Source material: those sessions'
> docs/sessions/NN.md, BUILDLOG entries, docs/EXPERIMENTS.md rows and result sections, and the commits in their
> murmur PRs. Follow editorial/AUTHOR_BRIEF.md exactly: first person, signed by Scott; one arc, told straight
> where a later session changed an earlier finding; the ten required sections in order; every number from those
> sources, with units, domain label and commit SHA; "What didn't work" includes the wrong predictions; "What
> this does not show" carries the sessions' NOT-shown lists. 2,000 words of prose at most.
>
> Steps: `git clone https://github.com/murmur-dance/murmur.dance.git ~/.xtmp/blog-NN && cd ~/.xtmp/blog-NN`;
> `git switch -c blog-<short-slug>`; write `content/blog/<YYYY-MM-DD>-<short-slug>.md` from
> `editorial/_template.md`; `git clone --depth 1 https://github.com/murmur-dance/murmur.git ~/.xtmp/blog-NN-murmur
> && scripts/sync-content.sh ~/.xtmp/blog-NN-murmur` (generates the pages posts link to); `scripts/check-posts.sh`;
> `zola check --skip-external-links`; commit `blog: <title>`; push; `gh pr create --repo
> murmur-dance/murmur.dance --title "blog: <title>"`, with a body giving "Ready for editorial review.", the prose
> word count, the check output, and "Points to check" listing every number and its source. Then
> `rm -rf ~/.xtmp/blog-NN ~/.xtmp/blog-NN-murmur`.
>
> **Delivery rule: a PR against murmur-dance/murmur.dance, from a throwaway clone. Do not merge or label it.**

## 3. Revision pass on a draft PR

> **Delivery rule: push to the existing `blog-<slug>` branch. Do not merge.**
>
> Revise the post in murmur-dance/murmur.dance PR #N following the review comments there. Rules of thumb: under
> 10% over the cap, trim; 25% or more over, split into two posts. Check every number against its source
> again. Reply in the PR with what changed and the new prose word count.
>
> **Delivery rule: push to the existing `blog-<slug>` branch. Do not merge.**

## 4. Correction or update after publication

> **Delivery rule: a new PR on branch `blog-<slug>-correction`. Do not merge.**
>
> Add a dated note to the published post `content/blog/<file>.md` directly after `<!-- more -->`:
> `> **Correction (YYYY-MM-DD).** ...` or `> **Update (YYYY-MM-DD).** ...`. State what was wrong or what changed,
> and link the commit or issue that shows it. Don't change the body. Edit the lead minimally only if the lead
> itself is wrong.
>
> **Delivery rule: a new PR on branch `blog-<slug>-correction`. Do not merge.**
