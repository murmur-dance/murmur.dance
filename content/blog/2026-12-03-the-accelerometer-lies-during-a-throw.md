+++
title = "Estimator: the accelerometer lies during a throw (and I predicted the lie, then underestimated it)"
description = "With estimated attitude, throw recovery at 150 ms fell from 97.7% to 93.3% and failed its pass line: the 1 g check let thrust through as gravity. Estimated-attitude, ideal-position sim."
authors = ["Scott Friedman"]
weight = 3
[taxonomies]
categories = ["Build log", "estimator", "throw", "sim"]
+++

The throw simulation cheated: it gave the controller the true attitude. With a real attitude estimator in the
loop, recovery at a 150 ms arm delay fell from 97.7% to 93.3% and failed its pre-registered pass line, even with a
perfect gyro. A quad's accelerometer reads thrust, not gravity. I named that in my prediction and then guessed it
would cost under one point. Estimated-attitude, ideal-position sim.

<!-- more -->

## The question

A real drone has to work out which way is up from a gyro and an accelerometer. In free fall the accelerometer reads
about zero, so it gives no gravity reference, and attitude has to come from the gyro alone until thrust returns.
How much does estimating attitude, instead of being handed it, cost a hand-throw recovery?

## What the physics suggests

Free fall itself should cost little. Even a badly biased gyro at 0.2 rad/s, integrated over a 0.3 s arm delay, drifts
only 0.06 rad. The bigger risk comes after the motors start. On a quadcopter, the accelerometer measures everything
pushing on the airframe except gravity, and that's mostly the propellers, which always push along the body's own up
axis. So whenever thrust happens to be about 1 g, the accelerometer says "level", whatever the real tilt.

I wrote that mechanism into the registration as the main error source. Then I predicted it would cost at most one
point of success at small gyro bias, and that the run would pass.

## The setup

- Domain: estimated-attitude, ideal-position sim. Attitude and body rate come from the estimator and an IMU model;
  position and velocity are still true state.
- The same 300 throws and seeds as E9-sim, at the same five arm delays.
- Gyro bias of 0, 0.01, 0.05 and 0.2 rad/s, in a random direction per throw, the same directions in every condition.
- Every IMU number is PLACEHOLDER: gyro noise 0.05 rad/s, accelerometer noise 0.05 m/s².
- A true-attitude control column in the same binary has to reproduce E9-sim exactly, or the run is void. It did.
- Registered in docs/EXPERIMENTS.md, and committed, before any estimator code existed.

## Implementation

The estimator is a Mahony filter on the quaternion. It integrates the gyro and nudges toward the accelerometer's idea
of "up", but only when the accelerometer reads within 0.15 g of 1 g. That's the gate
([estimator.rs at de3322f](https://github.com/murmur-dance/murmur/blob/de3322fdfa59d3d3f9cdee42c6bce7cdba2d614c/crates/core/src/estimator.rs#L60-L63)):

```rust
pub fn accel_admitted(&self, accel: V3) -> bool {
    let n = accel.norm();
    n > 0.0 && libm::fabsf(n - GRAVITY) <= self.g.gate * GRAVITY
}
```

The quaternion matters here. A throw tumbles through inverted and through 90° of pitch, where filters built on Euler
angles are singular.

## What didn't work

The pass line failed: 93.3% at 150 ms with zero gyro bias, against at least 95%. Nothing crashed more often, and no
drone lost more altitude. The extra failures were drones that recovered but never settled within 10 cm.

To check the mechanism I gave the filter an impossible oracle, one that lets the accelerometer in only when it truly
points up. The losses vanished: 99.7 / 99.3 / 97.7%, the same as true attitude. The 1 g check had let in readings more
than 0.1 rad off true up in about a fifth of the steps in the first second after the motors came on.

Half of my ten registered predictions missed, all on the optimistic side. With a badly biased gyro (0.2 rad/s) I
predicted 5-20 points lost; it was 40-55. Without a heading reference, yaw drifts, and the position loop stops
settling. A z-axis bias alone reproduces the collapse; roll and pitch bias alone cost nothing extra.

## Numbers

E9-sim-est, estimated-attitude, ideal-position sim, `cargo run --release -p murmur-sim --bin throw_est` at
[a6b6388](https://github.com/murmur-dance/murmur/commit/a6b6388f8e396ad80f5b9726ec641f5da9015420), 300 throws per cell. Success rate by arm delay:

| gyro bias | 50 ms | 100 ms | 150 ms | 200 ms | 300 ms |
|---|---|---|---|---|---|
| true attitude (E9-sim) | 99.7% | 99.3% | 97.7% | 94.3% | 67.0% |
| 0 | 98.0% | 96.3% | 93.3% | 89.3% | 63.0% |
| 0.01 rad/s | 98.0% | 96.7% | 93.3% | 89.3% | 63.0% |
| 0.05 rad/s | 98.0% | 97.0% | 92.3% | 89.3% | 63.0% |
| 0.2 rad/s | 46.7% | 44.0% | 42.3% | 41.0% | 26.7% |

The oracle comparison (`throw_est --diag` at [6bda172](https://github.com/murmur-dance/murmur/commit/6bda172505c1c4c71b61934c7b9d6f74ce005150)) is a
diagnostic and was not registered:

| condition | 50 ms | 100 ms | 150 ms |
|---|---|---|---|
| 0, oracle gate | 99.7% | 99.3% | 97.7% |
| 0.05 rad/s, oracle gate | 99.7% | 99.3% | 97.7% |
| 0.2 rad/s, z-axis bias only | 47.7% | 46.0% | 43.3% |
| 0.2 rad/s, roll/pitch bias only | 98.0% | 96.0% | 93.0% |

Pass line (at least 95% at every delay up to 150 ms, for every bias up to 0.05 rad/s): **fail**. The full result is on
the [experiments page](@/experiments.md).

## What this does not show

Position is still perfect. The filter starts each throw knowing the true attitude, with no hand and no throw motion
before release. There's no motor vibration, which on a real airframe will make the accelerometer far noisier than
this, and no accelerometer bias or sensor latency. The oracle can't be built; it only bounds what a better rule could
win back. Nothing here has touched hardware.

## What's next

A throw mode for the estimator that ignores the accelerometer until the drone has actually recovered, registered
against the same pass line ([#1](https://github.com/murmur-dance/murmur/issues/1)). A heading reference and a gyro-bias
spec ([#2](https://github.com/murmur-dance/murmur/issues/2)). Real IMU numbers on a bench
([#5](https://github.com/murmur-dance/murmur/issues/5)).

## Takeaway

The free fall was never the problem. The problem was the moment after, when thrust happened to read like gravity while
the drone was still tilted. I knew that going in and still underestimated it by a factor of five, which is a decent
argument for writing predictions down where they can be scored. Without a heading reference, a biased gyro costs far
more than the throw does.
