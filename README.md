# murmur.dance

Website for [murmur](https://github.com/murmur-dance/murmur), an indoor micro-drone ecosystem built in public.
Served at <https://murmur.dance/> by GitHub Pages (custom domain on this repo's Pages settings; the domain is
verified for the murmur-dance org; DNS at Porkbun: apex A/AAAA to the GitHub Pages addresses, `www` CNAME to
`murmur-dance.github.io`).

The content of record lives in the murmur repo. This repo holds only the landing copy, templates and styling;
`scripts/sync-content.sh` generates the experiments table, build log, status and published posts from a murmur
checkout at build time, and fails the build if a source is missing. CI rebuilds on every push here and daily, so
the site follows what has been merged to murmur `main`. The footer names the murmur commit it was built from.

Blog posts are published only when listed in `published-posts.txt` (empty: no posts).

## Run locally

```
git clone https://github.com/murmur-dance/murmur ../murmur-main   # a clean checkout of murmur main
scripts/sync-content.sh ../murmur-main
zola serve                                                       # Zola 0.23.6
```

## License

Apache-2.0. Copyright 2026 Scott Friedman.
