+++
title = "Estimator during a throw: the accelerometer lies, a rule that trusts itself fixes it, and only to 0.2 rad of tilt"
description = "With estimated attitude, throw recovery at 150 ms fell to 93.3% and failed its line; a throw-mode accelerometer rule restored 97.7%, but only while the release estimate is within 0.2 rad of tilt. Estimated-attitude, ideal-position sim."
authors = ["Scott Friedman"]
weight = 2
[taxonomies]
categories = ["Build log", "estimator", "throw", "sim"]
+++

With an attitude estimator in the loop instead of the true attitude, throw recovery at a 150 ms arm delay fell from
97.7% to 93.3% and failed its pass line, because a quad's accelerometer reads thrust as gravity. A rule that only
believes the accelerometer when it agrees with the estimate got all of it back, but only while the estimate at
release is within 0.2 rad of the true tilt. I predicted 0.3. Three experiments, estimated-attitude, ideal-position sim.

<!-- more -->

## The question

The throws in the [last post](/blog/first-hover-and-first-throws/) cheated: the controller was handed the true attitude. A real drone has to work out which way is up from a gyro and an accelerometer, and in free fall
the accelerometer reads about zero, so there's no gravity reference until thrust returns. Three questions followed,
one experiment each. What does estimating attitude cost a hand-throw recovery (E9-sim-est)? Can a rule built only
from what the drone itself knows win it back (E9-sim-est2)? And that rule trusts the estimate, so how wrong can the
estimate be at the moment of release before it stops working (E9-sim-est3)?

## What the physics suggests

Free fall itself should cost little. Even a badly biased gyro at 0.2 rad/s, integrated over a 0.3 s arm delay, drifts
only 0.06 rad. The risk comes after the motors start. A quad's accelerometer measures everything pushing on the
airframe except gravity, and that's mostly the propellers, which push along the body's own up axis. So whenever
thrust is about 1 g, the accelerometer says "level", whatever the real tilt. I wrote that mechanism into the first
registration as the main error source, then predicted it would cost at most one point at small gyro bias, and a pass.

The fix follows from the same picture. Right after release the estimate starts correct and the gyro carries it
through the tumble, so its error stays near bias times elapsed time: about 0.06 rad at 0.05 rad/s by 1.2 s. So "the
estimator thinks it's near level" should be close to "it's truly near level". The registration named the way that
fails: lockout. If the estimate is already more than 0.1 rad off when the drone levels out, the rule never lets the
accelerometer back in. I predicted a pass, within one point of true attitude.

For the release error, a rough hand number. A 0.5 g sideways push while the drone is still in my hand makes the
accelerometer read 1.12 g, inside the gate, pointing 0.46 rad away from true up. At the filter's gain that drags the
estimate about 0.09 rad off in a tenth of a second, so 0.1 rad is plausible and became the pass line. Then the
reasoning that turned out wrong: with a release error, the controller levels the *estimate*, so the drone is truly
tilted and slides sideways until the position loop stops the slide; only then does the accelerometer disagree with
the estimate. Above 0.1 rad the rule locks it out until its two-second window closes, the plain gate takes over and
fixes the error. Settling is scored 6 to 8 s after release, so I reasoned a lockout costs time, not success, as long
as the position loop can push back hard enough: up to 0.39 rad of error at its 4 m/s² limit. I predicted a pass, a
tolerance of 0.3 rad, and the rule beating the old gate everywhere up to 0.3.

All three pass lines are the same: at least 95% success at every arm delay up to 150 ms, for every gyro bias up to
0.05 rad/s. E9-sim-est3 adds "at every release error up to 0.10 rad".

## The setup

- Domain: estimated-attitude, ideal-position sim. Attitude and body rate come from the estimator and an IMU model;
  position and velocity are still true state.
- The same 300 throws and seeds as E9-sim, at the same arm delays. Gyro bias 0, 0.01, 0.05 and 0.2 rad/s in a random
  direction per throw, the same directions in every condition.
