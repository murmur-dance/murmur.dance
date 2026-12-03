+++
title = "Estimator: letting it trust itself during a throw (and what that costs when it shouldn't)"
description = "A throw-mode accelerometer rule built from onboard signals restored 97.7% recovery at 150 ms and passed the pre-registered line; with a badly biased gyro it made things worse. Estimated-attitude, ideal-position sim."
authors = ["Scott Friedman"]
weight = 4
[taxonomies]
categories = ["Build log", "estimator", "throw", "sim"]
+++

Last time the accelerometer let thrust through as gravity during a throw, and recovery failed its pass line. A
throw-mode rule built only from what the drone itself knows got all of it back: 97.7% at a 150 ms arm delay, the
same as true attitude, and a pass on the pre-registered line. With a badly biased gyro it made things worse.
Estimated-attitude, ideal-position sim.

<!-- more -->

## The question

The oracle that fixed the last run knew where up really is. The drone doesn't. Can a rule that uses only the gyro,
the accelerometer, the estimate itself and the time since arming match the oracle?

## What the physics suggests

Right after a throw the estimate is pretty good. It starts correct at release, and the gyro carries it through the
tumble, so its tilt error stays near the gyro bias times the elapsed time: about 0.06 rad at 0.05 rad/s by 1.2 s.
So "the estimator thinks it's near level" should be close to "it's truly near level", which is what the oracle
checked.

The registration also listed how it could fail. The main one is lockout: if the estimate is already more than
0.1 rad off when the drone levels out, the rule never lets the accelerometer back in. I predicted a pass, with
results within one point of true attitude.

## The setup

- Domain: estimated-attitude, ideal-position sim.
- Everything from the last run unchanged except the accelerometer decision: the same throws, seeds, gyro-bias
  conditions, IMU placeholders, estimator gains and pass line.
- Two controls in the same binary, either of which voids the run: the true-attitude column has to reproduce
  E9-sim, and the old-gate column has to reproduce the last run.
- Registered and committed before any of the code was written.

## Implementation

For the first two seconds after the motors arm, the accelerometer is used only if it passes the old 1 g check and
also agrees with the estimator's own idea of up to within 0.1 rad. If the filter thinks it's tilted 0.4 rad and the
accelerometer says "level", believe the filter
([estimator.rs at 33bb4b4](https://github.com/murmur-dance/murmur/blob/33bb4b402ad794055db52f15d625a05333d26b1d/crates/core/src/estimator.rs#L127-L132)):

```rust
pub fn admit(&self, m: &Mahony, accel: V3, since_arm: Option<f32>) -> bool {
    match since_arm {
        Some(s) if s < self.window => m.accel_admitted(accel) && m.accel_innovation(accel) <= self.max_innovation,
        _ => m.accel_admitted(accel),
    }
}
```

Both numbers were reused, not tuned. 0.1 rad is the oracle's threshold, and two seconds is the window where the
flipped-over kill is already switched off.

## What didn't work

With a 0.2 rad/s gyro bias the new rule did worse than the old check. It lost 15-30 throws per delay that the old
check had saved, and saved 7-14 the old check lost. I haven't diagnosed it yet. It fits the lockout failure I
registered: at that bias, the gyro-only estimate drifts past 0.1 rad in about half a second, so the rule shuts the
accelerometer out because it trusts a wrong estimate. Trusting yourself only works while you're right.

One prediction missed: I said the accelerometer would slip through while more than 0.1 rad off true up in under 1%
of the steps. At 0.05 rad/s and a 50 ms delay it was 1.14%, though 14 of 15 cells came in under 1%. And I didn't
predict that 0.2 rad/s would get worse; I predicted it would stay about the same.

The same flaw is waiting on hardware. In the simulator, the filter starts each throw knowing the true attitude. A
real drone gets its estimate at release from the throw itself: a hand accelerating it hard, which is exactly the
kind of motion the 1 g check gets wrong. If that estimate is off by more than 0.1 rad, the new rule locks the
accelerometer out for the whole recovery.

## Numbers

E9-sim-est2, estimated-attitude, ideal-position sim, `cargo run --release -p murmur-sim --bin throw_est2` at
[33bb4b4](https://github.com/murmur-dance/murmur/commit/33bb4b402ad794055db52f15d625a05333d26b1d), 300 throws per cell,
run once. Success rate by arm delay:

| gyro bias | 50 ms | 100 ms | 150 ms | 200 ms | 300 ms |
|---|---|---|---|---|---|
| true attitude (E9-sim) | 99.7% | 99.3% | 97.7% | 94.3% | 67.0% |
| 0 | 99.7% | 99.3% | 97.7% | 94.3% | 67.0% |
| 0.01 rad/s | 99.7% | 99.3% | 97.7% | 94.3% | 67.3% |
| 0.05 rad/s | 99.7% | 99.3% | 97.7% | 94.3% | 67.3% |
| 0.2 rad/s | 39.0% | 38.3% | 38.3% | 37.0% | 25.7% |

In the first second after arming, at 0.05 rad/s bias or less:

| | old 1 g check | throw-mode rule |
|---|---|---|
| steps where a reading more than 0.1 rad off true up got in | 18-22% | 0.15-1.14% |
| peak attitude-estimate error, p95 | 0.16-0.23 rad | 0.032-0.066 rad |

Pass line (at least 95% at every delay up to 150 ms, for every bias up to 0.05 rad/s): **pass**. The lowest cell is
97.7%. Every remaining failure at 0.05 rad/s or less is a crash, with the same crash counts as true attitude up to
200 ms (98 instead of 99 at 300 ms for 0.01 and 0.05 rad/s).
The full result is on the [experiments page](@/experiments.md).

## What this does not show

Position is still perfect. No hand, no wind-up and no throw detector: the motors arm on a timer. The filter starts
from the true attitude at release. There's no motor vibration and no accelerometer bias. Nothing here has touched
hardware.

## What's next

Model the estimate at release, from the throw itself, and measure how sensitive the rule is to it
([#8](https://github.com/murmur-dance/murmur/issues/8)). A heading reference and a gyro-bias spec of at most 0.05 rad/s
at throw time ([#2](https://github.com/murmur-dance/murmur/issues/2)).

## Takeaway

A rule that only believes the accelerometer when it agrees with the estimate matched an oracle that knew the truth.
That held at every gyro bias up to 0.05 rad/s, in simulation. The same rule is worse than nothing when the estimate
is wrong, and the most likely way for the estimate to be wrong on real hardware is the throw itself. That's the next
thing to model.
