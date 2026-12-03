+++
title = "Controller: first hover (in a simulator) and the integrator that wouldn't let go"
description = "Takeoff overshoot of 18.6% from integrator windup on the ground; conditional integration took it to 3.1%. Ideal-state sim."
authors = ["Scott Friedman"]
weight = 1
[taxonomies]
categories = ["Build log", "controller", "sim"]
+++

The first thing my controller did was take off too hard. From the ground to a 1 m setpoint, the simulated drone
overshot to 1.186 m and took 6.7 s to settle. The cause was an integrator filling up while the drone sat on the
floor; one condition took the overshoot to 3.1%. All of this is ideal-state simulation on placeholder airframe
numbers.

<!-- more -->

## The question

Before any sensor gets involved, does the cascaded controller fly a 45 g quad cleanly in a perfect world? The cascade
is position PID, then quaternion attitude P, then body-rate PI, then an X-quad mixer that gives attitude priority
when the motors saturate. If it can't hover in an ideal simulator, nothing after this matters.

## What the physics suggests

An integral term accumulates position error over time. A drone sitting on the floor with a 1 m setpoint has 1 m of
error and can't reduce it until the motors produce more than its weight. So the integrator keeps charging during
those first moments, and when the drone finally lifts off it carries that stored correction past the target.

I didn't write a prediction down before this run. The project's rule about registering predictions first came
later, partly because of runs like this one.

## The setup

- Domain: ideal-state sim. True position, velocity and attitude go straight into the controller.
- Plant at 1 kHz, position loop at 100 Hz.
- `QuadParams::micro45()`, every number PLACEHOLDER: 45 g, guessed inertia, 2.5:1 thrust-to-weight, 20 ms motor lag.
- Two scenarios from `cargo run --release -p murmur-sim`:
  - Hover from the ground to 1 m, no gyro noise.
  - A 1 m step in x at 6 s plus a 0.03 N gust from 8 to 9 s, with gyro noise 0.02 rad/s.

## Implementation

The fix is conditional integration: only accumulate when the drone is already near the setpoint
([control.rs at 7f7d041](https://github.com/murmur-dance/murmur/blob/7f7d041c3e378590275ec20b7ea60e8657ce163e/crates/core/src/control.rs#L80-L85)):

```rust
// Conditional integration: only accumulate when close to the setpoint, so a takeoff from
// the ground or a large step does not wind the integrator up (found in sim: 18.6% z
// overshoot on takeoff before this change).
if ep.norm() < self.g.i_zone {
    self.integ = self.integ + ep * dt;
}
```

`i_zone` is 0.3 m.

## What didn't work

The plain integrator, obviously. The less obvious part is that the fix is a heuristic with a guessed threshold. I
picked 0.3 m, not derived it, and it has never seen a real airframe. A drone that's pushed more than 0.3 m off its
setpoint and held there, by a gust that doesn't let up, gets no integral help at all. And there was no
prediction to score, so the run taught me less than it could have.

## Numbers

Hover from the ground to 1 m, and the x step with a gust. Ideal-state sim, placeholder airframe.

| | z peak | overshoot | settled within 2 cm | x peak after step + gust | RMS, last 5 s |
|---|---|---|---|---|---|
| before (no conditional integration) | 1.186 m | 18.6% | 6.67 s | 1.288 m | 2.3 cm |
| after (`i_zone` 0.3 m) | 1.031 m | 3.1% | 3.73 s | 1.154 m | 1.6 cm |

Both rows come from `cargo run --release -p murmur-sim` at commit
[7f7d041](https://github.com/murmur-dance/murmur/commit/7f7d041c3e378590275ec20b7ea60e8657ce163e), rustc 1.99.1.
The "before" row is the same commit with `i_zone` set to 1e9, so the integrator never switches off. Re-running
both reproduces the numbers first recorded in the build log. E1-sim (hover RMS under 10 cm with gyro noise
0.05 rad/s) passes at 0.2 mm; see the [experiments page](@/experiments.md).

## What this does not show

Anything about flight. True state goes into the controller, so there's no estimator lag and no sensor noise
beyond a little gyro jitter. The airframe numbers are guesses, and the motors are a first-order lag rather than
anything measured. There is no ESC behavior at all. The honest summary is that the controller structure and the
mixer behave in an ideal world.

## What's next

Sensor models and an attitude estimator in the simulator, then a frame on a scale and a motor on a thrust stand.
The IMU placeholders are tracked in [#5](https://github.com/murmur-dance/murmur/issues/5).

## Takeaway

The integrator didn't know the drone was sitting on the floor, so it kept trying harder. Telling it to wait
until the drone is close cut takeoff overshoot from 18.6% to 3.1% in simulation. The threshold is a guess,
and the win is only as real as the ideal simulator it came from.
