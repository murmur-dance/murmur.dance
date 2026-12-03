+++
title = "Throw recovery: throwing a drone in a simulator (and the crash that was in my mixer)"
description = "300 simulated hand throws per arm delay: 97.7% recovery at 150 ms, 67.0% at 300 ms, after fixing a mixer panic the Monte Carlo found. Ideal-state sim."
authors = ["Scott Friedman"]
weight = 2
[taxonomies]
categories = ["Build log", "throw", "sim"]
+++

I want to throw a small drone by hand, in any orientation, and have it recover into stable flight before it hits
the floor. In simulation, with a 150 ms delay before the motors start, it recovered from 97.7% of 300 random
throws; at 300 ms, 67.0%. The first batch didn't get that far: it crashed the program, not the drone. Ideal-state
sim, placeholder airframe.

<!-- more -->

## The question

Can the same controller that hovers catch a drone that leaves a hand tumbling? Release at 2.0 m, any orientation,
spinning at up to 8 rad/s, moving at up to 3 m/s. And how much does the delay before the motors start cost? That
delay is throw detection plus arming plus spin-up, and it's the number the hardware has to hit.

## What the physics suggests

Nothing pushes back until the motors spin. In free fall a drone drops ½ g t²: 0.012 m in the first 50 ms, 0.049 m
by 100 ms, 0.11 m by 150 ms, 0.20 m by 200 ms, 0.44 m by 300 ms. That's before any downward throw speed or the
time spent righting itself. The cost should grow faster than linearly with the delay. The pass line for E9-sim is
at least 95% success at every arm delay up to 150 ms.

## The setup

- Domain: ideal-state sim. True state goes into the controller; gyro noise 0.05 rad/s.
- 300 throws per arm delay (50, 100, 150, 200, 300 ms). Initial conditions come from `Rng(42)`, so every delay sees
  the same 300 throws.
- Motors stay off until the arm delay, then the normal controller takes over, aiming for a 1.5 m hover.
- Success: no ground contact (min height at least 5 cm) and under 10 cm RMS position error over the last 2 s of
  the 8 s run.
- Altitude lost: 2.0 m minus the lowest height reached.

## Implementation

Two things in the code changed for throws. The first is a throw mode for the failsafe. The normal rule kills the
motors when the drone is flipped past 2 rad, which would kill every inverted throw. In throw mode the kill threshold
is pushed out of reach for 2 s after arming
([sim lib.rs at 7f7d041](https://github.com/murmur-dance/murmur/blob/7f7d041c3e378590275ec20b7ea60e8657ce163e/crates/sim/src/lib.rs#L177)):

```rust
let limits = if throw_mode && t < arm_delay + 2.0 { Limits { kill_tilt: 4.0, ..Limits::default() } } else { Limits::default() };
```

The second is the mixer fix in the next section
([mixer.rs at 7f7d041](https://github.com/murmur-dance/murmur/blob/7f7d041c3e378590275ec20b7ea60e8657ce163e/crates/core/src/mixer.rs#L51-L54)):

```rust
// When the differential span equals max_thrust, float rounding can leave lo a hair above hi;
// `clamp` would panic (found by the throw-recovery Monte Carlo), so order the bounds first.
let (lo, hi) = (-dmin, g.max_thrust - dmax);
let c = if lo > hi { 0.5 * (lo + hi) } else { c_req.clamp(lo, hi) };
```

## What didn't work

The first run panicked. When the requested torque used up exactly all the motor thrust, float rounding left the
mixer's lower bound a hair above its upper bound, and `clamp(min, max)` panics on that. The hover tests never got
near that corner, but 300 tumbling drones found it in the first batch. There's now a regression test that sweeps the
full-span case.

The failsafe was wrong for this job too: "flipped over, kill the motors" is the right rule in flight and the wrong one
in a throw. And the arm delay here is a timer, not a throw detector, so the hard part of knowing when a throw has
happened is still unbuilt.

## Numbers

E9-sim, ideal-state sim, `cargo run --release -p murmur-sim --bin throw` at
[7f7d041](https://github.com/murmur-dance/murmur/commit/7f7d041c3e378590275ec20b7ea60e8657ce163e), 300 throws per row.
Re-running it reproduces the build-log numbers exactly.

| arm delay | success | median altitude lost | p95 altitude lost | crashes |
|---|---|---|---|---|
| 50 ms | 99.7% | 0.57 m | 1.08 m | 1 |
| 100 ms | 99.3% | 0.67 m | 1.26 m | 2 |
| 150 ms | 97.7% | 0.83 m | 1.64 m | 7 |
| 200 ms | 94.3% | 1.05 m | 2.00 m | 17 |
| 300 ms | 67.0% | 1.65 m | 2.00 m | 99 |

Pass line (at least 95% at every delay up to 150 ms): **pass**, in ideal-state sim. The row is on the
[experiments page](@/experiments.md).

## What this does not show

True state goes straight into the controller. A real drone has to estimate its attitude in the middle of the tumble,
and its position fixes may drop out. Motor spin-up is a 20 ms first-order lag I haven't measured, with no ESC latency.
The arm delay is an input, not a detector. Nothing here has touched hardware.

## What's next

Feed the controller an estimated attitude instead of the true one. In free fall the accelerometer reads about zero,
so the next question is what that costs. Then thrust-stand measurements of real motor spin-up, and a throw detector.
The IMU placeholders are tracked in [#5](https://github.com/murmur-dance/murmur/issues/5).

## Takeaway

Recovery is a race against the floor. Each extra 50 ms of delay costs 0.10 to 0.30 m of median altitude, more the
longer the delay, and by 300 ms a third of throws crash. The design target from this run is detect, arm and
spin up in under 150 ms, with a release height of at least 1.7 m for p95 margin. And a Monte Carlo is worth running
for its own sake: it found a panic that no hover test would have reached.