- Every IMU number is PLACEHOLDER: gyro noise 0.05 rad/s, accelerometer noise 0.05 m/s².
- Each experiment was registered and committed before its code. Each binary carries controls that void the run if
  they miss: true attitude reproduces E9-sim, and from the second experiment on, the previous configuration
  reproduces its own numbers. Every control reproduced exactly.
- E9-sim-est3 only: at release the estimate is the true attitude tilted by e0 = 0 to 0.50 rad about a random
  horizontal axis, the same 300 axes in every cell. It's a pure tilt error; heading was not varied. Each cell runs
  with the rule and with the old gate.

## Implementation

The estimator is a Mahony filter on the quaternion, because a throw tumbles through inverted and through 90° of
pitch, where Euler-angle filters are singular. It integrates the gyro and nudges toward the accelerometer's "up",
but only inside a 0.15 g gate around 1 g
([estimator.rs at de3322f](https://github.com/murmur-dance/murmur/blob/de3322fdfa59d3d3f9cdee42c6bce7cdba2d614c/crates/core/src/estimator.rs#L60-L63)):

```rust
pub fn accel_admitted(&self, accel: V3) -> bool {
    let n = accel.norm();
    n > 0.0 && libm::fabsf(n - GRAVITY) <= self.g.gate * GRAVITY
}
```

The throw-mode rule: for two seconds after arming, a reading has to pass the gate and also agree with the estimate's
own up to within 0.1 rad
([estimator.rs at 33bb4b4](https://github.com/murmur-dance/murmur/blob/33bb4b402ad794055db52f15d625a05333d26b1d/crates/core/src/estimator.rs#L127-L132)).
Both numbers were reused, not tuned: 0.1 rad is the threshold of the oracle described below, and two seconds is the
window in which the flipped-over kill is already off.

```rust
pub fn admit(&self, m: &Mahony, accel: V3, since_arm: Option<f32>) -> bool {
    match since_arm {
        Some(s) if s < self.window => m.accel_admitted(accel) && m.accel_innovation(accel) <= self.max_innovation,
        _ => m.accel_admitted(accel),
    }
}
```

The release error is applied in the world frame, so up moves by exactly e0 and heading doesn't change
([lib.rs at 265a1d6](https://github.com/murmur-dance/murmur/blob/265a1d67284ffb5631c5c3d973a29bc99d3eb3ba/crates/sim/src/lib.rs#L222-L231)).
The product order is easy to get backwards; a mutant with it swapped fails the test.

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

## What didn't work

**The first line failed.** 93.3% at 150 ms with zero gyro bias. Nothing crashed more often; the extra failures were
drones that recovered but never settled within 10 cm. To check the mechanism I gave the filter an impossible oracle
that admits the accelerometer only when it truly points up, and the losses vanished. The gate had let in readings
more than 0.1 rad off true up in about a fifth of the steps in the first second after the motors came on. Half of
my ten predictions missed, all on the optimistic side. At 0.2 rad/s bias I predicted 5-20 points lost and it was
40-55. A z-axis bias alone reproduces that collapse, and roll and pitch bias alone cost nothing extra: with no
heading reference, yaw drifts and the position loop stops settling. That's the first heading clue in this project,
and it comes back in the heading post at the end of this series.

**The rule made a bad gyro worse.** It passed its line, but at 0.2 rad/s it lost 15-30 throws per delay that the old
gate had saved, and saved 7-14 that the gate lost. I haven't diagnosed that in the throw window. It fits the
lockout I registered, since at that bias the gyro-only estimate drifts past 0.1 rad in about half a second. Session 06
later showed the same lockout in held mode (the hand-model post): estimates that entered 0.15 and 0.20 rad off never recovered.
That supports the explanation without proving it here. Two predictions missed: I said readings more than 0.1 rad off
would slip through in under 1% of steps (one cell of 15 was 1.14%), and I didn't predict 0.2 rad/s getting worse.

**My tolerance was wrong, and so was my reason for it.** 0.2 rad, not 0.3. At 0.3 rad recovery at 150 ms fell to
69.0-73.3%, and at 0.5 rad to zero. I said a lockout costs time, not success, and that the plain gate cleans up after
the window. At 0.3 rad the tilt error after 8 s was *bigger* than at release (p95 0.43 rad), and with the plain gate
the error grew from 0.15 rad up. An unregistered diagnostic ran the same throws for 20 s: some 0.3 rad throws settle
late (220 recovered by 8 s, 262 by 20 s), but a share diverge, with crashes by 20 s at 20 for the rule and 62 for the
gate, up from 8 and 13 at 8 s. The mechanism I left out is coupling: the accelerometer can only say "up" once the
position loop has stopped the drone accelerating, and the position loop has limits (4 m/s², 0.52 rad of tilt). Once
it saturates, the gate chases the drone's own up axis instead of the real one. That's consistent with the numbers,
but I haven't traced a single throw to prove it
([#12](https://github.com/murmur-dance/murmur/issues/12)). Crashes also crept up at long delays more than I said (+3 at
0.2 rad and +9 at 0.3 rad at 200-300 ms, against ±2 predicted). And my first summary of the E9-sim-est3 output had
its columns shifted by one; I caught it before quoting anything from it.

## Numbers

Success rate by arm delay, 300 throws per cell, estimated-attitude, ideal-position sim. Gate: `bin/throw_est` at
[a6b6388](https://github.com/murmur-dance/murmur/commit/a6b6388f8e396ad80f5b9726ec641f5da9015420). Rule: `bin/throw_est2`
at [33bb4b4](https://github.com/murmur-dance/murmur/commit/33bb4b402ad794055db52f15d625a05333d26b1d). All IMU and airframe
values PLACEHOLDER.

| estimator, gyro bias | 50 ms | 100 ms | 150 ms | 200 ms | 300 ms |
|---|---|---|---|---|---|
| true attitude (E9-sim) | 99.7% | 99.3% | 97.7% | 94.3% | 67.0% |
| gate, 0 | 98.0% | 96.3% | 93.3% | 89.3% | 63.0% |
| gate, 0.05 rad/s | 98.0% | 97.0% | 92.3% | 89.3% | 63.0% |
| gate, 0.2 rad/s | 46.7% | 44.0% | 42.3% | 41.0% | 26.7% |
| rule, 0 | 99.7% | 99.3% | 97.7% | 94.3% | 67.0% |
| rule, 0.05 rad/s | 99.7% | 99.3% | 97.7% | 94.3% | 67.3% |
| rule, 0.2 rad/s | 39.0% | 38.3% | 38.3% | 37.0% | 25.7% |

{{ <figure dir={page.colocated_path} src="est-arm-delay.svg"
  alt="Throws recovered against arm delay for the true attitude, the magnitude gate and the throw rule, gyro bias 0"
  caption="Estimated-attitude, ideal-position sim, gyro bias 0, 300 throws per point. The magnitude gate falls below the 95% line at 150 ms (93.3%). The throw rule lands on the true-attitude result at every delay (97.7% at 150 ms)."
  source="murmur@f45fdb8, `cargo run --release -p murmur-sim --bin fig -- est-arm-delay`, seeds 42 (initial conditions), 11 (gyro noise), 13 (accelerometer noise), 7 (bias direction)" /> }}

0.01 rad/s matches 0 to within 0.4 points in both. Unregistered diagnostics
([6bda172](https://github.com/murmur-dance/murmur/commit/6bda172505c1c4c71b61934c7b9d6f74ce005150)), at 150 ms: the oracle
gate gives 97.7% at 0 and at 0.05 rad/s; 0.2 rad/s about z only gives 43.3%, about roll and pitch only 93.0%. In the
first second after arming, at 0.05 rad/s or less, the gate admitted readings more than 0.1 rad off true up in 18-22%
of steps and the rule in 0.15-1.14%.

E9-sim-est3, release tilt error e0, 150 ms arm delay, gyro bias 0 / 0.05 rad/s, `bin/throw_est3` at
[265a1d6](https://github.com/murmur-dance/murmur/commit/265a1d67284ffb5631c5c3d973a29bc99d3eb3ba):

| e0 | rule | old gate | rule, tilt error at 8 s (p95) | gate, tilt error at 8 s (p95) |
|---|---|---|---|---|
| 0 rad | 97.7% / 97.7% | 93.3% / 92.3% | 0.005 rad | 0.017 rad |
| 0.05 rad | 97.7% / 97.7% | 93.7% / 93.3% | 0.004 rad | 0.015 rad |
| 0.10 rad | 97.7% / 97.7% | 93.7% / 92.3% | 0.006 rad | 0.020 rad |
| 0.15 rad | 97.3% / 96.7% | 89.7% / 88.3% | 0.008 rad | 0.393 rad |
| 0.20 rad | 96.3% / 96.3% | 83.3% / 83.3% | 0.009 rad | 0.456 rad |
| 0.30 rad | 73.3% / 69.0% | 63.7% / 62.7% | 0.428 rad | 0.680 rad |
| 0.50 rad | 0.0% / 0.0% | 3.7% / 4.0% | 1.949 rad | 2.729 rad |

{{ <figure dir={page.colocated_path} src="est3-tilt-cliff.svg"
  alt="Throws recovered at 150 ms against release tilt error, throw rule and magnitude gate, gyro bias 0"
  caption="Estimated-attitude, ideal-position sim, 150 ms arm delay, gyro bias 0. The throw rule holds the 95% line up to 0.20 rad of release tilt error (96.3%) and falls to 73.3% at 0.30 rad. The gate is below the line at every e0."
  source="murmur@f45fdb8, `cargo run --release -p murmur-sim --bin fig -- est3-tilt-cliff`, seeds 42 (initial conditions), 11 (gyro noise), 13 (accelerometer noise), 7 (bias direction), 17 (tilt axis)" /> }}

| result | value | commit |
|---|---|---|
| E9-sim-est line | FAIL, 93.3% at 150 ms, b = 0 | a6b6388 |
| E9-sim-est2 line | PASS, lowest cell 97.7% | 33bb4b4 |
| E9-sim-est3 line (e0 <= 0.10 rad) | PASS, lowest cell 97.7% | 265a1d6 |
| tolerance, rule / gate | 0.20 rad (96.3%) / none | 265a1d6 |
| crashes at e0 0.30 rad by 8 s / 20 s, rule / gate (diagnostic) | 8 / 20, 13 / 62 of 300 | d53c9b8 |

Rows E9-sim-est, E9-sim-est2 and E9-sim-est3 are on the [experiments page](@/experiments.md).

## What this does not show

The E9-sim-est2 pass assumes the estimate is right at release. E9-sim-est3 bounds that to 0.20 rad of tilt, and only
tilt: heading was never varied, and the heading post is where that matters. The release error is a number I set, not
something a hand produced (the hand-model post makes one up). The motors arm on a timer, not a detector. No motor vibration, which on a
real airframe makes the accelerometer far noisier, no accelerometer bias, no sensor latency. The oracle can't be
built; it only bounds what a better rule could win back. The divergence past 0.2 rad comes from aggregate numbers,
not per-throw traces.

## What's next

- [#13](https://github.com/murmur-dance/murmur/issues/13): the release estimate has to be within 0.2 rad of true tilt.
  What does a hand give? The hand-model post tries a guessed one; real IMU logs need hardware
  ([#5](https://github.com/murmur-dance/murmur/issues/5)).
- [#2](https://github.com/murmur-dance/murmur/issues/2): a heading reference, and a gyro-bias spec of at most
  0.05 rad/s at throw time. The next post is the calibration that meets the bias spec.
- [#12](https://github.com/murmur-dance/murmur/issues/12): the divergence mechanism, still untraced. Velocity from a
  position estimator should break the coupling; that's E2.

## Takeaway

The free fall was never the problem. The problem was the moment after, when thrust read like gravity while the drone
was still tilted; I knew that going in and still underestimated it by a factor of five. A rule that only believes the
accelerometer when it agrees with the estimate matched an oracle that knew the truth, at every gyro bias up to
0.05 rad/s. It holds while the release estimate is within 0.2 rad, it's worse than nothing with a bad gyro, and past
0.2 rad some throws diverge. I predicted 0.3, and my reason for it was the part that was wrong.
