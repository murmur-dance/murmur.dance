+++
title = "Estimator: how wrong can the attitude estimate be when the drone leaves my hand? (0.2 rad, not the 0.3 I predicted)"
description = "The throw-mode accelerometer rule keeps 96.3% recovery at 150 ms with a 0.2 rad release tilt error and falls to 69-73% at 0.3 rad, below the 0.3 rad tolerance I predicted. Estimated-attitude, ideal-position sim."
authors = ["Scott Friedman"]
weight = 5
[taxonomies]
categories = ["Build log", "estimator", "throw", "sim"]
+++

The throw-mode accelerometer rule from the last post passed, but only because the simulator started every throw
with the attitude estimate exactly right. When I started the estimate off by up to 0.5 rad of tilt, it held the
pass line out to 0.2 rad and fell apart past that, sooner than I predicted. Estimated-attitude, ideal-position sim.

<!-- more -->

## The question

Last time's rule trusts the estimate: for two seconds after the motors arm, the accelerometer only gets in if it
agrees with where the estimator already thinks up is. In the sim the estimate starts at the true attitude at
release, so trusting it was safe. On a real drone the estimate at release comes out of the throw itself, a hand
shoving the airframe around, and the accelerometer is at its least trustworthy right then. So: how wrong can the
release estimate be before the rule stops working? And does the old plain 1 g check do any better? That was issue
[#8](https://github.com/murmur-dance/murmur/issues/8).

## What the physics suggests

A rough hand-throw number first. A 0.5 g sideways push while the drone is still in my hand makes the accelerometer
read 1.12 g, inside the 0.15 g gate, pointing 0.46 rad away from true up. At the filter's correction gain that
drags the estimate about 0.09 rad off in a tenth of a second. So errors around 0.1 rad are plausible, and 0.1 rad
is also the rule's own threshold. That became the pass line: the old pass line (at least 95% of throws recovered at
every arm delay up to 150 ms, for gyro bias up to 0.05 rad/s) has to hold at every release error up to 0.10 rad.

Then the reasoning that turned out to be wrong. After arming, the controller levels the *estimate*, so a drone
with a tilt error e0 ends up truly tilted by e0 and slides sideways. Its accelerometer reads thrust along its own
up axis, which agrees with the estimate, so it learns nothing. Only once the position loop has tilted it back far
enough to stop the slide is the airframe truly level. Then the accelerometer disagrees with the estimate by e0,
and the rule lets that in only if e0 is at most 0.1 rad. Above that, I reasoned, the rule locks the accelerometer
out until the two-second window closes, the plain gate takes over and fixes the error, and the drone flies back.
Settling is scored 6 to 8 s after release, so a lockout should cost time, not success, as long as the position
loop can push back hard enough: up to 0.39 rad of error at its 4 m/s² limit.

I predicted a pass, a tolerance of 0.3 rad (holds at 0.3, fails at 0.5), and the rule beating the old gate
everywhere up to 0.3.

## The setup

- Domain: estimated-attitude, ideal-position sim. Position and velocity are still perfect.
- The same 300 throws, seeds, gyro-bias conditions (0, 0.01, 0.05 rad/s), IMU placeholders, estimator gains and
  rule settings as last time. Nothing about the estimator changed.
- New: at release the estimate is the true attitude tilted by e0 = 0, 0.05, 0.10, 0.15, 0.20, 0.30 or 0.50 rad
  about a random horizontal axis. Every condition uses the same 300 axes, so the cells are paired. It's a pure
  tilt error, with no heading error.
- Each cell runs twice, once with the rule and once with the old gate.
- Three controls in the same binary: true attitude has to reproduce the original throw results, and at e0 = 0 the
  rule and the gate have to reproduce their own earlier numbers. A mismatch voids the run before any e0 above zero
  gets simulated.
