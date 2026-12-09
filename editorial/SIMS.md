# Live sims

A live sim is a run of murmur's own simulator in the reader's browser: murmur-sim, compiled to WebAssembly by
murmur's CI (`crates/wasm` in murmur), stepped by a little first-party JavaScript and drawn with WebGPU. There is no
JavaScript physics. A live run is not a result of record: the results of record are the registered runs in murmur's
`docs/EXPERIMENTS.md`. The first sim is on Learn, "Holding still" (murmur.dance#37); the second, "throw-arm-delay", is
on "The throw". `scripts/check-sim.mjs` and `scripts/test-sim.mjs` enforce the parts marked (checked).

## The rules (Scott, 2026-12-05)

- **First-party JavaScript and WebAssembly only, and only on pages that carry a sim.** No npm, no bundler, no
  third-party code, no CDN. Every other page stays JavaScript-free: the script tag comes only from the `sim` component
  (checked on the built site: a page has a `<script>` only if it has a sim block, every script is a module from this
  site's `/sim/`, and the page code imports only `./*.js`).
- **Every sim sits next to its static equivalent:** a figure, a table or text, which stays on the page. Without WebGPU,
  or with JavaScript off, the static equivalent is what the reader gets, plus one line saying why.
- **It starts only when the reader presses Start.** It pauses when scrolled off screen (IntersectionObserver) and
  resumes when it comes back, unless the reader paused it. It honours `prefers-reduced-motion`: no autoplay ever,
  no motion until asked; with reduced motion the rotor blades don't turn and a sim paused off screen waits for Start.
- **It is pinned to a murmur commit and labelled visibly,** from the module's own `sim_info` label: "A live run of
  murmur-sim @ <sha7> in your browser, not a result of record", with the commit linked (checked: `sim_info` names the
  manifest's commit, a clean tree and the ABI, and its label is the one the page extends).

## What is where

| file | what it is |
|---|---|
| `static/sim/murmur-sim-<sha7>.wasm` | the pinned module, murmur's CI artifact, byte for byte (checked: the only `.wasm`) |
| `static/sim/manifest.json` | its commit, sha256, size, ABI version, artifact name and CI run (checked against the file) |
| `static/sim/murmur-sim.js` | loader and ABI: fetch, sha256 check, instantiate with no imports, `sim_abi_version`, `sim_info`, keys, state row |
| `static/sim/stepper.js` | real time: 1,000 sim steps per simulated second, in chunks of 10 (one position update), capped per frame |
| `static/sim/embed.js` | page plumbing: the fallback line, the WebGPU device, the label, the site's colours, reduced motion, off-screen pause |
| `static/sim/drone-view.js` | the WebGPU view: floor grid, drone, rotor discs, setpoint ring, trail, fixed three-quarter camera (a sim may stand it further back) |
| `static/sim/trace-plot.js` | the live trace, canvas 2D, in the marks of `FIGURES.md`, with optional labelled moments (when the motors start) |
| `static/sim/<id>.js` | one sim's page code (`hover-gains.js`, `throw-arm-delay.js`) |
| `static/sim/throw-run.js` | a throw as the page flies it, and its outcome by E9-sim's rule, scored on the record's samples; no DOM, so the tests run it |
| `data/sims.json` | each sim's controls: sliders (ABI key names and ranges), presets, the move or next button, labels and caption |
| `templates/components.html` | the `sim` component |
| `scripts/check-sim.mjs`, `scripts/test-sim.mjs` | the checks, run in CI by `.github/workflows/site.yml` |

The ABI is murmur's `crates/wasm/README.md` at the pinned commit (the artifact carries it as `ABI.md`).
`murmur-sim.js` holds the version it speaks (`ABI_VERSION`), the key names and the state row; they change only with a
module whose ABI they match (checked).

## Placing a sim

Put it right after its static equivalent, under a short `### Try it` heading, with at most a few sentences of
instructions ("Press Start, then Move the target; drag P up until ..."). Keep the page's prose. In the Markdown:

```
{{ <sim id="hover-gains" scenario="hover" fallback="The diagram above shows the same three cases, drawn by hand." /> }}
```

- `id` is the entry in `data/sims.json` and names the script `static/sim/<id>.js`; one block per id on a page.
- `scenario` is murmur-sim's: `hover` (scenario 1, E1-sim) or `throw` (scenario 2, E9-sim). It must match the entry.
- `fallback` says what the static equivalent is. It ends the one line a reader without WebGPU or JavaScript sees.

The build fails on an unknown id, a mismatched scenario or an empty fallback. A page is rendered as a template, so a
literal `{{` in a page still needs `{% raw %}`.

An entry in `data/sims.json` has `scenario`; `title`, `view_label` and `plot_label` (the accessible names of the block
and its two canvases); `plot` (axis name, series and target labels, unit, and optionally `floor`, the zero line's name,
and `mark`, the label of a moment drawn on the trace); `move` (the key the button changes, its two values and both
labels) or `next` (a key the button steps through 0 to `count` - 1, and its label); `sliders` (ABI key, label, min,
max, step, and optionally `show_scale`, shown times this); `presets`; and `caption`. Each slider is a live key (10 and
up), or a key that is fixed once the run has stepped (1-9) with `"restart": true`, and its range sits inside what the
ABI accepts (checked). Changing a restart key, or pressing next, starts the run again from its beginning, and the page
says so on screen: the throw's status line. A preset is murmur's defaults, read from the module at run time, with the
keys it lists changed, so "about right" is `{}` and never goes stale (checked: presets set only slider keys, in range).
Every control a preset changes is a slider the reader can see. A `throw` block also gets a "motors off" flag and a
status line for its restarts and its outcome by E9-sim's rule.

## Labelling and numbers

- The component renders the label from the manifest; the script replaces it with the module's own `sim_info` label
  and links the commit. The full `sim_info` string (commit, tree, rustc, ABI) is the label's tooltip.
- The caption names the scenario and its domain as murmur labels it (E1-sim and E9-sim: ideal-state sim), says the
  airframe is PLACEHOLDER, and says anything the drawing changes (the drone is drawn four times its size).
- A live run is not a result of record, so no number on the page comes from one. The instructions describe what to
  look for ("until the line swings past the dashed target"), not what a live run measured. Numbers in the prose still
  come from the murmur repo, cited, as `LEARN.md` and `AUTHOR_BRIEF.md` say.
- Preset values other than murmur's defaults are the page's choices for showing an idea, and the caption says so in
  words ("a small P with no I"). They are not murmur's gains.

## Updating the pinned module

Ship murmur's CI artifact, never a local build: builds differ in bytes across hosts (murmur#62), and the identity
check in murmur's CI is what ties the artifact to the native simulator.

1. Pick a murmur `main` commit whose CI run passed its `wasm` job, and note the run id:
   `gh run list -R murmur-dance/murmur --branch main --workflow ci.yml`.
2. Download the artifact into an empty scratch directory:
   `gh run download <run> -R murmur-dance/murmur -n murmur-sim-wasm-<commit> -D ~/.xtmp/<dir>`.
   Check `shasum -a 256 murmur-sim-<commit>.wasm` against the artifact's `.sha256` file, and read `BUILD.txt` (the
   tree must be clean) and `ABI.md`.
3. `git rm` the old `static/sim/murmur-sim-<old7>.wasm` and add the new one as `murmur-sim-<new7>.wasm`; one module at
   a time (checked).
4. Update `static/sim/manifest.json`: `file`, `commit`, `sha256`, `bytes`, `abi_version`, `artifact`, `ci_run`.
5. If `ABI.md` changed (a new ABI version, keys or state row), change `murmur-sim.js` to match, and every sim's page
   code and `data/sims.json` entry that uses what changed. `check-sim.mjs` fails until the module, the manifest and
   the JS agree on the version.
6. Run the checks and look at every sim page (below). The PR names both commits and what changed in murmur-sim
   between them that a reader could see.

CI artifacts expire, so the committed copy is the site's own record of what it runs.

## Testing

Before a sim PR is opened:

1. `scripts/sync-content.sh <murmur-checkout> && scripts/check-posts.sh && scripts/check-learn.sh &&
   node scripts/check-sim.mjs && node --test scripts/test-sim.mjs && zola build &&
   zola check --skip-external-links && node scripts/check-sim.mjs public`, all passing. The Node steps use Node's
   built-ins only. `test-sim.mjs` runs the loader and stepper against the pinned module the way the page does: a hover
   for a few simulated seconds at 60 frames a second, a move, finite state that heads for the target, the per-frame
   cap, the loader refusing a wrong sha256 or commit, every slider extreme staying finite, and each preset doing what
   the page says (too strong overshoots more than murmur's gains and wobbles; too weak is slower and doesn't
   overshoot). A new sim adds tests like these for its own presets. For the throw: each preset flying a whole throw
   in real time with finite state and the motors off until its delay, a changed arm delay or throw starting the run
   again from the release, and the outcome: E9-sim's rule on made-up rows, the record's counts and altitudes lost at
   all five delays from the state rows, and at 150 ms the page's own flights recovering 293 of 300.
2. `zola serve`, and look at the sim in a browser with WebGPU, in light and dark, at desktop width and at about
   360 px: Start, Move (or Next throw), each preset, Reset, Pause, scrolling it off screen and back, with reduced
   motion on and off, the console clean.
3. The fallbacks: WebGPU off (the diagram plus "WebGPU is turned off ...") and JavaScript off (the diagram plus "The
   live run needs JavaScript ..."), and nothing of the live panel showing in either.

Headless Chrome can do steps 2 and 3, driven over `--remote-debugging-port` with Node's built-in `WebSocket` (Chrome
DevTools Protocol, no packages). On macOS with Chrome 158 these worked:

- WebGPU on: `--headless=new --enable-unsafe-webgpu` (a real Apple Metal adapter; plain `--headless=new` also had
  one).
- WebGPU off: `--headless=new --disable-gpu` (`navigator.gpu` is there but has no adapter).
  `--disable-blink-features=WebGPU` and `--disable-features=WebGPU` did not turn it off.
- JavaScript off: `Emulation.setScriptExecutionDisabled`. Colour scheme and reduced motion:
  `Emulation.setEmulatedMedia` with `prefers-color-scheme` or `prefers-reduced-motion`. Phone width:
  `Emulation.setDeviceMetricsOverride` (360-375 px wide, scale 2).
- Screenshots: `Page.captureScreenshot` with a clip around `.sim`, after clicking Start and Move through
  `Runtime.evaluate`. Read the PNGs.

Keep each headless session to one page and close Chrome after it: a heavier WebGPU page in headless Chrome on macOS has
hung a machine before (scttfrdmn/webgpu-compute-exploration#32). Scratch, profiles and screenshots go in `~/.xtmp`.
