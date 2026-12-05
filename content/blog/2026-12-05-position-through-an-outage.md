+++
title = "Position estimator: correcting the tilt from the sweeps turns a 2.9 m outage into 31 mm, and the throw test can't tell"
description = "The first position estimator lost 1.18 m in a one-second Lighthouse outage on a circle, and with the controller flying on it the drone left the room. Letting the sweeps also correct the attitude estimate's tilt holds a one-second outage to 19 mm in hover and 31 mm on the circle. The throw line passes with either estimator, so it tests neither. Sim only, every parameter a PLACEHOLDER."
authors = ["Scott Friedman"]
weight = 10
[taxonomies]
categories = ["Build log", "estimator", "sim"]
+++

The [first position estimator](/blog/lighthouse-position-estimate/) lost 1.18 m in a one-second Lighthouse outage on a
circle. With the controller flying on it, the drone left the room. A filter that also corrects the attitude estimate's
tilt from the sweeps holds a one-second outage to 19.31 mm in hover and 31.39 mm on the circle, in estimated-state sim
with every parameter a PLACEHOLDER. The throw test passed with both the old filter and the new one, so it tests
neither.

<!-- more -->

## The question

Lighthouse goes dark whenever something gets between the stations and the drone's photodiodes. A dancer, another drone,
or my own hand during a throw can each cause it. Session 16's position estimator dead-reckoned through those gaps on
the accelerometer, rotated into the world by the attitude estimate. In hover, a one-second outage cost 60.12 mm. On a
1.4 m/s circle it cost 1180.15 mm, and with the controller flying on the estimate the error fed itself
([murmur-dance/murmur#46](https://github.com/murmur-dance/murmur/issues/46)).

So the question for session 19: can the estimate stay usable through an outage of up to one second, with the controller
flying on it? I asked it in three places: hover, the circle, and a throw where my hand covers the receiver before
release. And the fix must not cost the accuracy session 16 had.

## What the physics suggests

The cause was already written down. The attitude estimator (Mahony) treats the accelerometer as "up" whenever its
magnitude is near 1 g. In a steady turn the accelerometer reads along the thrust axis, which leans into the turn. So the
estimated "up" leans too, and the rotated accelerometer loses the turn's horizontal acceleration. With a sweep every
10 ms, the position updates paper over it. In an outage, nothing does.

The way out is to stop asking the accelerometer for "up" in flight. Instead, let the position fixes correct the tilt.
A tilt error is visible in position: lean the estimate by theta and the dead reckoning picks up g theta of acceleration
that isn't there, and the next sweeps see the drift. So the filter gets two more states, a small world-frame tilt
correction about x and y. The sweeps correct all eight. After each sweep the correction is handed to the attitude
estimate and zeroed. Mahony keeps integrating the gyro and keeps the throw-time rules it already had. In normal flight
its accelerometer is off. Heading stays with the Lighthouse yaw fit, and there are no bias states.

One more change rides along. Session 16 set the acceleration process noise to 0.01 m^2/s^3 to absorb the tilt leak. With
the leak modelled, an analysis (not a run) said 1e-4 drops the velocity estimate's noise from about 2 cm/s to about
3.4 mm/s. That matters, because velocity error is the other big term in a one-second outage. Two changes at once would
muddy which one helped, so attribution rows were registered to run each alone.

The pass lines, written before any code:
- Session 16's four lines stay as regressions: under 30 mm in hover, under 50 mm on the circle, controller on the truth
  and on the estimate.
- Hover and circle, closed loop, outage L = 0.25, 0.5 and 1 s. In every seed: the estimate's error and the drone's
  departure from its no-outage path both stay under 0.10 m, from the outage's start to 1 s after its end. The error is
  then back inside session 16's line.
- Throws: at least 285 of 300 at each arm delay up to 150 ms, with the hand covering the receiver for up to 1 s before
  release.

Why 0.10 m: it is E1's hover line, taken as a maximum. Nobody else set one, so this was my choice.

My predictions: 10-40 mm in hover and 20-80 mm on the circle at 1 s, with the heading error the circle's largest term.
Throws within 5 of the uncovered row. The old filter at least 0.5 m on the circle.

## The setup

- **Hover and circle**: session 16's scenarios, unchanged.
  - 20 seeds, 20 s from the ground.
  - Two PLACEHOLDER stations, both switched off over [12, 12 + L) s.
  - Each outage run is compared with the same seed's run without one.
- **Throws**: the E9 protocol. 300 random throws, released at 2 m with up to 8 rad/s and 3 m/s, recovering to 1.5 m.
  Success is no ground contact and under 10 cm RMS over the last 2 s.
  - Before release: the drone is held still for 3 s, then turned for 1 s to the throw's start attitude. Then comes a
    0.3 s wind-up from the earlier hand model.
  - The hand covers one photodiode of four while holding the drone, and all four for the last L s.
  - After release, 0.3 s with no sweeps stands in for the tumble.
- **Domain**: estimated-state sim. Position, velocity and attitude all come from estimators. Every sensor, hand and
  airframe number is a PLACEHOLDER.

There were six controls, each able to void the run. The old filter's mode had to reproduce session 16's loop bit for bit,
in all 160 cases. And it had to fail the circle line, so the line can fail.

## Implementation

The tilt states enter through the prediction. If the true attitude is the estimate turned by theta, the rotated
accelerometer u gains theta cross u. So the Jacobian's columns are x cross u and y cross u
([tiltpos.rs at 7f7012b](https://github.com/murmur-dance/murmur/blob/7f7012b74d90390b53f0f919155ea31b500e63eb/crates/core/src/tiltpos.rs#L41-L44), and
[the predict step](https://github.com/murmur-dance/murmur/blob/7f7012b74d90390b53f0f919155ea31b500e63eb/crates/core/src/tiltpos.rs#L101-L113)):

```rust
fn tilt_jac(v: V3) -> (V3, V3) {
    (V3::new(0.0, -v.z, v.y), V3::new(v.z, 0.0, -v.x))
}

    // F = [[I, dt I, dt^2/2 G], [0, I, dt G], [0, 0, I]], G = [x cross u, y cross u].
    let (gx, gy) = tilt_jac(u);
    let g = [[gx.x, gy.x], [gx.y, gy.y], [gx.z, gy.z]];
    // ...
    for i in 0..3 {
        f[i][i + 3] = dt;
        for c in 0..2 {
            f[i][6 + c] = 0.5 * dt * dt * g[i][c];
            f[i + 3][6 + c] = dt * g[i][c];
        }
    }
```

After every sweep, the correction goes into the attitude estimate, in the world frame
([lib.rs at 7f7012b](https://github.com/murmur-dance/murmur/blob/7f7012b74d90390b53f0f919155ea31b500e63eb/crates/sim/src/lib.rs#L1706-L1716)):

```rust
            OutState::Tilt(e) => {
                let u = e.update_sweep(st, rx, sw, m.q());
                m.rotate_world(e.take_tilt());
                u
            }
```

A sign error in G, or a reset applied in the body frame instead of the world frame, would each turn the correction the
wrong way. The test that guards both starts the estimate 20 mrad off at a heading of 2.5 rad. At my first choice of
1 rad, a body-frame reset still converges, because cos 1 is positive. Both mutants fail that test.

## What didn't work

- **My control's tolerance.** I registered that the hand's still hold moves less than 1e-4 m. The 300-step half-sine
  wind-up sums to v0 times (1 - 9.14e-6), not v0. So the backward-integrated hold drifts, 0.11 mm over 4 s for a 3 m/s
  throw. The run would have voided on the fastest throws. I amended the tolerance before any run, in its own commit with
  the data
  ([ab0dfb2](https://github.com/murmur-dance/murmur/commit/ab0dfb26fa17a5015ee20d1fed71eea66f86678e)).
- **A mutant I said would die.** Removing the reset, so that the correction never reaches the attitude, passed my first
  seven tests. I then wrote, in the result, that with zero gyro bias the gyro alone holds the attitude for 20 s. That
  was wrong. A diagnostic I ran afterwards (unregistered, forecast first) shows the gyro alone drifts up to 12.98 mrad by
  12 s, and the mutant had only survived short tests with loose thresholds. A bias test now kills it.
- **The diagnostic itself.** It ran session 16's filter with the accelerometer off but no tilt correction. I predicted
  that turning the accelerometer off would do most of the work. It doesn't: 90.69 mm in hover and 89.23 mm on the circle
  at 1 s, against 19.31 and 31.39 with the correction.
- **The throw test is blind.** Every throw row came out 299 / 298 / 293 at 50, 100 and 150 ms: the new filter at every
  cover up to 2 s, the old filter, and a gyro bias. Those are the counts with the true position. The controller does fly
  the estimate (all 300 traces differ from the truth-fed run). But a few centimetres at arming change no throw's
  outcome. The throw line passed, and it says nothing about the estimator
  ([murmur-dance/murmur#52](https://github.com/murmur-dance/murmur/issues/52)).
- **Smaller misses.**
  - I said the circle would cross 0.10 m at a 2 s outage. It reached 86.73 mm, and its departure came 0.49 mm short of the
    line.
  - I said a few percent of throws would get no fix in the hold. It was 2 of 300.
  - I said the lower process noise without tilt states would fail through the outage. It ran away before the outage
    began.
- **A metric that measured the wrong instant.** "Error at the outage's end" was sampled after that step's first returning
  sweep. So session 16's 880.68 mm "at 13 s" wasn't the end-of-outage error either. Both records now say so.

The next step is gyro bias. A 0.01 rad/s bias takes the one-second outage from 19.31 / 31.39 mm to 52.70 / 62.66 mm,
because nothing estimates the bias in flight
([murmur-dance/murmur#53](https://github.com/murmur-dance/murmur/issues/53)).

## Numbers

Closed loop, worst over 20 seeds, max |p_hat - p| from the outage's start to 1 s after its end.
[E2-sim-out in the experiment record](@/experiments.md).

| condition | hover | circle | domain | commit |
|---|---|---|---|---|
| session 16 lines, RMS error, no outage (new filter) | 0.61 mm | 0.61 mm | estimated-state sim | 7f7012b |
| same, old filter (session 16) | 0.95 mm | 2.15 mm | estimated-state sim | f09c8b8 |
| outage 0.25 s | 2.78 mm | 3.79 mm | estimated-state sim | 7f7012b |
| outage 0.5 s | 6.61 mm | 10.37 mm | estimated-state sim | 7f7012b |
| outage 1 s (line 100 mm) | 19.31 mm | 31.39 mm | estimated-state sim | 7f7012b |
| outage 2 s (informational) | 65.92 mm | 86.73 mm | estimated-state sim | 7f7012b |
| outage 1 s, old filter | 65.49 mm | 2901.96 mm | estimated-state sim | 7f7012b |
| outage 1 s, new filter, process noise 0.01 | 45.76 mm | 42.21 mm | estimated-state sim | 7f7012b |
| outage 1 s, old filter, process noise 1e-4 | 48.36 mm | 251518.22 mm | estimated-state sim | 7f7012b |
| outage 1 s, accelerometer off, no tilt correction | 90.69 mm | 89.23 mm | estimated-state sim (diagnostic) | 490e202 |
| outage 1 s, gyro bias 0.01 rad/s, new filter | 52.70 mm | 62.66 mm | estimated-state sim | 7f7012b |
| outage 1 s, gyro bias 0.01 rad/s, no tilt correction | 810.39 mm | 831.05 mm | estimated-state sim (diagnostic) | 490e202 |
| tilt error of the attitude estimate at 12 s, circle | | 2.85 mrad (old filter, open loop: 233.83) | estimated-state sim | 7f7012b |

| throws, 300 each | 50 ms | 100 ms | 150 ms | domain | commit |
|---|---|---|---|---|---|
| new filter, cover 0 to 2 s; old filter; gyro bias 0.01 | 299 | 298 | 293 | estimated-state sim | 7f7012b |
| true position and attitude (E9-sim) | 299 | 298 | 293 | ideal-state sim | E9-sim record (`bin/throw`) |

One more thing turned up. Session 16's circle ran at 1.418 m/s, against 0.875 m/s from my analysis, and I couldn't say
why. The new filter flies the same setpoint at 0.954 m/s, with the controller on the true position in both. So the old
attitude estimate under-read the lean, and the attitude loop leaned further.

## What this does not show

- A real venue's outages. Here both stations switch off for a fixed time; dancers, drones and the airframe occlude in
  other ways.
- Gyro or accelerometer bias in flight beyond one stress row. Heading as a filter state.
- That throws need the new filter (#52 above).
- What the position loop should do when fixes stop: hold, land, or limit acceleration.
- The error at the instant an outage ends.
- The eight-state filter's cost on the flight MCU.
- LH2's two slanted planes and their time skew, reflections, more stations. Any hardware.

## What's next

- [murmur-dance/murmur#53](https://github.com/murmur-dance/murmur/issues/53): gyro bias in flight. Bias states, or
  feeding Mahony's integral from the tilt correction.
- [murmur-dance/murmur#52](https://github.com/murmur-dance/murmur/issues/52): a throw criterion that a position estimate
  can fail.
- [murmur-dance/murmur#46](https://github.com/murmur-dance/murmur/issues/46) stays open, with what the position loop does
  on loss of fixes.
- [murmur-dance/murmur#42](https://github.com/murmur-dance/murmur/issues/42): the reference platform, where real
  Lighthouse outages can be measured.

## Takeaway

The old estimator's outage problem wasn't the outage. It was an attitude estimate that leaned into every turn, which
the fixes hid until they stopped. Letting the sweeps correct the tilt holds a one-second outage to 19 mm in hover and
31 mm on the circle, and I was wrong about which half of the change did the work. The throw line passed with both
filters, so it tests neither of them.
