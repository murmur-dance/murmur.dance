+++
title = "Heading: the number I never registered sinks the throw, and it has to be right to 0.1 rad"
description = "With the tilt estimate inside its spec, throws recovered 12-24% at 150 ms because the release heading estimate was 0.94-1.68 rad off; measured, the heading tolerance is 0.20 rad, or 0.10 rad with tilt at its limit, under half my prediction. Sim only."
authors = ["Scott Friedman"]
weight = 5
[taxonomies]
categories = ["Build log", "estimator", "throw", "sim"]
+++

With the tilt estimate inside its spec, the throws still failed: 12-24% recovered at a 150 ms arm delay, because the
heading estimate was 0.94-1.68 rad off at release (median) and nothing on the drone measures heading. I had already
measured that failure twice and left it out of the prediction. Measured properly, the release heading has to be within
0.2 rad, or 0.1 rad with the tilt error at its limit, less than half what I predicted. Sim only.

<!-- more -->

## The question

In the [hand-model post](/blog/the-estimator-before-the-throw/), an onboard trigger switched the held accelerometer
policy on at the table calibration, and the release tilt estimate stayed inside its 0.2 rad spec through every made-up
pick-up, hold and wind-up. Then every one of the 32 conditions recovered only 36-72 of 300 throws at 150 ms, where the
control gets 293. Why? And once I knew why (session 06), the question that should have been asked sessions earlier
(session 07, [#20](https://github.com/murmur-dance/murmur/issues/20)): how much heading error in the release estimate can
the throws absorb? Session 03 answered that for tilt. Nobody had asked it for heading.

## What the physics suggests

For session 06 I predicted the throws would come out exactly as with no hand phase: 299 / 298 / 293 of 300 at 50 / 100 /
150 ms in all 32 conditions. The physics I wrote was all about tilt.

The physics I should have written is short. The drone has no heading sensor. On the table, the part of the gyro bias
along the drone's up axis is invisible to gravity, so for the 10 s before calibration it integrates straight into
heading. After calibration, the residual's vertical part keeps integrating through the hold. The sim gives the position
loop true position in the true world frame, so a heading error rotates the position loop: it pushes in the wrong
direction. I had seen this twice. The [estimator post](/blog/estimator-during-a-throw/) found that a z-axis gyro bias
alone collapses throws through yaw drift, and the [calibration post](/blog/gyro-calibration-on-the-table/) measured 0.0%
recovery with an uncalibrated yaw-only bias. I wrote neither into the session 06 prediction.

For session 07 I did write physics. Heading, I reasoned, doesn't enter the tilt estimate: the accelerometer only sees "up",
so neither the policy nor the gate can see or correct a heading error, and it stays for the whole flight. The attitude
loop drives the *estimate* to the commanded attitude, so the true horizontal thrust is the command rotated by the heading
error. A linear model of that rotated position loop, with the inner loops as a lag of about 0.09 s, loses stability near
0.9 rad. Below that, the slowest pole's decay rate falls from 2.1 /s at zero to 1.8 at 0.2 rad, 1.2 at 0.5 and 0.47 at
0.75, and settling by 6 s needs about 0.5 /s, so 0.75 rad is marginal. Altitude and tilt don't depend on heading, so the
added failures should be unsettled drift, not crashes.

The pass line: with the throw policy and no tilt error, at least 95% at every arm delay up to 150 ms for every gyro bias
up to 0.05 rad/s, at every heading error up to 0.20 rad. 0.20 because it's the tilt spec, and because 0.17 rad is the
worst calibration residual integrated over a 30 s hold. I predicted a pass, a tolerance of 0.50 rad, flat crashes, and a
tolerance of 0.20 rad with the tilt error at its 0.20 limit.

## The setup

- Session 06 diagnostic, not registered (`bin/held_trigger_diag`): six of the 32 conditions re-flown with the same draws
  (its as-run counts equal the registered rows). It measures the yaw part of the estimate error at release, then turns the
  release truth about vertical to match the estimate's heading, leaving the estimator alone, and flies again.
- Session 07, E9-sim-heading: the estimator-post protocol, with a heading error instead of a tilt error. The initial
  estimate is the true attitude tilted by e_t, then turned by ±psi0 about the world vertical (a random sign per throw,
  the same 300 signs in every cell). psi0 = 0 to 1.50 rad; e_t = 0 for the pass line and 0.20 rad as a reported grid. The
  policy and the plain gate, gyro bias 0, 0.01 and 0.05 rad/s, 300 throws per cell. Controls reproduce E9-sim,
  E9-sim-est, E9-sim-est2 and E9-sim-est3's 0.20 rad rows, or the run is void.
- Session 07 attribution, not registered (`bin/throw_heading_diag`): the same throws with no estimator. The controller
  sees the true attitude through a fixed heading error, so tilt is exact and the heading never drifts.
- Domains: estimated-attitude, ideal-position sim (session 06's also with the PLACEHOLDER hand model); the attribution
  is ideal-state sim with a fixed heading error. Every IMU and airframe number is PLACEHOLDER. Registered before code
  ([3a93cc6](https://github.com/murmur-dance/murmur/commit/3a93cc6c63bb77bacc2295b95834c8c269099ed9)).

## Implementation

The heading error composes on the world side of the tilt error, so the estimate's up is off by exactly e_t and its
heading by exactly psi0
([lib.rs at 4b42e57](https://github.com/murmur-dance/murmur/blob/4b42e57c3152760fd8d3b35235d84d5acea6bec5/crates/sim/src/lib.rs#L235-L242)). The test
checks both angles at attitudes far from level; mutants with the order swapped or a body-frame axis fail it.

```rust
pub fn release_error(axis: V3, e_t: f32, psi: f32) -> Quat {
    let t = tilt_error(axis, e_t);
    if psi == 0.0 {
        return t;
    }
    let (s, c) = ((0.5 * psi).sin(), (0.5 * psi).cos());
    Quat { w: c, x: 0.0, y: 0.0, z: s }.hamilton(t)
}
```

The attribution's attitude source is the truth rotated by a fixed error
([lib.rs at 6dfc582](https://github.com/murmur-dance/murmur/blob/6dfc58206b1b30d7314fc9c6805a8075d6dfae25/crates/sim/src/lib.rs#L325)):

```rust
None => (fixed_err.hamilton(s.q), s.w + gyro_noise),
```

## What didn't work

**Session 06's prediction.** Every throw count missed: 36-72 of 300 at 150 ms instead of 293. The diagnostic measured
the release heading error at 0.94-1.68 rad (median), and with heading aligned the same throws recovered 292-295 of 300.
That the mechanism was one I had measured twice and not written down is the part I'd most like back. A wart on top:
in my first write-up I quoted 36-75 as the 150 ms range. That's the range over all delays; at 150 ms it's 36-72. I caught
it checking a draft against the output and corrected it everywhere before review.

**Session 07's tolerance, and the physics behind it.** The pass line passed, but the tolerance was 0.20 rad, not 0.50. At
b = 0 the policy goes from 293 of 300 at 0.30 rad to 255 at 0.40 and 4 at 0.50. With the tilt error at its 0.20 limit the
tolerance is 0.10, not 0.20. The gate and the combined grid crash as the heading error grows, against my "flat crashes".
The policy fell below the gate in 2 cells.

The mechanism I missed is the one my physics ruled out: heading does reach the tilt estimate. Tilt-estimate error at
8 s (p95, policy, b = 0) rises from 0.005 rad with no heading error to 0.169 at 0.50 rad. With a heading error, the
position loop's correction goes in a rotated direction, the drone keeps accelerating sideways, and accelerometer readings
admitted during that motion pull the tilt estimate off. The attribution run splits the blame: the controller alone holds
the line through 0.75 rad and fails at 1.00, close to where the linear analysis put it. So the controller half of my
physics was right, and the estimator costs most of the margin. Not proven trace by trace, and I didn't separate the
policy's 2 s window from the plain gate that follows it.

I had a warning before the run. A test mutant that flipped the error's sign made a 3 s hover from a tumble end with
0.068 rad of tilt error, which my physics said couldn't happen. I recorded it and left the registration alone, which is
the rule, but I should have taken it more seriously as a forecast. And one claim, "b = 0.01 is within 3 points of b = 0",
went into a commit before I had checked it. It held at 2.3 points; the order was still wrong.

## Numbers

Session 06 diagnostic at [e503a76](https://github.com/murmur-dance/murmur/commit/e503a76783df46a0c0d27b11e329f460cfb40729),
registered run at [be0e22a](https://github.com/murmur-dance/murmur/commit/be0e22a124d44cfc0f21536e8bd00ab3e25acd2b);
estimated-attitude, ideal-position sim, PLACEHOLDER hand model:

| condition (the two ends of six) | heading error at release, p50 / p95 | success at 150 ms, heading aligned |
|---|---|---|
| cal, T_h 0 | 0.940 / 1.928 rad | 295 of 300 |
| spec, T_h 30 s | 1.675 / 3.055 rad | 292 of 300 |

E9-sim-heading, success at 150 ms, `bin/throw_heading` at
[4b42e57](https://github.com/murmur-dance/murmur/commit/4b42e57c3152760fd8d3b35235d84d5acea6bec5), clean, 300 throws per cell; estimated-attitude,
ideal-position sim:

| psi0 (rad) | policy b=0 | policy b=0.05 | gate b=0 | policy, tilt 0.20, b=0 | policy, tilt 0.20, b=0.05 |
|---|---|---|---|---|---|
| 0 | 97.7% | 97.7% | 93.3% | 96.3% | 96.3% |
| 0.1 | 97.7% | 97.7% | 93.3% | 96.0% | 96.0% |
| 0.2 | 97.7% | 96.3% | 91.0% | 95.7% | 93.0% |
| 0.3 | 97.7% | 81.3% | 88.0% | 91.3% | 76.3% |
| 0.4 | 85.0% | 60.3% | 34.7% | 80.0% | 51.7% |
| 0.5 | 1.3% | 38.7% | 2.0% | 6.0% | 36.3% |
| 0.75 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| 1 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |
| 1.5 | 0.0% | 0.0% | 0.0% | 0.0% | 0.0% |

Attribution, ideal-state sim with a fixed heading error, `bin/throw_heading_diag` at
[6dfc582](https://github.com/murmur-dance/murmur/commit/6dfc58206b1b30d7314fc9c6805a8075d6dfae25), lowest of 300 at 50-150 ms:

| psi0 (rad) | 0 | 0.30 | 0.50 | 0.75 | 1.00 | 1.50 |
|---|---|---|---|---|---|---|
| controller alone | 293 | 293 | 291 | 288 | 8 | 0 |

{{ <figure dir={page.colocated_path} src="heading-cliff.svg"
  alt="Throws recovered at 150 ms against release heading error: the policy at tilt error 0 and 0.20 rad, and the controller alone"
  caption="Estimated-attitude, ideal-position sim, 150 ms arm delay, gyro bias 0. With the policy, recovery holds the 95% line to 0.30 rad of heading error with no tilt error, and to 0.20 rad with 0.20 rad of tilt. At 0.50 rad it is 1.3%. The controller alone, with the true tilt and a fixed heading error (ideal-state sim), holds to 0.75 rad. The registered tolerances, 0.20 and 0.10 rad, are set by the 0.05 rad/s bias columns in the table."
  source="murmur@f45fdb8, `cargo run --release -p murmur-sim --bin fig -- heading-cliff`, seeds 42 (initial conditions), 11 (gyro noise), 13 (accelerometer noise), 7 (bias direction), 17 (tilt axis), 61 (heading sign)" /> }}

| result | value | commit |
|---|---|---|
| E9-sim-trigger line | FAIL, 36-72 of 300 at 150 ms in all 32 | be0e22a |
| E9-sim-heading line (psi0 <= 0.20, no tilt error) | PASS, lowest cell 289 of 300 | 4b42e57 |
| heading tolerance, no tilt error / tilt 0.20 / gate | 0.20 rad / 0.10 rad / none | 4b42e57 |

The spec, now on [#20](https://github.com/murmur-dance/murmur/issues/20): at release the heading estimate has to be
within 0.1 rad, together with tilt within 0.2 rad. Session 06's trigger left it at a median of 0.94-1.68 rad, 9-17 times
that. Rows E9-sim-trigger and E9-sim-heading are on the [experiments page](@/experiments.md).

## What this does not show

A heading source, or the error a real one would have: none was built, and choosing one is Scott's call. Whether a real
system has this problem at all depends on where its position frame comes from, which isn't modeled. Resetting heading at
calibration would remove the table drift only if the position frame is defined there too, and it wouldn't touch the
drift during the hold. Heading error that changes in flight, apart from gyro-bias drift, wasn't tried. Real hands, again,
are guesses. Position is perfect, and nothing has touched hardware.

## What's next

- [#20](https://github.com/murmur-dance/murmur/issues/20): the spec is set; the heading source (magnetometer, vision or
  the position estimator) and the frame question stay open.
- [#2](https://github.com/murmur-dance/murmur/issues/2): the heading reference, which now matters before the throw, not
  just after it.
- [#12](https://github.com/murmur-dance/murmur/issues/12): an estimator whose tilt a sideways acceleration doesn't drag
  off would widen the spec. That's the same coupling the estimator post found past 0.2 rad of tilt.

## Takeaway

The release spec I'd been designing to covered tilt only, and the throws failed on heading, which I had watched sink
throws twice before and still didn't put in the prediction. Measured, the heading has to be right to 0.2 rad, or 0.1 rad
with the tilt at its limit, and the trigger delivered about a radian. My linear analysis of the controller was right; my
claim that heading can't reach the tilt estimate was wrong, and that's where most of the margin went. A spec that leaves
out the thing you've seen fail is the wrong spec.