- Registered before any code
  ([8c60476](https://github.com/murmur-dance/murmur/commit/8c6047610667f819c6cdc2dce4ada9ac715f73c6)).

## Implementation

The error is applied in the world frame, so "up" moves by exactly e0 and heading doesn't change
([lib.rs at 265a1d6](https://github.com/murmur-dance/murmur/blob/265a1d67284ffb5631c5c3d973a29bc99d3eb3ba/crates/sim/src/lib.rs#L222-L231)):

```rust
pub fn tilt_error(axis: V3, e0: f32) -> Quat {
    let h = V3::new(axis.x, axis.y, 0.0).normalized();
    let (s, c) = ((0.5 * e0).sin(), (0.5 * e0).cos());
    Quat { w: c, x: h.x * s, y: h.y * s, z: 0.0 }
}
pub fn estimate_start(init_err: Quat, q_true: Quat) -> Quat {
    init_err.hamilton(q_true)
}
```

The order of that last product is easy to get backwards. Applied in the body frame, the error would move "up" by
a different amount and smuggle in heading error. The test checks the angle at attitudes far from level, and a
mutant with the order swapped fails it.

## What didn't work

My tolerance. It was 0.2 rad, not 0.3. At 0.3 rad recovery at 150 ms fell to 69.0-73.3%, and at 0.5 rad to zero.

My physics was wrong in a specific way. I said a lockout costs time, not success, and that the plain gate cleans
up after the window. At 0.3 rad the tilt error after 8 s was *bigger* than at release (p95 0.43 rad). With the
plain gate the error grew past where it started from 0.15 rad up.

So I ran a diagnostic, not registered, on the same throws for 20 s instead of 8. Some of the 0.3 rad throws settle
late (220 recovered by 8 s, 262 by 20 s), but a share diverge. Crashes by 20 s are 20 with the rule and 62 with the
gate, up from 8 and 13 at 8 s, and the gate's tilt error reaches p95 2.75 rad. At 0.5 rad every throw with the
rule crashes by 20 s.

The mechanism I left out is the coupling. The accelerometer can only say "up" once the position loop has stopped the
drone accelerating, and the position loop has limits (4 m/s², 0.52 rad of tilt). Once it saturates, the gate's
corrections chase the drone's own up axis instead of the real one, and the error grows. That's consistent with the
numbers, but I haven't traced a single throw to prove it. Filed as
[#12](https://github.com/murmur-dance/murmur/issues/12).

Crashes also crept up at long delays more than I said (+3 at 0.2 rad and +9 at 0.3 rad at 200-300 ms, where I'd
predicted ±2). And a bookkeeping wart: my first summary of the results had its columns shifted by one, so "crashes"
was really the 95th-percentile altitude loss. I caught it before quoting anything from it.

## Numbers

Estimated-attitude, ideal-position sim, 300 throws per cell, gyro bias 0 / 0.05 rad/s, 150 ms arm delay,
`bin/throw_est3` at [265a1d6](https://github.com/murmur-dance/murmur/commit/265a1d67284ffb5631c5c3d973a29bc99d3eb3ba),
run once. All IMU and airframe values are PLACEHOLDER. Rows in
[docs/EXPERIMENTS.md](https://github.com/murmur-dance/murmur/blob/b03780025e9eaa63a4c53542dbf3f795df1db644/docs/EXPERIMENTS.md)
(E9-sim-est3).

| release tilt error | rule | old gate | rule, tilt error at 8 s (p95) | old gate, tilt error at 8 s (p95) |
|---|---|---|---|---|
| 0 rad | 97.7% / 97.7% | 93.3% / 92.3% | 0.005 rad | 0.017 rad |
| 0.10 rad | 97.7% / 97.7% | 93.7% / 92.3% | 0.006 rad | 0.020 rad |
| 0.15 rad | 97.3% / 96.7% | 89.7% / 88.3% | 0.008 rad | 0.393 rad |
| 0.20 rad | 96.3% / 96.3% | 83.3% / 83.3% | 0.009 rad | 0.456 rad |
| 0.30 rad | 73.3% / 69.0% | 63.7% / 62.7% | 0.428 rad | 0.680 rad |
| 0.50 rad | 0.0% / 0.0% | 3.7% / 4.0% | 1.949 rad | 2.729 rad |

| result | value | domain | commit |
|---|---|---|---|
| registered pass line (rule, release error <= 0.10 rad) | PASS, lowest cell 97.7% | estimated-attitude, ideal-position sim | 265a1d6 |
| tolerance, rule | 0.20 rad (lowest cell 96.3%) | same | 265a1d6 |
| tolerance, old gate | none (fails at 0 rad) | same | 265a1d6 |
| 0.30 rad, crashes by 8 s / by 20 s, rule (diagnostic) | 8 / 20 of 300 | same | d53c9b8 |
| 0.30 rad, crashes by 8 s / by 20 s, gate (diagnostic) | 13 / 62 of 300 | same | d53c9b8 |

## What this does not show

The release error here is something I set, not something a hand throw produced. There's no hand, no wind-up and no
throw detector: the motors arm on a timer. Only tilt error was varied, not heading. Position is still perfect. No
motor vibration, no accelerometer bias. The divergence mechanism comes from aggregate numbers, not per-throw traces.
Nothing here has touched hardware.

## What's next

- [#13](https://github.com/murmur-dance/murmur/issues/13): the release estimate has to be within 0.2 rad of true
  tilt. What does a real throw give? Either a guessed hand-motion model or IMU logs from real throws with the motors
  off ([#5](https://github.com/murmur-dance/murmur/issues/5)).
- [#12](https://github.com/murmur-dance/murmur/issues/12): tilt correction from a gated accelerometer alone has a
  limited basin. Correcting it with velocity from the position estimator should remove the coupling. That's the
  position filter's job (E2).

## Takeaway

The rule survives a release estimate that's off by up to 0.2 rad, and the old gate never met the bar at all. Past
0.2 rad it doesn't degrade gracefully. Some throws diverge, because an accelerometer on a multirotor can only tell
you which way is up after the position loop has stopped it accelerating. I predicted the tolerance at 0.3 rad and
got 0.2, and my explanation for why 0.3 would be safe was the part that was wrong. The next number I need comes off
a real throw.
