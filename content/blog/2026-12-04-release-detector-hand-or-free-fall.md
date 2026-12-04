+++
title = "Release detector: my hand can fake free fall, and the gyro catches it only when the hand turns the drone"
description = "An IMU-only release detector fired 100 ms after release but also fired 74 times in 22,500 sequences while the drone was still in my made-up hand; a torque-free gyro check took that to 0, but only because the PLACEHOLDER hand turns the drone, and only with the inertia known to better than 10%. Sim only."
authors = ["Scott Friedman"]
weight = 6
[taxonomies]
categories = ["Build log", "throw", "sim"]
+++

I replaced the throw's arm timer with a release detector that reads only the IMU. It fired 100 ms after release, inside its
125 ms budget, and it also fired 74 times in 22,500 sequences while the drone was still in my simulated hand, as I had
predicted. A gyro check that free flight is torque-free took that to zero, but only because my made-up hand turns the drone
while it fakes free fall, and only if the detector knows the inertia to better than 10%. Sim only.

<!-- more -->

## The question

Every throw so far armed the motors on a timer: the sim knows the moment of release, and the drone counts 50-150 ms
from it. The build log says it plainly: an arm delay is an input, not a throw detector. On a real drone nothing hands
you the moment of release. Can a detector built only from the IMU, running in the flight core, replace the timer
([#23](https://github.com/murmur-dance/murmur/issues/23))? Three questions: (a) how late it fires after release; (b)
whether it ever fires without one, which means motors arming in my hand; and (c) whether the throws still recover
with it in the loop. Session 08 built the obvious detector, D1. Session 09 added a gyro check, D2.

## What the physics suggests

**D1.** After release with the motors off, the accelerometer reads only drag and noise: at most 0.03 m/s^2 of drag
and 0.05 m/s^2 of noise per axis, against a 0.3 g (2.94 m/s^2) threshold. So D1 fires when the reading stays below
0.3 g for 100 consecutive 1 kHz samples while the drone is held, and it latches. Predicted latency: 100 ms with an
instant release, 94 ms when the hand's contact force fades over 20 ms. The budget is 125 ms: the timer passes the throw
line at up to 150 ms, less 5 ms to arm and 20 ms of motor spin-up.

The catch was in the same registration. An accelerometer reads near zero whenever the hand accelerates the drone
downward at about 1 g, and no magnitude test can tell that from free fall. In the made-up hand model, it happens in a
1 g swing within about 15 degrees of vertical, in either lobe (below 0.3 g for up to 127 ms at a 0.5 s wind-up). It
also happens in a downward push, in the brake of a pump fake, and in a hard set-down. So I registered part (b) as a
FAIL: 10-50 false triggers in the pump fakes and 15-80 early fires in the throws. A longer window can't fix it inside
the budget, since the 1 g swing outlasts 125 ms.

**D2.** Free flight with the motors off is torque-free: J w' + w x (J w) = 0, and a hand is not. D2 keeps D1's
magnitude run. It also predicts the gyro forward from the run's first sample as a torque-free rigid body, using the
airframe's inertia, and restarts the run whenever the bias-corrected gyro strays more than 0.5 rad/s from the
prediction. Torque-free w' is perpendicular to w. The made-up wind-up spins the drone up along w, at least 8 rad/s^2
at a 0.5 s wind-up, so the residual passes 0.5 rad/s within 62 ms and no 100-sample run survives the hand. Predicted:
(a) PASS with D1's latency, (b) PASS with 0 and 0, (c) PASS with every condition at 290 or more.

The caveat went into the registration before the run: a hand that accelerates the drone without turning it is free
flight to a gyro. So the 0.9 g set-down should still fire every time. A stress row that moves the wind-up's spin into
its last 20% should leave D2 firing as often as D1 (11 ±1). With the detector's Izz off by 10%, I predicted at most
3 misses per condition and every other release inside the budget. With no gyroscopic term at all (an isotropic
inertia), I predicted 20-50% missed.

## The setup

- Hand model, all PLACEHOLDER (sessions 05-08): 10 s on the table with a gyro calibration, a 0.3 s pick-up, a 2 s
  hold with tremor, then a wind-up over T_w = 0.15 / 0.3 / 0.5 s x A = 0.25 / 0.5 / 1 / 2 g x wobble 0 / 4 rad/s,
  and a release that is instant or fades over 20 ms. 48 throw conditions x 300 = 14,400 throws.
- Sequences with no release: pump fakes (7,200), a 10 s carry (300) and set-downs at 0.3 and 0.6 g (600), which makes
  8,100. Set-downs at 0.8 and 0.9 g are stress rows with no line.
- The detector is armed only in held mode, after an accepted table calibration. In (c), each throw flies from the
  estimator's state at release, with an arm delay of latency + 5 ms. An early fire or a miss counts as a failed throw.
- Heading at release is set to truth by construction in (c). The [heading post](/blog/heading-the-number-i-never-registered/)
  showed throws need it within 0.1-0.2 rad, and nothing on the drone measures it. So (c) shows the detector doesn't
  break the throw *given* a heading the drone doesn't have.
- Controls, or the run is void: truth reproduces the original throw numbers, two session 06 rows reproduce through
  the refactored path, and in session 09, D1 runs alongside D2 and must reproduce session 08's 30 + 44.
- Domain: IMU-model sim for (a) and (b); estimated-attitude, ideal-position sim for (c). Registered before any code:
  session 08 at [537808e](https://github.com/murmur-dance/murmur/commit/537808e0e6d119fc946a1db494e07686066c85a5),
  session 09 at [cc5be9a](https://github.com/murmur-dance/murmur/commit/cc5be9a0932fdf9103e61843bb0ca49d811bc862)
  (on [#26](https://github.com/murmur-dance/murmur/pull/26), not yet merged).

## Implementation

D2 is D1 plus a prediction ([detect.rs at 0d10d66](https://github.com/murmur-dance/murmur/blob/0d10d660f05779a58fc118355530869d88d13901/crates/core/src/detect.rs#L86-L132),
on #26). The torque-free step is the one the simulator's plant takes, and a test checks that the plant with the motors
off matches it bit for bit, so in sim the prediction is exact.

```rust
pub fn torque_free_step(w: V3, inertia: V3, dt: f32) -> V3 {
    let g = w.cross(w.hadamard(inertia));
    w - V3::new(g.x / inertia.x, g.y / inertia.y, g.z / inertia.z) * dt
}

// in TorqueFreeDetector::update
if !(armed && accel.norm() < self.mag.max_accel) {
    self.run = 0;
    return false;
}
if self.run == 0 {
    self.w_pred = gyro;
    self.run = 1;
} else {
    self.w_pred = torque_free_step(self.w_pred, self.tq.inertia, self.tq.dt);
    if (gyro - self.w_pred).norm() < self.tq.max_residual {
        self.run += 1;
    } else {
        self.w_pred = gyro;
        self.run = 1;
    }
}
```

D1 is the first `if` with a counter
([detect.rs at ac5953b](https://github.com/murmur-dance/murmur/blob/ac5953b8cbd391fb0d24403710b359d69a1654fe/crates/core/src/detect.rs#L37-L50)).
Both are `no_std` and build for the flight controller's target. Before each registered run I broke the code on purpose
(12 mutants in session 08, 13 in session 09) to check that the tests notice. In session 09, two survived the first pass:
the tests pinned when D2 fired, but not which random stream fed the gyro noise, nor the release attitude a refactored
path carried. I strengthened the tests before the run.

## What didn't work

**D1 failed (b), as predicted.** It fired 30 times in the 8,100 no-release sequences and 44 times in my hand in the
14,400 throws. All 44 early fires were at A = 1 g, T_w = 0.5 s, 11 of 300 in each of those four conditions. The counts
landed inside my ranges, but the details missed. I said about 7 per 300 there, and it was 11. I put the extra false
triggers on downward pushes as well as brakes, but no throw's push fired; all 8 were pump-fake brakes at T_w = 0.3 s. And (c) passed
with no margin. The lowest condition was 285 of 300, exactly the 95% line, where I had expected about 10 throws to
spare.

**The late spin-up row missed.** D2 fired early on 7 of D1's 11 draws, not 11. My session 09 physics put the 1 g swing's
near-free-fall phase in the first half of the wind-up (tau 0.12-0.38). Session 08's physics had said "either lobe", and a
session later I dropped it. 8 of the 11 runs sat at tau 0.60-0.84. The late spin-up starts at tau 0.8, inside them.
A scratch copy of the binary with one print statement showed it after the run. D2 fired on the 4 runs with no
rotation in them, and on 3 that caught only 6-12 ms of the spin-up, too little to push the residual past 0.5 rad/s.
It fired on none of the 4 that caught 14-20 ms. Writing this post, I found I had first recorded those 7 as "no
rotation" and corrected the experiment log. The estimate I'd made for the 4 rad/s wobble leaned on the same wrong
window. Its count came out 0 anyway, but my 0.1-in-11 figure for it isn't supported.

**I predicted misses from inertia error and got delays.** With the detector's Izz off by 10%, nothing was missed. But 120
(x 0.9) and 328 (x 1.1) of 14,400 releases came later than the 125 ms budget, the worst at 194 and 250 ms. Each time
the residual crosses 0.5 rad/s, the run restarts and needs another 100 samples, so an error is a delay of about 100 ms,
not a miss. I can't yet explain why x 1.1 is 2.7 times worse than x 0.9.

**The pass is a property of my guess.** D2 works here because the made-up hand turns the drone while it fakes free
fall. A hand that doesn't turn it is free flight to D2 as well. The 0.9 g set-down fired 300 of 300, exactly as D1 did,
and so did the 4 late-spin-up runs with no rotation in them. How real hands behave, nobody has measured.

Two process warts, too. I committed a test that was failing (an exact-zero float compare that came out 2.4e-7). And the
pull request's own sentence "does not close #23" was read by GitHub as "close #23". Both were fixed before review. The
next step is [#25](https://github.com/murmur-dance/murmur/issues/25): make D2 hold up with the inertia off by 10-20%.

## Numbers

Session 08, `bin/throw_detect` at [a597540](https://github.com/murmur-dance/murmur/commit/a597540b735203e695e91da91eb471db7614a270)
(on main); session 09, `bin/throw_detect2` at
[e364015](https://github.com/murmur-dance/murmur/commit/e3640154911e7c64fbda21705e9ce3def811bc9f) (on #26). Both clean, run once,
the same sequences and seeds. (a), (b): IMU-model sim. (c): estimated-attitude, ideal-position sim, heading set to truth.
PLACEHOLDER hand, airframe and detector.

| pass line | D1 (session 08) | D2 (session 09) |
|---|---|---|
| (a) releases detected; latency p50 / p95 / max | 14,356 of 14,356; 100 / 100 / 100 ms | 14,400 of 14,400; 100 / 100 / 100 ms |
| (b) false triggers in 8,100 no-release / early fires in 14,400 throws | 30 / 44: FAIL | 0 / 0: PASS |
| (c) lowest success of 300, over 48 conditions | 285: PASS | 296: PASS |
| (c) A 1 g, T_w 0.5 s, the four conditions | 286 / 286 / 285 / 285 | 297 / 297 / 296 / 296 |

D1's (a) counts only throws without an early fire.

| stress row, D2 (no line) | predicted | observed |
|---|---|---|
| set-down 0.9 g, fires of 300 | 300 | 300 |
| late spin-up, early fires (D1: 11) | 11 ±1 | 7 |
| Izz x 0.9: missed / past 125 ms / max latency | <= 3 per condition / 0 / <= 125 ms | 0 / 120 / 194 ms |
| Izz x 1.1: missed / past 125 ms / max latency | <= 3 per condition / 0 / <= 125 ms | 0 / 328 / 250 ms |
| isotropic inertia, missed of 14,400 | 20-50% | 6,736 (46.8%) |
| IMU 10 or 30 mm off centre, after release | at most 2 per condition changed | 0 changed |

The session 08 row is E9-sim-detect on the [experiments page](@/experiments.md). The session 09 row, E9-sim-detect2, is
in [EXPERIMENTS.md on #26](https://github.com/murmur-dance/murmur/blob/620e358897b7120607bea52599bf9540381d9498/docs/EXPERIMENTS.md)
until it merges.

## What this does not show

Real hands. Whether a real wind-up turns the drone during its near-free-fall moments is the whole question now, and
nobody has measured one. A real inertia: in sim, the detector's inertia is the plant's, and both are guesses. The rotor's
angular momentum after release, gyro scale and misalignment errors, vibration, and an IMU off centre while still in
the hand. Heading, which (c) set to truth. A grip or a button, the other way out on #23, which nothing here tried. And
hardware of any kind: no code here arms a motor.

## What's next

- [#25](https://github.com/murmur-dance/murmur/issues/25): D2 robust to an inertia-ratio error of 10-20%, without a new sensor.
- [#23](https://github.com/murmur-dance/murmur/issues/23): whether to add a new input (a grip or button) instead is
  Scott's call.
- [#20](https://github.com/murmur-dance/murmur/issues/20): the heading source, without which (c) leans on truth.
- [#5](https://github.com/murmur-dance/murmur/issues/5): the bench IMU numbers that every threshold here waits on.

## Takeaway

An accelerometer can't tell my hand from free fall, and I knew that before session 08 ran; D1's 74 false fires were
the prediction, not a surprise. A gyro check that free flight is torque-free removed all of them, but only because the
made-up hand turns the drone while it fakes free fall. A hand that doesn't still fools it, and the check needs an
inertia nobody has measured. Both my misses came from losing physics I'd already written down, or never writing it:
a lobe from session 08 I dropped, and a restart I didn't follow through to a delay.
