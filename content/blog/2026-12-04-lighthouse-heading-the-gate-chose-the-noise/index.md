+++
title = "Lighthouse heading: the fit passed, its own gate was choosing the noise, and fixed it holds to 5x the sweep noise"
description = "A PLACEHOLDER Lighthouse yaw fix put the release heading inside its 0.1 rad spec (p95 0.037 rad) and the throws passed, but at 4x the sweep noise the fit's sd gate kept a biased subset of fixes (0.282 rad); evaluated at the prior point instead, the gate holds the spec to 5x and stops at 6x. Sim only."
authors = ["Scott Friedman"]
weight = 7
[taxonomies]
categories = ["Build log", "estimator", "sim"]
+++

I gave the drone a heading source, a simulated Lighthouse receiver fused into the attitude estimate, and the release
heading came in at 0.037 rad (p95) against a 0.1 rad spec, with the throw line passing in all 48 conditions. Then the
stress rows failed, and the reason was in my own fit: its quality gate was choosing which noise to believe. With the gate
moved to a point the noise can't reach, the fit meets the spec up to 5 times the sweep noise and stops at 6. Sim only;
every Lighthouse number is a PLACEHOLDER.

<!-- more -->

## The question

The [heading post](/blog/heading-the-number-i-never-registered/) ended with a spec and no sensor: at release the heading
estimate has to be within 0.1 rad, together with tilt within 0.2 rad, and the onboard trigger left it a radian off.
Scott chose Lighthouse as the heading source on [#20](https://github.com/murmur-dance/murmur/issues/20). Session 11
([#29](https://github.com/murmur-dance/murmur/issues/29)) asked two things: is the release estimate inside the spec across
the hand range, and does the throw line hold end to end, with the
[release detector](/blog/release-detector-hand-or-free-fall/) deciding when to arm? Session 13
([#30](https://github.com/murmur-dance/murmur/issues/30)) asked the question session 11 left: how much sweep noise and how
small a receiver can the fit take before it leaves the spec, and what stops it?

## What the physics suggests

Two base stations sweep the room; each reports two angles to every photodiode it sees. The receiver is four photodiodes
at the corners of a 30 x 15 mm rectangle on top of the drone. The fit takes tilt from the estimate and solves for the
receiver's position (a nuisance) and one turn about vertical, by Gauss-Newton on the angle residuals. Two gates guard it:
chi-square per degree of freedom at most 9, and the fit's predicted sd of the turn at most 0.3 rad. Each accepted fix
turns the estimate by 5% of its turn, which leaves "up" alone, so the tilt estimate can't be hurt.

Face-on, a turn moves each photodiode across the line of sight by its lever arm times the turn, so one fix has an sd of
about sigma x range / lever arm: 5e-4 x 2.78 / 0.0335 = 0.041 rad at the hand. With obliquity and the position nuisance,
0.044-0.057 rad. Filtered at 5% per fix, the steady-state noise is 0.16 of that, about 0.01 rad. The larger term is
lag: before calibration the estimate turns at the vertical part of the gyro bias, and a proportional fix holds that at
a lag of up to 0.04 rad.

Session 11's prediction: (a) heading p95 0.03-0.06 rad, PASS; (b) at least 290 of 300 throws in every condition, PASS.
At 4x the sweep noise, borderline, 0.07-0.11. With the receiver a third the size, 0.06-0.09. At 20x the noise, every fix
has sd near 1 rad, so the gate rejects all of them and the run is identical to Lighthouse off.

For session 13 I wrote down the scaling I should have used the first time. The fit sees angles in units of the receiver's
angular size, so noise and baseline enter only as m = (sigma / 5e-4) x (30 mm / baseline). A third of the baseline is
m = 3. Session 11's misses had the ratio 3 : 4 between those two rows, and so did their per-fix sd. Then the two defects
(next section but one) and where the fixed fit should stop. With the sd gate evaluated at the prior point, a sweep passes
while m times its nominal sd is at most 0.3 rad. Three-photodiode hand sweeps pass 94%, 72%, 39%, 12% and 0% of the time
at m = 2, 3, 4, 5 and 6. The level table passes everything to m = 5, about half its headings at 6, and nothing at 8. So I
predicted a pass to m = 4 (0.07-0.10 at m = 4, the softest call), some conditions failing at m = 5, all at m = 6, and
m = 8 equal to Lighthouse off.

## The setup

- Session 08's 48 throw conditions (a grid over four hand-motion parameters), 300 throws each, its draws and
  seeds. The drone sits level on the table for 10 s, is turned and picked up, held, wound up and released. One photodiode
  in four is covered by the hand while held. No sweeps are used for 0.3 s after release (a stand-in for losing sync in
  the tumble).
- The fit runs on the table, in the hand and in flight. Line (a): release heading p95 at most 0.1 rad and tilt p95 at
  most 0.2 rad in all 48. Line (b): at least 285 of 300 in all 48, armed by the D3 release detector and by the timer at
  50, 100 and 150 ms.
- Session 13 keeps session 11's lines and adds three: sigma x 4 and rectangle / 3 meet (a) in all 48, and sigma x 20 has
  0 fixes and every throw's release heading and tilt bit-equal to Lighthouse off. Control C7: session 11's fit, in the new
  binary, reproduces session 11's numbers, or the run is void.
- Domains: (a) IMU- and Lighthouse-model sim; (b) estimated-attitude, ideal-position sim. Every hand, IMU, airframe,
  detector and Lighthouse number is PLACEHOLDER, including sigma = 5e-4 rad and the 30 mm receiver. Registered before any
  code: E9-sim-lh at [1dbf65f](https://github.com/murmur-dance/murmur/commit/1dbf65f9b648608b99ba188ea9792a7fd38c7f58),
  E9-sim-lh2 at [8e46f21](https://github.com/murmur-dance/murmur/commit/8e46f2182ceb672ddd4fb5791f55f99de25a727e).

## Implementation

Session 11's fit computed the turn's sd at the solution, and clamped a failed inverse to zero
([lighthouse.rs at d00a4e4](https://github.com/murmur-dance/murmur/blob/d00a4e4c6a12c2c3db80714f3957ba2404646d50/crates/core/src/lighthouse.rs#L238-L239)):

```rust
let sd = fp.sigma * libm::sqrtf(inv.max(0.0));
let pass = chi2 <= fp.max_chi2 && sd <= fp.max_sd; // false for NaN
```

The gated fit, a new function beside it (session 11's is unchanged and is the control), takes the sd at the prior point:
the start position and turn 0, with the photodiodes this sweep saw. J^T J doesn't depend on the measured angles, so this
gate can't see the noise. After the same Gauss-Newton, the inverse at the solution must be finite and positive, and the
fitted position within 1 m of the start
([lighthouse.rs at 0e8abf5](https://github.com/murmur-dance/murmur/blob/0e8abf57544c9e62a1732a964b4c8c4ba8ab42bf/crates/core/src/lighthouse.rs#L287-L338)):

```rust
let (a0, _, _) = normal_eq(st, &c[..m], &meas[..m], p0, 0.0);
let inv0 = solve4(a0, [0.0, 0.0, 0.0, 1.0]).map_or(f32::NAN, |x| x[3]);
if !(inv0 > 0.0 && inv0.is_finite()) {
    return Err(Reject::PriorSd);
}
let sd0 = fp.sigma * libm::sqrtf(inv0);
let informative = sd0 <= fp.max_sd; // false for NaN
if !informative {
    return Err(Reject::PriorSd);
}
// ... the same multi-start Gauss-Newton and chi-square gate ...
if !(inv > 0.0 && inv.is_finite()) {
    return Err(Reject::Inverse);
}
let near = (p - p0).norm() <= MAX_JUMP; // false for NaN
if !near {
    return Err(Reject::Position);
}
```

A test holds one geometry fixed and checks that the gate's decision doesn't change over 50 noise draws at 40 poses; the
mutant that moves the gate back to the fitted point fails it.

## What didn't work

**Session 11's stress rows.** The main lines landed, and three stress rows missed. At 4x the sweep noise the worst
heading p95 was 0.282 rad, failing (a) in all 48 conditions, against my 0.07-0.11. A third-size receiver gave 0.210, also
failing in all 48, against 0.06-0.09. At 20x the noise about 6 table fixes per throw passed both gates, so the run was
not Lighthouse off: 68 of 300 at worst, against off's 58-60. The per-fix sd itself landed at both (0.196-0.198 against my
0.20; 0.150-0.152 against 0.15), so the scatter wasn't the problem.

**Defect 1, the clamp.** A fit whose normal equations didn't invert got sd 0, which passes an "at most 0.3" gate, and
nothing checked where the fit put the receiver. At 20x noise, fits 3.7e7 m away were accepted. I had a gates test in
session 11. It didn't reach this case.

**Defect 2, the gate selecting.** Fixing the clamp and gating the position (in scratch, after session 11's run) only moved
4x to 0.182 and the small receiver to 0.192. The rest was a bias per pose. The sd at the fitted point depends on the
fitted range and turn, so a noise draw that fits the receiver nearer or more face-on predicts a smaller sd. Near the
0.3 rad gate, the gate keeps a one-sided set of draws, and their mean isn't the truth. The hand holds a pose for 2 s, five
to ten time constants of the 5% filter, so the estimate converges onto that mean. At a fixed pose, 4x noise, 3 photodiodes, the
p95 of the per-pose mean turn was 0.642 rad as built, and 0.094 with the sd gate removed and failed inverses rejected. In the throw, the 4x error was
born in the hand: heading p95 0.068 rad at table end, 0.136 after pick-up, 0.241 at the end of the hold.

**Session 13's own misses.** Three of the m rows missed. At m = 2 the worst p95 was 0.074, not 0.04-0.06; from m = 2 to 5
it barely moves (0.074-0.089), so m = 5 passed in all 48 where I said some would fail. I scaled the noise floor with m,
and the worst accepted fixes are capped by the 0.3 rad gate instead, which is my hypothesis for the flat stretch, not a
checked mechanism. At m = 8 I said "equal to Lighthouse off"; it got 32 flight fixes per throw and 96 of 300 against
off's 58. My limit statement used the hand's geometry and forgot that the drone flies nearer the stations.

**Process.** I ran `cargo fmt` on one file and it reformatted the whole workspace, 51 files, inherited acceptance tests
included; the project isn't rustfmt-formatted. I restored every file from the last commit. My first probe of the x20
line was voided by C7 and tested nothing; the second opened the prior gate in the fit itself, and the line failed in all
48, as it should. Two mutants survived my first test set until I added a sixth test. And the registered run wasn't a
command I typed: my identity script runs every binary at the new commit, which now included the new one, so that was the
one run. Next: [#34](https://github.com/murmur-dance/murmur/issues/34), measure the sweep noise and the receiver.

## Numbers

E9-sim-lh: `bin/throw_lh` at [d00a4e4](https://github.com/murmur-dance/murmur/commit/d00a4e4c6a12c2c3db80714f3957ba2404646d50),
clean, run once. E9-sim-lh2: `bin/throw_lh2` at
[0ebe283](https://github.com/murmur-dance/murmur/commit/0ebe283e4479648a5f942132019c609a4758023f), clean, run once. 48
conditions, 300 throws each; (a) IMU- and Lighthouse-model sim, (b) estimated-attitude, ideal-position sim.

| result | session 11's fit | gated fit (session 13) |
|---|---|---|
| (a) release heading p95, main | 0.032-0.037 rad, PASS | 0.031-0.037 rad, PASS |
| (b1) D3-armed, every condition | 298 of 300, PASS | 298 of 300, PASS |
| sigma x 4, worst heading p95 | 0.282 rad, fails in 48 | 0.081 rad, PASS |
| rectangle / 3, worst heading p95 | 0.210 rad, fails in 48 | 0.077 rad, PASS |
| sigma x 20, fixes accepted | about 6 per throw on the table | 0, bit-equal to Lighthouse off, PASS |
| rejects per 1,000 sweeps at 4x, prior sd / position | (no such gates) | 50.0 / 68.0 |

Lighthouse off on the same path: release heading p50 1.140-1.145 rad, (b1) 58-60 of 300.

{{ <figure dir={page.colocated_path} src="lh-noise-reach.svg"
  alt="Worst release heading p95 over 48 conditions against the sweep-noise multiplier m, log-log, for the gated fit and session 11's fit, with the 0.1 rad spec"
  caption="IMU- and Lighthouse-model sim, every Lighthouse number PLACEHOLDER. The gated fit stays under the 0.1 rad spec to 5x the sweep noise (0.089 rad) and jumps to 1.53 rad at 6x, where the level table passes the gate in only some headings. Session 11's fit fails at 3x and 4x; at 1x it is under the gated fit's point (both 0.037 rad) and at 20x just above it (1.942 against 1.915). At 20x the gated fit is Lighthouse off."
  source="murmur@0f7b131, `cargo run --release -p murmur-sim --bin fig -- lh-noise-reach`, seeds 42 (initial conditions), 7 (bias direction), 43 (hand), 53 (motion), 31 / 37 (pre-release), 11 / 13 (flight), 71 (post-release gyro), 67 (cover), 73 (boot heading), 79 / 83 (Lighthouse)" /> }}

The values in the figure, worst heading p95 over the 48 conditions (m = 3 for session 11 is the third-size receiver):

| m | gated fit | session 11's fit | gated: table / held / flight fixes per throw |
|---|---|---|---|
| 1 | 0.037 rad | 0.037 rad | 1000 / 156 / 769 |
| 2 | 0.074 rad | | 996 / 145 / 767 |
| 3 | 0.078 rad | 0.210 rad | 968 / 118 / 745 |
| 4 | 0.081 rad | 0.282 rad | 920 / 76 / 695 |
| 5 | 0.089 rad | | 867 / 23 / 655 |
| 6 | 1.531 rad | | 338 / 0 / 379 |
| 8 | 1.915 rad | | 0 / 0 / 32 |
| 20 | 1.915 rad | 1.942 rad | 0 / 0 / 0 |

Rows E9-sim-lh and E9-sim-lh2 are on the [experiments page](@/experiments.md).

## What this does not show

A real Lighthouse. LH2's two slanted sweep planes and the time between them, sync loss in a tumble, reflections and the
airframe shadowing its own photodiodes aren't modelled, and sigma = 5e-4 rad is a guess, so "5x" is five times a guess.
The 30 mm receiver isn't a design. Position is ideal: the fit starts at the true position, so the 1 m position gate is
checked against the truth here; on hardware it would be checked against a position estimator that isn't built. The hand
doesn't move the receiver before release. Why the curve is flat from 2x to 5x is a hypothesis. And nothing has touched
hardware.

## What's next

- [#34](https://github.com/murmur-dance/murmur/issues/34): the bench kit. Sweep noise and receiver baseline go on it
  together, since only their ratio m matters here; the next session ranks every PLACEHOLDER by how much margin it eats.
- [#29](https://github.com/murmur-dance/murmur/issues/29): Lighthouse as the heading source stays open for Scott.
- [#20](https://github.com/murmur-dance/murmur/issues/20): the spec this meets in sim, and the position frame question.

## Takeaway

Lighthouse put the release heading inside its spec on the first try, and the throws passed. The stress rows failed
because my fit's quality gate looked at the same noise it was judging, so it kept the draws that flattered it and the
filter averaged them into a bias. Evaluated at the prior point, the gate can't see the noise, and the fit holds the spec
to 5x the sweep noise and then stops abruptly, at 6x. I got the reach right in shape and wrong in detail at three of the
noise levels, and the last miss came from forgetting that a drone in flight is closer to the stations than one in my hand.
