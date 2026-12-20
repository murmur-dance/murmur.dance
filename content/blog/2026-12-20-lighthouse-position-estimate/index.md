+++
title = "Position estimator: millimetres with two Lighthouse stations, and a metre lost in a one-second outage"
description = "The first position estimator, a Kalman filter driven by the accelerometer and corrected by every Lighthouse sweep angle, meets E2's line in simulation with room to spare: 0.95 mm worst in hover, 2.15 mm on a circle. It fails with one station in view, and a one-second outage in a turn costs 1.18 m. Sim only, every parameter a PLACEHOLDER."
authors = ["Scott Friedman"]
weight = 9
[taxonomies]
categories = ["Build log", "estimator", "sim"]
+++

Every simulated flight so far was handed its true position. This one builds the estimator the firmware will fly on: the
accelerometer predicts, and every Lighthouse sweep angle corrects. In simulation it beats E2's line more than ten times
over with two stations in view. It fails with one, and it loses 1.18 m in a one-second outage on a circle. Every
Lighthouse and IMU number is still a PLACEHOLDER.

<!-- more -->

## The question

E2 is the project's localization experiment: accuracy against ground truth, under 3 cm static and under 5 cm moving.
Until session 16, every result on this blog carried "ideal position" in its domain label. The controller got the true
position and velocity, and only attitude came from an estimator. Lighthouse was already in the loop as the heading
source ([the heading post](/blog/lighthouse-heading-the-gate-chose-the-noise/)), and its yaw fit already solved for
position. It treated position as a nuisance and threw it away.

So, two questions:
- Does a position estimator on the same PLACEHOLDER sweeps meet E2's line, in hover and in motion?
- If the controller flies on that estimate instead of the truth, does E1's hover line (under 10 cm) still hold?

## What the physics suggests

A station measures two angles to every photodiode it sees. With the assumed noise, 5e-4 rad per angle, at about 3 m,
each angle pins the receiver to about 1.5 mm across the station's line of sight. Along that line it says almost
nothing. Range from one station comes only from the spread of the four photodiodes, a 30 by 15 mm rectangle, which is
tiny against 3 m. The two stations sit on opposite corners of the room, high up, and their lines of sight to the drone
cross at roughly a right angle, so each station's blind direction is the other's good one. So: sub-millimetre with both
stations in view, and a failure with one.

The filter is the plainest one that fits. The state is position and velocity, six numbers. Between sweeps, it
integrates the accelerometer, rotated into the world by the attitude estimate. On a sweep, each angle is one scalar
update, linearized at the current estimate. The process noise is the one real tuning choice. Analysis, not a run, picked
0.01 m^2/s^3. At 1 the velocity estimate would be noisy at about 0.1 m/s; at 0.01 it's about 2 cm/s, still fast enough
to follow a turn. There's no innovation gate, because the simulation has no reflections to reject.

One weakness I knew going in. The attitude estimator trusts the accelerometer as "up" whenever its magnitude is near
1 g. In a steady turn the accelerometer reads along the thrust axis, so the estimated "up" leans toward thrust, and the
rotated accelerometer loses the turn's horizontal acceleration. With a sweep every 10 ms that should cost little. In an
outage, dead reckoning is all there is.

I registered the predictions before any code:

- Hover, worst seed: 0.2-1.5 mm (line 30 mm). Circle: 0.5-3 mm (line 50 mm), at about 1.0 m/s.
- Controller on the estimate: within 1.5x of those, and a hover tracking error of 1-10 mm against the truth-fed
  controller's 0.2 mm.
- Sweep noise scaled up: the circle breaks between 16x and 64x, and the hover holds even at 256x, with 1-3 cm.
- One station off: both lines fail, with 2-6 cm in hover.
- A one-second outage: 1-5 cm in hover, 10-40 cm on the circle, back under 1 cm within 0.1 s.
- The firmware's station poses wrong by 2 cm and 2 mrad: an offset of 1-3 cm, at the edge of the hover line.

## The setup

- Two scenarios, 20 s each, starting on the ground at rest:
  - E1's hover at (0, 0, 1) m;
  - a circle whose setpoint has a 0.7 m radius at 2 rad/s, 1 m up. The setpoint carries no velocity, so the drone lags it.
- 20 seeds per row. The metric is the RMS of the 3D error between estimate and truth over the last 10 s.
- The estimate starts 0.37 m from the truth.
- Open loop: the controller flies on the truth and the estimator runs alongside. Closed loop: the controller flies on the
  estimate.
- The room is the heading post's, with session 13's gated yaw fit. Gyro noise is 0.05 rad/s and accelerometer noise
  0.05 m/s^2, with no biases.
- Domain: the estimate is an estimated-state sim. Closed loop is fully estimated-state: position, velocity and attitude
  all come from estimators. IMU- and Lighthouse-model sim, every parameter PLACEHOLDER.
