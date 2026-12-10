+++
title = "Estimator before the throw: my hand breaks the tilt estimate, and a held policy started by the calibration keeps it"
description = "A PLACEHOLDER hand wind-up pushes the release tilt error to 0.253 rad at p95 with the plain gate (spec 0.20); the throw-mode rule applied in the hand, switched on when the table calibration accepts, keeps it at 0.163 rad or less through 0-30 s holds. Sim only."
authors = ["Scott Friedman"]
weight = 4
[taxonomies]
categories = ["Build log", "estimator", "throw", "sim"]
+++

A made-up hand wind-up in front of each simulated throw pushes the release tilt error to 0.253 rad at p95 with the plain
accelerometer gate, past the 0.2 rad the throw policy tolerates. The throw-mode rule applied while the drone is in my
hand, switched on when the table calibration accepts, keeps it at 0.163 rad or less through holds of 0 to 30 s. Sim only,
and every hand number is a guess.

<!-- more -->

## The question

The [estimator post](/blog/estimator-during-a-throw/) found how wrong the tilt estimate can be at release before the throw-mode accelerometer rule stops
recovering the drone: 0.2 rad ([#13](https://github.com/murmur-dance/murmur/issues/13)). There the error was an input. I
set it and flew. What error does a real throw hand the estimator? Before release the drone is in my hand being swung,
and the accelerometer reads my hand's push plus gravity. The estimator can't tell the two apart.

Real throw logs need hardware ([#5](https://github.com/murmur-dance/murmur/issues/5)). Until then I modeled a wind-up,
labeled every parameter a guess, and asked two things across two sessions. Session 05: with the estimator as it is, what
is the tilt error at release, and if it fails the spec, does a policy applied before release fix it? Session 06: that
policy needs something onboard to switch it on. Can the [stillness calibration](/blog/gyro-calibration-on-the-table/) do it, and keep it on from the table
through the pick-up, the hold and the wind-up? What if it starts late, or with the estimate already off, and how long
can it stay on?

## What the physics suggests

The gate trusts any reading within 15% of 1 g as "up". A level drone pushed sideways at a reads g·sqrt(1 + (a/g)²),
which stays inside the gate up to about 0.57 g while pointing atan(a/g) away from true up. So a gentle push gets admitted
as gravity, and the filter pulls toward it at Kp = 2 per second. The push that gives the drone its release speed is
one-signed, so the error should build to about 2·v_h/g, roughly 0.2 rad per 1 m/s of horizontal speed, for a push slow
enough to stay inside the gate.

The "held" policy is the throw-window rule moved earlier: admit a reading only if it passes the gate *and* is within
0.1 rad of where the estimate already thinks up is. A wind-up turns the measured force by tenths of a radian in tens of
milliseconds, faster than the estimate follows, so it should reject nearly everything and leave the gyro alone, drifting
at most 0.05 rad/s × 0.5 s = 0.025 rad. Predicted for session 05: the gate fails (p95 above 0.20 rad for 0.5 s wind-ups,
0.10-0.20 for 0.3 s, under 0.10 for 0.15 s), and the held policy passes at 0.05 rad or less. My softest call was that the
swing cancels, so its size wouldn't matter.

For session 06, the firmware already runs a one-second stillness calibration on the table, so the trigger is: when it
accepts, start held mode, subtract the calibrated bias from every later gyro reading, and reset the estimator's own bias
estimate so the bias isn't removed twice. No button, no new sensor. Held mode only drifts while it rejects readings, and
once the error passes 0.1 rad it rejects even a correct still reading. That bounds the hold at 0.1 / |r|: 17.9 s at the
calibration's worst residual (0.0056 rad/s), 2.0 s at the 0.05 rad/s spec. I predicted a pass with release tilt under
0.05 rad. The two soft calls were that sway in the hold wouldn't drag the estimate, and that an entry 0.10 rad off would
converge.

## The setup

The hand model is all PLACEHOLDER. A wind-up of length T_w ends exactly at each throw's release state, from the same 300
throws as every experiment so far. World acceleration is a push from rest to the release velocity plus a back-and-forth
swing with no net velocity, peaking at A·g along a random direction. Body rate ramps up to the release spin, plus a
wobble peaking at Ω.

- Session 05: T_w = 0.15, 0.3, 0.5 s; A = 0.25, 0.5, 1, 2 g; Ω = 0, 4 rad/s; residual bias 0 or 0.05 rad/s. 48
  conditions, 300 throws each. The estimate is correct when the wind-up starts. Held mode starts there by fiat.
- Session 06: 10 s on the table (the last second is the calibration window), a pick-up pulse, a hold of 0, 2, 10 or
  30 s, then the 0.5 s wind-up with a 0.25 or 1 g swing. The hold is tremor (8 Hz, 0.5 rad/s, 0.05 g) or tremor plus
  a 1 Hz, 0.15 g sway. The true bias is 0.2 rad/s, calibrated away ("cal") or left at the 0.05 rad/s spec ("spec"). 32
  conditions, plus stress rows with no line: a late start, an estimate already off at entry, a hold with no accelerometer.
- Pass lines: release tilt p95 ≤ 0.20 rad in every condition, and at least 95% recovered at every arm delay up to 150 ms
  (session 05 (b) and session 06).
- Domains: release error is IMU-model sim, PLACEHOLDER hand model; the throws are estimated-attitude, ideal-position sim,
  PLACEHOLDER hand model.
- Controls in each binary reproduce the earlier throw numbers exactly or void the run. Registered before any code
  ([d3ab269](https://github.com/murmur-dance/murmur/commit/d3ab2694a6d47c682f09103ed6a3283cd2be0f1d),
  [76ce3de](https://github.com/murmur-dance/murmur/commit/76ce3de1d06e667087424a7e107cf9398dfc829b)).

## Implementation

The held policy is the throw-window decision without the clock
([estimator.rs at f5db95b](https://github.com/murmur-dance/murmur/blob/f5db95b79174ac37332e4096e34ff85650ccc7f7/crates/core/src/estimator.rs#L137-L139)):

```rust
pub fn admit_held(&self, m: &Mahony, accel: V3) -> bool {
    m.accel_admitted(accel) && m.accel_innovation(accel) <= self.max_innovation
}
```

The wind-up is built backward from release, so it lands exactly on the state every earlier experiment threw from; a
test runs it forward and checks
([lib.rs at f5db95b](https://github.com/murmur-dance/murmur/blob/f5db95b79174ac37332e4096e34ff85650ccc7f7/crates/sim/src/lib.rs#L386-L418)):

```rust
pub fn hand_accel(h: &HandParams, v0: V3, tau: f32) -> V3 {
    let pi = core::f32::consts::PI;
    v0 * (pi / (2.0 * h.duration) * (pi * tau).sin()) + h.swing_dir * (h.swing * GRAVITY * (2.0 * pi * tau).sin())
}
```

The trigger, in the flight code
([estimator.rs at 5b8d5b8](https://github.com/murmur-dance/murmur/blob/5b8d5b8d1056f7b646456d6fa7423e6efb92cb98/crates/core/src/estimator.rs#L176-L186)).
`Mahony::new(m.g, m.q())` keeps the attitude and drops the learned bias; without it the estimate drifts about 0.07 rad in
the first second after calibration, and a test catches that.

```rust
pub fn on_calibration(&mut self, outcome: CalOutcome, m: &mut Mahony) -> bool {
    match (self.state, outcome) {
        (PreRelease::Waiting, CalOutcome::Bias(b)) => {
            self.gyro_bias = b;
            *m = Mahony::new(m.g, m.q());
            self.state = PreRelease::Held;
            true
        }
        _ => false,
    }
}
```

## What didn't work

**The swing.** I called it the softest part of the prediction, and it was wrong. Its size is first order and not even
monotonic: at 0.5 s wind-ups the gate's error is worst at a 1 g swing (p95 0.253 rad) and smallest at 2 g (0.152). The
admitted fraction falls from 69% of wind-up steps at 0.25 g to 18% at 2 g. My untested guess is that the gate rectifies
the swing: it admits only the part whose magnitude falls in the band, so a zero-mean motion turns into a one-signed
error. The 4 failing conditions are all at T_w = 0.5 s and A = 1 g. I also missed sizes: the 0.5 s errors were
0.149-0.253 rad, not 0.2-0.35, and the gate corrupted the bias estimate up to 0.131 rad/s at p95, where I guessed about
0.05, more than the residual the calibration was built to get under.

**Sway in the hold.** My other soft call. With sway the release p95 rose to 0.163 rad, against 0.041 with tremor alone,
and the 30 s hold was worse than the 2 s one (cal: 0.053 to 0.099). Again untested: I think held mode admits the sway
readings on the side the estimate already leans toward, pulling it to the edge of the 0.1 rad cone. Late starts missed
every predicted range; starting half-way into a 1 g wind-up gives 0.259 rad, over the spec. Estimates entering 0.10 rad
off converge; 0.15 and 0.20 lock out, with 17% and 0% of the hold admitted.

**The throws, and a takeaway I have to take back.** Session 05's end-to-end result was a pass: with held mode, 99.7 /
99.3 / 97.7% at 50 / 100 / 150 ms in all 48 conditions, the true-attitude numbers. But held mode started by fiat at the
start of a wind-up of at most 0.5 s, with the estimate correct at that moment. With the real trigger and the full
pre-release in front of it, every one of session 06's 32 conditions recovered only 36-72 of 300 at 150 ms, where the
control gets 293. Tilt isn't the reason; the heading post is about what is. So the line I wrote after session 05, "my
hand is the problem before the throw is", doesn't stand. My hand is a tilt problem, the held policy handles it, and the
throws failed on something I wasn't measuring.

**Testing warts.** A mutant that flipped the sign of gravity passed my "held still, nothing happens" test: the
correction is a cross product, and a reading exactly opposite the estimate has a cross product of zero. The strengthened
test catches it. While probing a control I ran a mutant whose output printed the real hand rows, so I saw the answer
before the registered run, after the registration was committed but not in the order I'd planned. Swapping the flight's
accelerometer noise seed still reproduced the reference counts exactly, so a count match can't see that kind of mistake;
a bit-for-bit unit test pins it. In session 06, my mutation harness ran no tests at all the first time, because zsh
doesn't split an unquoted variable into words. And my first per-step attitude check used an f32 `acos` that can't see
below 7e-4 rad, larger than the error it was looking for.

## Numbers

All PLACEHOLDER hand, IMU and airframe values. `bin/hand_throw` at
[d8b7558](https://github.com/murmur-dance/murmur/commit/d8b755832d428d845507705b20755bcd93d68aaa) and `bin/held_trigger` at
[be0e22a](https://github.com/murmur-dance/murmur/commit/be0e22a124d44cfc0f21536e8bd00ab3e25acd2b), each run once on a clean
tree. Release error: IMU-model sim, PLACEHOLDER hand model.

| release tilt error, p95 over 300 throws | T_w 0.15 s | T_w 0.3 s | T_w 0.5 s |
|---|---|---|---|
| plain gate in the hand (range over A, Ω, bias) | 0.045-0.096 rad | 0.097-0.163 rad | 0.149-0.253 rad |
| held policy from the wind-up start, worst of 48 | | | 0.032 rad |
| gyro only, worst of 48 | | | 0.024 rad |

| T_w 0.5 s, no bias, no wobble | A 0.25 g | A 0.5 g | A 1 g | A 2 g |
|---|---|---|---|---|
| plain gate, release p95 | 0.175 rad | 0.178 rad | 0.253 rad | 0.152 rad |
| steps where the accelerometer was used | 69% | 48% | 29% | 18% |

{{ <figure dir={page.colocated_path} src="hand-gate-amplitude.svg"
  alt="Release tilt error p95 against wind-up amplitude for the plain gate, with the 0.20 rad spec"
  caption="IMU-model sim, PLACEHOLDER hand, plain magnitude gate, T_w 0.50 s, no bias, no wobble. The error does not grow with the push. It peaks at 0.253 rad at 1 g, above the 0.20 rad spec, and is lowest at 2 g (0.152 rad), where the gate admits 18% of wind-up steps."
  source="murmur@f45fdb8, `cargo run --release -p murmur-sim --bin fig -- hand-gate-amplitude`, seeds 42 (initial conditions), 11 (gyro noise), 13 (accelerometer noise), 7 (bias direction), 43 (hand direction), 31 (hand gyro), 37 (hand accelerometer)" /> }}

| held mode from the calibration (session 06) | release tilt p95 |
|---|---|
| tremor hold, T_h 0-30 s (16 conditions) | 0.005-0.041 rad |
| sway hold, T_h 2-30 s | 0.052-0.163 rad |
| late start half-way, 0.25 / 1 g swing | 0.152 / 0.259 rad |
| already off 0.05 / 0.10 / 0.15 / 0.20 rad, 10 s hold | 0.016 / 0.016 / 0.178 / 0.228 rad |
| no accelerometer in the hold, cal residual, 2 / 10 / 30 s | 0.017 / 0.034 / 0.098 rad |
| no accelerometer in the hold, spec residual, 2 / 10 / 30 s | 0.134 / 0.528 / 1.516 rad |

{{ <figure dir={page.colocated_path} src="hold-drift.svg"
  alt="Release tilt error p95 against hold time with no accelerometer while held, calibration residual and spec residual"
  caption="IMU-model sim, PLACEHOLDER hand, gyro only while held. With the calibration's residual, the error reaches 0.098 rad after 30 s. With a residual at the 0.05 rad/s spec it is inside the 0.20 rad spec only at 2 s (0.134 rad), and reaches 1.516 rad after 30 s."
  source="murmur@f45fdb8, `cargo run --release -p murmur-sim --bin fig -- hold-drift`, seeds 42 (initial conditions), 11 (gyro noise), 13 (accelerometer noise), 7 (bias direction), 43 (hand direction), 53 (motion), 59 (off-axis), 31 (pre-release gyro), 37 (pre-release accelerometer)" /> }}

| result | value | domain | commit |
|---|---|---|---|
| E9-sim-hand (a), gate | FAIL, 4 of 48 above 0.20 rad; worst single throw 0.350 rad | IMU-model sim, PLACEHOLDER hand | d8b7558 |
| E9-sim-hand (b), held by fiat | PASS: 0.032 rad; 99.7 / 99.3 / 97.7% in all 48 | + estimated-attitude, ideal-position sim | d8b7558 |
| E9-sim-trigger, release tilt | at most 0.163 rad in all 32 (passes) | IMU-model sim, PLACEHOLDER hand | be0e22a |
| E9-sim-trigger, throws | FAIL: 36-72 of 300 at 150 ms in all 32 | estimated-attitude, ideal-position sim | be0e22a |
| calibration accepted | 300 of 300 in every condition | IMU-model sim | be0e22a |

Rows E9-sim-hand a and b and E9-sim-trigger are on the [experiments page](@/experiments.md).

## What this does not show

Real throws. Every hand number is a guess, so "4 of 48 fail" is a property of ranges I picked before any data, not a
statement about how often a real wind-up passes 0.2 rad. There's no jerk at release in either model. The throw counts
can't resolve release errors as small as the held policy's: in session 05 they match the no-hand control exactly. Nothing
here measures heading, which is where the session 06 throws went wrong. Position is perfect, and nothing has touched
hardware.

## What's next

- [#20](https://github.com/murmur-dance/murmur/issues/20): the heading error at release, which the next post is about.
- [#13](https://github.com/murmur-dance/murmur/issues/13) and [#5](https://github.com/murmur-dance/murmur/issues/5): log
  real wind-ups on a bench IMU to replace this hand model.
- [#17](https://github.com/murmur-dance/murmur/issues/17) and [#19](https://github.com/murmur-dance/murmur/issues/19):
  these two experiments.

## Takeaway

With the plain gate, a made-up 0.5 s wind-up pushes the release tilt error past what the throw policy tolerates. The
throw-mode rule held from the moment the table calibration accepts keeps the tilt inside its spec through holds of up to
30 s, with no button and no new sensor. The swing I expected to cancel mattered most, and sway I expected to do nothing
dragged the estimate, so this model is not to be believed until a real hand is logged. And a pass on tilt was never a
pass on the throw: with the real trigger in front of it, the throws failed anyway.
