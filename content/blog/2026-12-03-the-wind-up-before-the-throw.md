+++
title = "Estimator in the hand: the wind-up before a throw breaks the release spec, and a held policy keeps it"
description = "With a PLACEHOLDER hand wind-up in front of each throw, the estimator's plain accelerometer gate reaches 0.253 rad of release tilt error at p95 (spec 0.20); applying the throw-mode gate while the drone is still in the hand keeps it at 0.032 rad. Sim only."
authors = ["Scott Friedman"]
weight = 7
[taxonomies]
categories = ["Build log", "estimator", "throw", "sim"]
+++

The throw policy only works if the estimator knows which way is up at release, to within 0.2 rad. So I put a made-up
hand wind-up in front of each simulated throw. With the plain accelerometer gate, the 95th-percentile tilt error at release
reaches 0.253 rad. Using the throw-mode gate while the drone is still in my hand keeps it at 0.032 rad. Sim only, and
every hand number is a guess.

<!-- more -->

## The question

The last experiment ([#13](https://github.com/murmur-dance/murmur/issues/13)) found how wrong the tilt estimate can be
at release before the throw-mode accelerometer policy stops recovering the drone: 0.2 rad. There, the error was an
input. I set it and flew. The obvious next question is what error a real throw hands the estimator. Before release the
drone is in my hand being swung, and the accelerometer reads my hand's push plus gravity. The estimator has no way to
tell the two apart.

Real throw logs need hardware ([#5](https://github.com/murmur-dance/murmur/issues/5)). Until then, the option I picked
was to model a wind-up, label every parameter of it a guess, and ask two things:

- (a) With the estimator as it is, what is the error at release?
- (b) If that fails the 0.2 rad spec, does a policy applied before release fix it without breaking the throw?

## What the physics suggests

The estimator's accelerometer gate trusts any reading within 15% of 1 g as "up". A level drone pushed sideways at a
reads g·sqrt(1 + (a/g)²). That stays inside the gate up to about 0.57 g, while pointing atan(a/g) away from true up. So a
gentle push gets admitted as gravity, and the filter pulls its estimate toward it at Kp = 2 per second. The push that
gives the drone its release speed is one-signed, so the error should build up to about 2·v_h/g. That's about 0.2 rad
per 1 m/s of horizontal speed, and only for a push slow enough to stay inside the gate. A short, hard push is mostly
rejected.

The "held" policy is the throw-window rule moved earlier. Use the accelerometer only if it passes the magnitude gate
*and* is within 0.1 rad of where the estimator already thinks up is. A wind-up turns the measured force by tenths of a
radian in tens of milliseconds, much faster than the estimate follows, so after the first few milliseconds it should
reject everything. The cost is that the gyro runs alone, drifting at most bias × time: 0.05 rad/s × 0.5 s = 0.025 rad.

The registered predictions, written before any code:

- (a) FAIL. Release tilt error p95 above 0.20 rad for 0.5 s wind-ups, 0.10-0.20 for 0.3 s, under 0.10 for 0.15 s. Swing
  and wobble second order.
- (b) PASS. Release p95 at most 0.05 rad, and the throw line held everywhere.
- Gyro only: p95 at most 0.03 rad.

The softest call, flagged as such: that the swing cancels, so its size wouldn't matter.

## The setup

The hand model is all PLACEHOLDER:

- A wind-up of length T_w ends exactly at each throw's release state: attitude, spin and velocity from the same 300
  throws as every experiment so far. World acceleration is a push that takes the drone from rest to its release
  velocity, plus a back-and-forth swing that adds no net velocity, with peak A·g along a random direction.
- Body rate ramps up to the release spin, plus a wobble peaking at Ω.
- Sweep: T_w = 0.15, 0.3, 0.5 s; A = 0.25, 0.5, 1, 2 g; Ω = 0, 4 rad/s; residual gyro bias 0 or 0.05 rad/s. That is 48
  conditions, 300 throws each.
- The estimate is correct at the start of the wind-up (I assume a still moment first).

Release error is IMU-model sim, PLACEHOLDER hand model: the readings come from prescribed motion. End to end, each throw
is then flown from whatever estimator state the hand phase left, in estimated-attitude, ideal-position sim, PLACEHOLDER
hand model. Pass lines:

- (a) release p95 ≤ 0.20 rad in all 48 conditions;
- (b) the same, plus at least 95% recovered at every arm delay up to 150 ms in all 48.

Controls in the same binary void the run before any hand row prints. True attitude has to reproduce the original throw
numbers, and the new start-from-estimator-state path, given an untouched estimator, has to reproduce the throw-policy
numbers. Registered before any code
([d3ab269](https://github.com/murmur-dance/murmur/commit/d3ab2694a6d47c682f09103ed6a3283cd2be0f1d)).

## Implementation

The held policy in the flight code (no_std) is one line, the throw-window decision without the clock
([estimator.rs at f5db95b](https://github.com/murmur-dance/murmur/blob/f5db95b79174ac37332e4096e34ff85650ccc7f7/crates/core/src/estimator.rs#L137-L139)):

```rust
pub fn admit_held(&self, m: &Mahony, accel: V3) -> bool {
    m.accel_admitted(accel) && m.accel_innovation(accel) <= self.max_innovation
}
```

The wind-up is built backward from release, so it lands exactly on the state every earlier experiment threw from
([lib.rs at f5db95b](https://github.com/murmur-dance/murmur/blob/f5db95b79174ac37332e4096e34ff85650ccc7f7/crates/sim/src/lib.rs#L386-L418)):

```rust
pub fn hand_accel(h: &HandParams, v0: V3, tau: f32) -> V3 {
    let pi = core::f32::consts::PI;
    v0 * (pi / (2.0 * h.duration) * (pi * tau).sin()) + h.swing_dir * (h.swing * GRAVITY * (2.0 * pi * tau).sin())
}
// ...
for k in (0..n).rev() {
    let tau = k as f32 / n as f32;
    let w = hand_rate(h, w0, tau);
    // Forward step k is q_{k+1} = q_k.integrate(w_k, dt); invert it.
    q = q.integrate(-w, dt);
    out[k] = HandSample { q, w, a: hand_accel(h, v0, tau) };
}
```

A test runs the path forward and checks that it starts at rest and ends at the release attitude and velocity.

## What didn't work

The swing. I called it the softest part of the prediction and it was wrong. The swing size is first order, and not even
monotonic. At 0.5 s wind-ups the error is worst at a 1 g swing (p95 0.253 rad) and smallest at 2 g (0.152). The
admitted fraction falls as the swing grows, from 69% of wind-up steps at 0.25 g to 18% at 2 g. My guess, which I have not
tested, is that the gate rectifies the swing. It admits only the part of each swing whose magnitude happens to fall in
the band, so a zero-mean motion turns into a one-signed error. At 2 g almost nothing gets in at all. The 4 failing
conditions are all at T_w = 0.5 s and A = 1 g.

I also missed the size of two things. The 0.5 s errors came in at 0.149-0.253, not 0.2-0.35. The gate corrupts the bias
estimate too: up to 0.131 rad/s at p95, where I guessed about 0.05. That's more than the residual bias the calibration
was built to get under.

Two warts in how I tested.

- One of my mutants flipped the sign of gravity in the hand-phase accelerometer, and my "held still, nothing happens"
  test passed it. The estimator's correction is a cross product, and a reading exactly opposite the estimate has a cross
  product of zero, so the still estimate never moved. I strengthened the test: the held policy must use a still reading,
  and with the sign flipped it rejects every one. That mutant is caught now.
- While probing the binary's controls I ran a mutant that only touched a control. Its output printed the real hand rows,
  so I saw the answer before the registered run. The rows were the same code and the registration was already
  committed, but that's not the order I'd planned.

One control is weaker than it looks. Swapping the flight's accelerometer noise seed still reproduced the reference
counts exactly, so a count match can't see that kind of mistake. A bit-for-bit unit test is what actually pins that path.

The held policy has no onboard trigger. The sim switches it on at the start of the modeled wind-up, and the drone has no
such signal. That's [#19](https://github.com/murmur-dance/murmur/issues/19).

## Numbers

All PLACEHOLDER hand, IMU and airframe values. `bin/hand_throw` run once at
[d8b7558](https://github.com/murmur-dance/murmur/commit/d8b755832d428d845507705b20755bcd93d68aaa) (clean). Rows in
[docs/EXPERIMENTS.md](https://github.com/murmur-dance/murmur/blob/2cd5303014d4ac0cf31b7d4cc7299ec833036310/docs/EXPERIMENTS.md)
(E9-sim-hand a and b).

| release tilt error, p95 over 300 throws | T_w 0.15 s | T_w 0.3 s | T_w 0.5 s | domain |
|---|---|---|---|---|
| plain gate in the hand (range over A, Ω, bias) | 0.045-0.096 rad | 0.097-0.163 rad | 0.149-0.253 rad | IMU-model sim, PLACEHOLDER hand model |
| held policy, worst of all 48 | | | 0.032 rad | same |
| gyro only, worst of all 48 | | | 0.024 rad | same |

| T_w 0.5 s, no bias, no wobble | A 0.25 g | A 0.5 g | A 1 g | A 2 g |
|---|---|---|---|---|
| plain gate, release p95 | 0.175 rad | 0.178 rad | 0.253 rad | 0.152 rad |
| steps where accel used | 69% | 48% | 29% | 18% |

| throws, 300 per cell | 50 ms | 100 ms | 150 ms | domain |
|---|---|---|---|---|
| no hand phase (control) | 99.7% | 99.3% | 97.7% | estimated-attitude, ideal-position sim |
| held policy, every one of 48 conditions | 99.7% | 99.3% | 97.7% | same, PLACEHOLDER hand model |
| plain gate, worst condition (T_w 0.5 s, A 1 g, Ω 4 rad/s, bias 0.05) | 93.7% | 93.0% | 90.7% | same |

Pass lines: (a) FAIL, 4 of 48 conditions above 0.20 rad; the largest single-throw error was 0.350 rad. (b) PASS. Plain-gate throws fall below 95% at 150 ms in 8 of 48
conditions, all at T_w = 0.5 s. The worst release bias-estimate error with the plain gate is 0.131 rad/s (p95).

## What this does not show

This says nothing about real throws. Every hand number is a guess, so "4 of 48 conditions fail" is a property of ranges I
picked before any data. It doesn't say how often a real wind-up passes 0.2 rad. The model leaves out picking the drone
up, carrying it, hand tremor and the jerk at release, and it assumes the estimate is already right when the wind-up
starts. The held policy has no trigger yet. The throw counts can't resolve release errors as small as the held policy's:
they match the no-hand control exactly. Position is perfect. Nothing here has touched hardware.

## What's next

- [#19](https://github.com/murmur-dance/murmur/issues/19): an onboard trigger for the held policy, registered and
  tested in sim.
- [#13](https://github.com/murmur-dance/murmur/issues/13) and [#5](https://github.com/murmur-dance/murmur/issues/5):
  log real wind-ups on the bench IMU to replace this model.
- [#17](https://github.com/murmur-dance/murmur/issues/17): this experiment.

## Takeaway

My hand is the problem before the throw is. With the plain gate, a made-up 0.5 s wind-up pushes the release estimate's p95
error to 0.253 rad, past the 0.2 rad the throw policy tolerates. Holding the throw-mode rule from the start of the wind-up keeps
it at 0.032 rad and leaves every throw count where it was. The swing I expected to cancel was the part that mattered
most, which is a good reason not to believe this model until a real hand has been logged.