- Three controls had to hold or the run was void:
  - C1: the new simulation loop, with the yaw fit started at the true position, reproduces the old loop bit for bit;
  - C2: with both stations off, every seed fails the hover line;
  - C3: closed loop's trajectory differs from open loop's.
- Registered at [723dadc](https://github.com/murmur-dance/murmur/commit/723dadc9f67cefdcafc2f019123739c9a659640c), run
  once at [f09c8b8](https://github.com/murmur-dance/murmur/commit/f09c8b87fdb1d0c5502a514b3643b9f73d0f023d), clean, in
  2.6 s.

## Implementation

The sweep update, from
[position.rs at f09c8b8](https://github.com/murmur-dance/murmur/blob/f09c8b87fdb1d0c5502a514b3643b9f73d0f023d/crates/core/src/position.rs#L167-L191).
It's `no_std` and runs unchanged in the simulator and on the flight MCU:

```rust
pub fn update_sweep(&mut self, st: &Station, rx: &Receiver, sw: &Sweep, q: Quat) -> SweepUpdate {
    let r = self.g.sigma * self.g.sigma;
    let mut u = SweepUpdate::default();
    for i in 0..rx.n.min(MAX_SENSORS) {
        if !sw.seen[i] {
            continue;
        }
        let off = q.rotate(rx.sensors[i]);
        for axis in 0..2 {
            let applied = match angle_gradients(st, self.p() + off) {
                Some(((az, el), (g_az, g_el))) => {
                    let (meas, pred, g) = if axis == 0 { (sw.angles[i].0, az, g_az) } else { (sw.angles[i].1, el, g_el) };
                    self.scalar_update(wrap(meas - pred), g, r)
                }
                None => false,
            };
            if applied {
                u.used += 1;
            } else {
                u.skipped += 1;
            }
        }
    }
    u
}
```

`scalar_update` is a Joseph-form Kalman update with the gradient in position only. Each photodiode's offset is rotated
by the attitude estimate, so a tilt error leaks into position at the scale of the 17 mm offsets. In the simulator, each
sweep goes first to the yaw fit, now started from the position estimate instead of the truth, and then to the position
update ([lib.rs at f09c8b8](https://github.com/murmur-dance/murmur/blob/f09c8b87fdb1d0c5502a514b3643b9f73d0f023d/crates/sim/src/lib.rs#L1560-L1576)).

The code is additions only: the diff against main deletes no line, so every earlier result's code path is untouched.
Two new test files hold 13 tests, among them:
- the measurement gradient against a finite difference;
- the covariance staying exactly symmetric and positive over 20,000 steps;
- one station leaving the range variance more than 100 times the cross-range variance.

Of 17 deliberate bugs, the tests caught 14. I wrote down the three survivors before running them.

## What didn't work

**My prediction of the circle's speed was arithmetic on the wrong gains.** I registered "about 1.0 m/s" from a linear
analysis of the position loop, done with the vertical gains. The horizontal gains give 0.875 m/s, and the drone actually
flew 1.418 m/s. Neither number explains the run, and I haven't explained it either. The guard I registered, at least
0.8 m/s, held. "Moving" in this post means about 1.4 m/s.

**My first test of the closed loop assumed the wrong physics.** The test switched Lighthouse off, so the estimate would
keep its start error, and expected the drone to settle that far from the setpoint. Instead it ran away: after 5 s the
truth was at (-4.05, 5.84, 0.71) m. That's the turn weakness above, feeding itself. The controller tilts to move the
estimate, the attitude estimator leans "up" toward the thrust, and the estimate under-reads the acceleration, so the
controller keeps commanding it. My second test's window opened too early, while the horizontal integrator was still
unwinding (4.2 mm against a 3 mm tolerance). I moved the window, not the tolerance.

**The outage was worse than I said, up to three times over my range.** Hover lost 60.12 mm in the one-second outage,
against my 1-5 cm, and the circle lost 1180.15 mm, against 10-40 cm. Recovery was fast once the sweeps came back:
0.010 s in hover, 0.120 s on the circle, the second just over my 0.1 s.

**Two more wrong predictions.** The hover does not hold at 256x sweep noise: it reaches 73.60 mm. And the 2 cm station
pose error is not at the edge of the hover line; it is half the line.

**Process slips.** A probe meant only to show that a control can void the run printed one real number, on seeds the run
doesn't use: 0.9 mm. It previewed the result before the run. In the write-up I cited an issue number before the issue
existed, and called a 0.03 mm difference 0.04. A check of every number against the run's output caught both before the
commit.

The next step is
[#46](https://github.com/murmur-dance/murmur/issues/46): what the firmware does when the fixes stop, and whether the
attitude estimator should stop trusting the accelerometer as "up" while the position filter knows the drone is
accelerating.

## Numbers

All rows: estimated-state sim, IMU- and Lighthouse-model, PLACEHOLDER parameters, 20 seeds, last 10 s, run at
f09c8b8 ([E2-sim result](https://github.com/murmur-dance/murmur/blob/9b409540c51eba2afaf2c652dfe241760887d773/docs/EXPERIMENTS.md)).

| row | worst / median RMS error | worst max error | line | verdict |
|---|---|---|---|---|
| hover, open loop | 0.95 / 0.91 mm | 2.56 mm | < 30 mm | PASS |
| circle, open loop (lowest mean speed 1.418 m/s) | 2.15 / 2.11 mm | 4.56 mm | < 50 mm | PASS |
| hover, closed loop | 0.95 / 0.91 mm | 2.57 mm | < 30 mm; tracking < 100 mm | PASS (tracking 4.37 mm) |
| circle, closed loop (1.461 m/s) | 2.21 / 2.17 mm | 4.73 mm | < 50 mm | PASS |

The closed-loop circle's tracking error is 597.56 mm. That's the controller lagging a setpoint that carries no velocity,
not the estimate.

{{ <figure dir={page.colocated_path} src="e2-noise-reach.svg"
  alt="Worst RMS position error against the sweep-noise multiplier, hover and circle, open loop, with the 30 mm and 50 mm lines"
  caption="Estimated-state sim, 20 seeds per point. The circle crosses its 50 mm line between 16x and 64x sweep noise (84.79 mm at 64x). The hover crosses its 30 mm line between 64x and 256x (73.60 mm at 256x). The 1x points are the main rows; the rest are the table below."
  source="murmur@99615de, `cargo run --release -p murmur-sim --bin fig -- e2-noise-reach`, seeds i = 0-19: gyro 1600 + i, accel 1700 + i, Lighthouse 1800 + i" /> }}

Stress rows, open loop, informational:

| row | hover worst / median | circle worst / median | circle max |
|---|---|---|---|
| sweep noise x 4 | 2.73 / 2.65 mm | 8.49 / 8.29 mm | 14.81 mm |
| sweep noise x 16 | 8.17 / 7.60 mm | 21.65 / 20.74 mm | 40.99 mm |
| sweep noise x 64 | 24.49 / 21.30 mm | 84.79 / 80.03 mm (fails) | 136.27 mm |
| sweep noise x 256 | 73.60 / 60.85 mm (fails) | 262.10 / 245.70 mm | 411.11 mm |
| station 1 off | 42.00 / 33.91 mm (fails) | 350.20 / 341.78 mm (fails) | 701.94 mm |
| 1 s outage | 5.06 / 3.44 mm (max 60.12) | 181.09 / 174.57 mm | 1180.15 mm |
| station poses 2 cm / 2 mrad off | 15.32 / 15.29 mm | 15.84 / 15.80 mm | 20.75 mm |

From 16x noise up, the gated yaw fit accepts no heading fix at all. The circle's heading drifts to 0.4811 rad, and its
position still stays inside the line at 16x.

## What this does not show

- Any other localization stack. E2 compares stacks; this is Lighthouse alone.
- Lighthouse 2's real geometry. A real sweep is two slanted planes some milliseconds apart, and at 1.4 m/s a 10 ms skew
  is 14 mm. Here both angles are taken at one instant.
- Timing jitter shared by one sweep's photodiodes, reflections (which is why there's no gate), calibration error beyond
  one stress row, more than two stations, people or drones in the beam.
- Throws: position through a tumble and its reacquisition.
- A real IMU, an accelerometer bias, the update's cost on the MCU.
- An outage with the controller on the estimate. The runaway test says it would go badly; it isn't a registered row.
- Where the Lighthouse-off control's 1.04 m comes from. The simulated accelerometer reads no ground force before
  lift-off, which may be part of it. I didn't separate it.
- Three of my deliberate bugs pass the tests. The finest is sampling the estimate 1 ms early: the alignment test
  resolves 10 ms, not 1.

## What's next

- [#46](https://github.com/murmur-dance/murmur/issues/46): loss of fixes, and the attitude estimator's "up" while
  accelerating.
- [#47](https://github.com/murmur-dance/murmur/issues/47): one station cannot range, so the venue needs two stations in
  view everywhere the drone flies. That's a placement constraint for the bench.
- [#42](https://github.com/murmur-dance/murmur/issues/42): the reference platform, a Crazyflie with the Lighthouse deck
  and two base stations. It's ordered. E2 on the bench gets measured against these numbers, and the real sweep noise
  replaces the 5e-4 rad guess ([#38](https://github.com/murmur-dance/murmur/issues/38)).

## Takeaway

With two stations in view, the position estimate is not the weak part: on the sim's assumptions it beats E2's line more
than ten times over, and flying on it costs the hover 4.37 mm. The weak parts are geometry and gaps. One station can't
range, and a one-second outage in a turn costs over a metre, because the attitude estimator mistakes the turn for
gravity. Every number here rests on PLACEHOLDER sweeps from an idealized Lighthouse, and the next numbers come from a
real one.
