+++
title = "Position filter: what bias mode's bias estimate is made of, and the gyro bias where it starts to pay"
description = "Bias mode beats tilt mode once the gyro bias passes 0.0015-0.003 rad/s, inside what the sim's calibration leaves behind, and its 1.2 mrad/s bias floor is mostly the gyro's own noise, then sweep noise. So neither filter wins yet; the bench decides. Estimated-state sim."
authors = ["Scott Friedman"]
weight = 12
[taxonomies]
categories = ["Build log", "estimator", "sim"]
+++

The last post left two questions about the position filter that estimates the gyro's bias. In estimated-state
simulation, with every parameter a placeholder, that filter starts to beat the simpler one once the gyro bias passes
0.0015-0.003 rad/s. That is right inside what the simulated calibration leaves behind. Its bias estimate's floor of
about 1.2 mrad/s turns out to be mostly the gyro's own noise, with Lighthouse sweep noise next. So neither filter wins
yet. The bench decides.

<!-- more -->

## The question

[The last post](/blog/position-filter-bias-and-qa/) gave the position filter three gyro-bias states. I call that
filter bias mode, and the one without them tilt mode. With the bias states, a 1 s Lighthouse outage costs about the
same at any bias, but they aren't free. With no bias at all, bias mode's 1 s outage is 1.44 mm worse than tilt mode's
in hover and 6.33 mm worse on a circle. And its x-y bias estimate is off by about 1.2 mrad/s at every bias, zero
included. That left two open questions
([#55](https://github.com/murmur-dance/murmur/issues/55)):

1. Why does the bias estimate sit near 1.2 mrad/s, even when there is no bias to find?
2. Somewhere between no bias and 0.005 rad/s, bias mode starts to beat tilt mode. Where, in hover and on the circle,
   for 1 s and 2 s outages?

Why now: whether bias mode replaces tilt mode was waiting on these two answers. The last session had also taught me to
check the filter on a drone sitting still before recommending anything
([#65](https://github.com/murmur-dance/murmur/issues/65)), so that check became a registered line this time.

## What the physics suggests

The floor first. At 12 s the error was the same with no bias as with 0.05 rad/s. So it isn't what's left of the
starting error: 50 mrad/s of starting error would still show. The simulated
[gyro](@/learn/what-the-drone-can-feel/index.md) has white noise of 0.05 rad/s on every 1 ms step. To the filter, a
bit of noise that happens to lean one way looks just like a bias. A filter that starts with a wide guess about the bias
should end up putting the average tilt rate since take-off into its estimate. The noise averaged over 12 s has a
spread of about 0.46 mrad/s per axis. The worst of 20 seeds of a two-axis size is about 2.6 times that, so about
1.2 mrad/s. That's the size seen.

So I registered that the floor would:
- mostly go away without gyro noise (to at most a third);
- barely change without accelerometer noise;
- fall with time;
- hardly depend on the two settings that tune the bias states.

The crossover came from a fit. Tilt mode's outage error grows with the bias roughly as the error at no bias and the
bias's own effect added in quadrature. Solving for where that meets bias mode's flat line put the crossover near
1.6 mrad/s in hover and 3-4 mrad/s on the circle.

I also registered how the result would turn into a recommendation, before seeing it. The simulated calibration leaves
a residual bias of p50 0.0023 and p95 0.0044 rad/s. If every crossover is below the p50, I recommend bias mode for a
calibrated drone. If any is above the p95, tilt mode. Otherwise neither.

## The setup

- **Domain**: estimated-state sim; IMU, Lighthouse and hand models in simulation; every parameter PLACEHOLDER.
- **Crossover grid**: both filters, hover and circle, 20 seeds, outages of 1 s and 2 s starting at 12 s. The gyro bias
  is 0 to 0.01 rad/s in 10 steps, in a random direction per seed.
- **Floor rows**: no bias, with the gyro noise off, the accelerometer noise off, both off, and two settings of the bias
  states changed, as diagnostics only.
- **Still-drone line (S1)**: a still drone with a 0.015 / -0.01 rad/s bias. After 20 s, the bias error must be under
  1e-3 rad/s and the tilt error under 2e-3 rad, for every bias-mode setting run.
- **Controls**: the run had to reproduce the last post's printed numbers exactly, or it was void.

## Implementation

Switching a noise source off sets its size to zero but keeps drawing its numbers, so no other random stream shifts
([`pos_bias_lo.rs`](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/crates/sim/src/bin/pos_bias_lo.rs#L171-L174)):

```rust
if !c.plain {
    sc.gyro_noise = if matches!(c.v, Var::V1 | Var::V3) { 0.0 } else { NOISE };
    imu.accel_noise = if matches!(c.v, Var::V2 | Var::V3) { 0.0 } else { NOISE };
}
```

A control checks the switch both ways. Run through this path with the noise on, the flight is bit-equal to the plain
case. With it off, every seed differs.

The filter's own idea of its bias error comes out of its covariance
([`lib.rs`](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/crates/sim/src/lib.rs#L1731-L1739)):

```rust
pub fn bias_sd_xy(&self) -> f32 {
    match self {
        OutState::Bias(e) => {
            let p = e.cov();
            (p[8][8] + p[9][9]).sqrt()
        }
        _ => f32::NAN,
    }
}
```

## What didn't work

**The floor's registered reading came out as "not the IMU's white noise".** The rule needed both scenarios, and the
circle missed. With the gyro noise off, 0.269 of the hover floor is left, inside the one-third line, but 0.378 of the
circle's. With both IMU noises off it's 0.392. The gyro noise is still by far the largest part. But I'd said the floor
was the gyro noise, and in the circle it isn't all of it.

**My follow-up forecast missed both ways.** I then ran an unregistered diagnostic, with its forecast written first. I
expected the rest to be the start-up transient: the estimate starts 0.37 m off, and the drone takes off from the
ground. It wasn't. Starting the estimate at the truth leaves 0.715 / 0.956 of the rest (hover / circle). Turning the
sweep noise off leaves 0.227 / 0.213. With both, hover keeps almost nothing (0.004 mrad/s at 12 s). The circle keeps a
steady 0.083 mrad/s that comes from the circling itself
([#67](https://github.com/murmur-dance/murmur/issues/67)). The still-drone case had misled me, because a still drone
with sweep noise alone gets to 0.035 mrad/s. A hovering drone that took off from the floor isn't still.

**One crossover missed.** I'd put the circle's crossover at 2 s between 0.002 and 0.005 rad/s. It's between 0.0015
and 0.002.

**Me.** My first write-up said every crossover's top was above the calibration p50 except hover's. The circle at 2 s
tops out at 0.002 too. I caught it before the next commit. Also, one test mutant (reading the z bias for y) survived
the first test I wrote, because all three axes start with the same spread. A second test kills it now.

The trackable next step is on the bench
([#43](https://github.com/murmur-dance/murmur/issues/43)): the real gyro's noise and the real calibration residual
decide this.

## Numbers

All estimated-state sim, every parameter PLACEHOLDER; `bin/pos_bias_lo` at 10c98a8, clean tree, 20 seeds. The rows are
in [docs/EXPERIMENTS.md](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md)
(E2-sim-bias-lo).

| condition | metric | value | commit |
|---|---|---|---|
| hover, 1 s and 2 s outage | gyro bias from which bias mode wins | (0.0015, 0.002] rad/s, both | 10c98a8 |
| circle, 1 s / 2 s outage | gyro bias from which bias mode wins | (0.002, 0.003] / (0.0015, 0.002] rad/s | 10c98a8 |
| no bias, 1 s outage, hover / circle | worst error, bias / tilt mode | 20.75 / 19.31 mm; 37.72 / 31.39 mm | 10c98a8 |
| 0.005 rad/s, 1 s outage, hover | worst error, bias / tilt mode | 20.77 / 30.99 mm | 10c98a8 |
| 0.005 rad/s, 2 s outage, hover | worst error, bias / tilt mode | 82.22 / 158.47 mm | 10c98a8 |
| no bias, hover / circle | worst x-y bias error at 6 / 12 / 20 s | 1.651 / 1.234 / 0.849; 1.480 / 1.175 / 0.935 mrad/s | 10c98a8 |
| no gyro noise, hover / circle | floor at 12 s, over the full one | 0.269 / 0.378 | 10c98a8 |
| no accelerometer noise, hover / circle | floor at 12 s, over the full one | 0.975 / 0.968 | 10c98a8 |
| no IMU or sweep noise (diagnostic), hover / circle | rest at 12 s, over no-IMU-noise | 0.227 / 0.213 | bf2ed72 |
| still drone, 20 s, headings 2.5 and 1.6 rad (S1) | worst bias error; worst tilt error | 0.000035 rad/s; 0.000598 rad, PASS | 10c98a8 |

## What this does not show

- Anything on hardware, or a real IMU. The floor scales with the gyro's noise and the sweep noise, and both are
  placeholders.
- A bias that drifts with temperature or time. Every bias here is constant. A drift is what a calibration on the table
  can't remove, and following one is what bias mode is for. Tilt mode follows no gyro bias in flight, constant or not.
  That isn't tested here.
- Outages at other times than 12 s. The floor falls with flight time, so the crossover would move.
- What the circle's steady 0.083 mrad/s is ([#67](https://github.com/murmur-dance/murmur/issues/67)).
- Throws, accelerometer bias, heading as a state, or the 11-state filter's cost on the microcontroller.

## What's next

- [#55](https://github.com/murmur-dance/murmur/issues/55): decided for now: neither filter replaces the other yet.
  The bench decides.
- [#43](https://github.com/murmur-dance/murmur/issues/43): the bench measurements that decide it, the gyro's noise
  density and the calibration residual in x-y.
- [#67](https://github.com/murmur-dance/murmur/issues/67): the circle's deterministic part of the floor.

## Takeaway

Bias mode's bias estimate isn't wrong so much as busy. It learns the gyro's noise as if it were bias, then sweep noise,
and that's what costs it 1.44 mm in hover and 6.33 mm on the circle, in a 1 s outage, when there's no bias to find. It starts to pay once the bias passes
0.0015-0.003 rad/s, which is about where the simulated calibration leaves a drone. That's too close to call from
placeholders, so it waits for a real gyro. The two sides aren't the same size, though: below the crossover bias mode
costs at most 6.33 mm in a 1 s outage, and above it tilt mode's cost keeps growing.
