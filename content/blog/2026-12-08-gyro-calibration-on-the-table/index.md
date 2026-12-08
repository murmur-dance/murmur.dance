+++
title = "Gyro calibration: one second on the table fixes the bias, and a slow turn about vertical gets past it"
description = "A 1 s stationary gyro calibration takes a 0.2 rad/s bias down to 0.0056 rad/s at worst; a slow turn about vertical while it runs gets past every check, so it has to happen with the drone set down. Sim only, with PLACEHOLDER IMU numbers."
authors = ["Scott Friedman"]
weight = 3
[taxonomies]
categories = ["Build log", "estimator", "throw", "sim"]
+++

A one-second average on the table takes a 0.2 rad/s gyro bias down to 0.0056 rad/s at worst, and throws that start
from the true attitude recover exactly as if the gyro were perfect. But the calibration can't tell a slow turn about
vertical from bias, so it has to happen with the drone set down. Sim only, with PLACEHOLDER IMU numbers.

<!-- more -->

## The question

Every gyro reads something when it's still. That reading is the bias, and it doesn't average out in flight. In the
[first estimator runs](/blog/estimator-during-a-throw/), 0.2 rad/s of bias cut throw recovery to about
40%, and the yaw part did the damage, because nothing on this drone measures heading yet. The project's standing decision
([#2](https://github.com/murmur-dance/murmur/issues/2)) is that bias must be under 0.05 rad/s at throw time, met by
calibrating while the drone sits still before I pick it up. Does a short calibration actually meet that, and does it
know when it was handed a window it shouldn't trust?

## What the physics suggests

Sitting still, the gyro reads bias plus noise. Averaging N samples of white noise leaves an error of
sigma / sqrt(N) per axis: 0.05 / sqrt(1000) = 0.0016 rad/s for one second at 1 kHz with the noise the simulator
assumes. That's 30 times under the spec. Under this noise model the residual test is close to a formality. It checks
my code, not the physics. A real gyro's slow wander (bias instability, 1/f noise) is what will decide it, and only
the bench can measure that ([#5](https://github.com/murmur-dance/murmur/issues/5)).

The interesting part is refusing bad windows. If the drone moves during the average, the motion ends up in the bias.
Three checks, all with PLACEHOLDER thresholds:

- The gyro must not spread more than twice its noise (0.10 rad/s standard deviation). That catches being picked up.
- The accelerometer's mean direction must not turn more than 0.01 rad between the two halves of the window. That
  catches a slow tilt: 0.1 rad/s about a horizontal axis turns gravity 0.05 rad in half a second.
- The accelerometer must read 1 g to within 0.05 g. That catches being accelerated.

One motion gets through all three. A constant turn about vertical doesn't change what the accelerometer sees, and to
the gyro it looks exactly like bias. No check built from these two sensors can catch it. I predicted every pass line
would pass, the yaw turn would be accepted with its full rate as residual, and uncalibrated 0.2 rad/s on yaw alone
would give 35-50% recovery.

## The setup

- Parts A and B: IMU-model sim. The readings come from prescribed motion, with no flight dynamics.
  - Part A: 300 still windows at each bias: 0, 0.05, 0.2 and 0.5 rad/s in random directions, and 0.2 on yaw only.
    Pass line: at least 99% accepted, and every accepted window within 0.05 rad/s of the true bias.
  - Part B: 300 windows at 0.2 rad/s while the drone tilts slowly (0.1 rad/s), is picked up (a guessed pulse peaking
    at 1.5 rad/s and 3 m/s²), or turns about vertical (0.1 rad/s). Pass line: at least 99% of tilt and pick-up windows
    refused. The yaw turn has no line.
- Part C: estimated-attitude, ideal-position sim, the same 300 throws as the estimator experiments, with the
  throw-mode accelerometer rule.
  - Before each throw, one still window. The flight then sees the true bias minus the estimate.
  - Pass line: at least 95% recovered at every arm delay up to 150 ms, at 0.05, 0.2 and 0.2-on-yaw.
- Controls in the same binary: true attitude has to reproduce the original throw numbers, and the uncalibrated rows
  at 0.05 and 0.2 have to reproduce E9-sim-est2.
- Registered before any code
  ([3399961](https://github.com/murmur-dance/murmur/commit/3399961bd531d2e751eb9c49b5c3c37a5f52e7ee)).

## Implementation

The checks, from the flight code (no_std, the same code that will run on the drone)
([gyrocal.rs at 2c5f825](https://github.com/murmur-dance/murmur/blob/2c5f8259858b431ecc036b23e26aa84209a2c83a/crates/core/src/gyrocal.rs#L90-L114)):

```rust
let s = self.gyro_std();
if s.x > self.p.max_gyro_std || s.y > self.p.max_gyro_std || s.z > self.p.max_gyro_std {
    return CalOutcome::GyroNotStill;
}
let h1 = (self.p.samples / 2) as f32;
let h2 = (self.p.samples - self.p.samples / 2) as f32;
let mean = (self.a_first + self.a_second) * (1.0 / self.n as f32);
if libm::fabsf(mean.norm() - GRAVITY) > self.p.max_accel_norm_err * GRAVITY {
    return CalOutcome::AccelNotOneG;
}
let (m1, m2) = (self.a_first * (1.0 / h1), self.a_second * (1.0 / h2));
let (n1, n2) = (m1.norm(), m2.norm());
if n1 <= 0.0 || n2 <= 0.0 {
    return CalOutcome::AccelNotOneG;
}
let turn = libm::acosf((m1.dot(m2) / (n1 * n2)).clamp(-1.0, 1.0));
if turn > self.p.max_accel_turn {
    return CalOutcome::AccelTurned;
}
CalOutcome::Bias(self.g0 + self.sum * (1.0 / self.n as f32))
```

The sums are of differences from the first sample, so a large bias doesn't eat the precision of the variance in f32.
Each of the ten new tests has a mutant (a deliberately broken copy of the code) that it catches.

## What didn't work

My prediction for the uncalibrated yaw-only case. I said 35-50% and it was 0.0% at every arm delay. My number came from
the first estimator run, which put a random direction's yaw component through the filter, 0.107 rad/s on
average. A full 0.2 rad/s on yaw leaves no throw settled within 8 s. I misread my own earlier experiment.

The yaw blind spot is real, and it costs throws. In a diagnostic I didn't register, I calibrated while the drone turned
slowly about vertical and then flew it. At 0.05 rad/s, recovery at 150 ms stayed at 97.7%. At 0.10 rad/s it fell to
89.0%, below the line. So the calibration can't happen in my hand. A slow turn while I'm holding it, too slow to
notice, is exactly what it can't see.

And a wart in how I tested the tests. My first mutant for the gyro check, `if false && a || b || c`, survived, and for a
moment that looked like a weak test. It was a broken mutant: `&&` binds tighter than `||`, so two of the three checks
still ran. With the whole condition replaced, the test caught it. A surviving mutant has to be checked as a mutant
before it counts against the test.

"The throws come out the same as with true attitude" needs a qualifier I didn't give it at the time. In part C the
estimator starts each throw at the true attitude; only the gyro bias is wrong. Calibration removes the bias from then
on, but it can't undo what the bias already did. On the table, the bias component along body up can't be seen from
gravity, so it integrates into heading for the whole time the drone sits there before the calibration runs. Session 06
found exactly that, and it's the subject of a later post. This post's 0.0% yaw-only row is the second time the
project measured a heading failure, after the z-axis bias row in the estimator post.

The next step is the bench: real noise and bias drift for an actual IMU
([#5](https://github.com/murmur-dance/murmur/issues/5)), which replaces every PLACEHOLDER here.

## Numbers

All PLACEHOLDER IMU and calibration values. `bin/gyro_cal` at
[2c5f825](https://github.com/murmur-dance/murmur/commit/2c5f8259858b431ecc036b23e26aa84209a2c83a), run once; the diagnostic
at [e72d4ca](https://github.com/murmur-dance/murmur/commit/e72d4ca45466b911320d71f1aefa2ed1f60aeac5). Rows in
[docs/EXPERIMENTS.md](https://github.com/murmur-dance/murmur/blob/7f68cf6b3c6dd3a9dc44e529da241ed6353bbc89/docs/EXPERIMENTS.md)
(E9-sim-cal).

| check | result | domain | commit |
|---|---|---|---|
| A: still windows accepted, every bias | 300 of 300 | IMU-model sim | 2c5f825 |
| A: residual p50 / p95 / max | 0.0023 / 0.0044 / 0.0056 rad/s (spec 0.05) | IMU-model sim | 2c5f825 |
| B: tilt 0.1 rad/s refused | 300 of 300 | IMU-model sim | 2c5f825 |
| B: pick-up refused | 300 of 300 | IMU-model sim | 2c5f825 |
| B: yaw turn 0.1 rad/s accepted (no line) | 300 of 300, residual 0.100 rad/s | IMU-model sim | 2c5f825 |

| throws, 300 per cell | 50 ms | 100 ms | 150 ms | domain | commit |
|---|---|---|---|---|---|
| true attitude | 99.7% | 99.3% | 97.7% | ideal-state sim | 2c5f825 |
| uncalibrated, 0.2 rad/s random direction | 39.0% | 38.3% | 38.3% | estimated-attitude, ideal-position sim | 2c5f825 |
| uncalibrated, 0.2 rad/s on yaw | 0.0% | 0.0% | 0.0% | same | 2c5f825 |
| calibrated, 0.2 rad/s (random or yaw only) | 99.7% | 99.3% | 97.7% | same | 2c5f825 |
| calibrated while turning 0.05 rad/s (diagnostic) | 99.7% | 99.3% | 97.7% | same | e72d4ca |
| calibrated while turning 0.10 rad/s (diagnostic) | 93.7% | 93.0% | 89.0% | same | e72d4ca |

## What this does not show

This is a white-noise gyro. It has no bias instability, no 1/f noise, no temperature drift, no vibration, and no
change in bias between calibration and throw. Those are what a real IMU will be judged on. The window length and the
three thresholds are guesses, and the pick-up is a guessed pulse, not a measured hand. Throws are scored over 8 s,
which hides yaw drift that keeps growing, and there's still no heading reference. The estimator starts each throw at
the true attitude, so heading drift from before the calibration isn't in these numbers. Position is perfect, and
nothing here has touched hardware.

## What's next

- [#5](https://github.com/murmur-dance/murmur/issues/5): bench-measure an IMU (noise, bias instability, vibration) to
  replace the PLACEHOLDERs.
- [#2](https://github.com/murmur-dance/murmur/issues/2): a heading reference for flights longer than a throw.
- [#15](https://github.com/murmur-dance/murmur/issues/15): this experiment, and the "calibrate with the drone set down"
  rule.

## Takeaway

One second of averaging on the table takes a gyro bias that ruins throws down to 0.0056 rad/s at worst, and the
throws that start from the true attitude come out exactly as if the gyro were perfect. Under the simulator's white-noise model that was
always going to work, so the real result is the blind spot, and the heading it can't see. A slow turn about vertical looks like bias, and at
0.1 rad/s it costs the throw line. Calibrate with the drone set down, and let the bench say how long one second really
needs to be.
