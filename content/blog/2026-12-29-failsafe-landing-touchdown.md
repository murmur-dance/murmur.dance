+++
title = "Failsafe landing: the simulated drone couldn't feel the floor, and the backup rule takes five seconds"
description = "In sim, the failsafe's Land brings the drone down softly in every flight loop. With the full estimator it never declared touchdown until the accelerometer model felt the floor (then 0.49 s). A thrust-based backup works without the floor but takes 4.87-5.29 s against a 2.0 s line, and a diagnostic shows why. Sim only."
authors = ["Scott Friedman"]
weight = 13
[taxonomies]
categories = ["Build log", "controller", "estimator", "sim"]
+++

The failsafe's Land now brings the simulated drone down at 0.3 m/s, level and onto its spot, in each of the three
flight loops I tested it in. Knowing it had landed was the hard part. With the full estimator in the loop it never decided it had,
because the simulated accelerometer couldn't feel the floor. Modelling the floor's push fixed that. A backup rule that
reads the thrust works without the floor, but it takes 4.87-5.29 s against a 2.0 s line, and a diagnostic shows why.
Simulation only.

<!-- more -->

## The question

The failsafe picks one of three actions: carry on, Land, or Kill (motors off). Until session 26 the simulator's flight
loops worked out Land and then ignored it ([#71](https://github.com/murmur-dance/murmur/issues/71)): a drone tilted
past 1.2 rad got a Land nothing acted on. Scott decided that Land holds x-y, comes down slowly and turns the motors off
at touchdown; that Land and Kill latch until disarm; and that nothing tilt-triggered fires in the throw window, where a
thrown drone tumbles on purpose.

The question: does every Land trigger in a hover end in a soft touchdown with the motors off, in each flight loop?
"Touchdown" is the hard word. The drone has no contact switch, so it has to work out from its own estimate that it is on
the floor. Wrong one way, it keeps pushing into the floor with the motors on. Wrong the other way, it cuts the motors in
the air and falls.

Why now: before anything flies, the failsafe has to finish what it starts. A Land that never turns the motors off isn't
a failsafe, and the [simulator](@/learn/practising-in-a-simulator/index.md) is the only place to find that out without
a propeller near anyone.

## What the physics suggests

The descent is the easy half: the height setpoint falls at 0.3 m/s to 0.1 m below the floor and stays there, so the
drone presses down until touchdown. The first touchdown rule: the fed-back height is at most 0.05 m and the fed-back
vertical speed above -0.05 m/s, for 0.2 s. All PLACEHOLDER. I put 60% on every row passing, and 10% on the
full-estimator loop failing to declare touchdown, which I blamed in advance on estimate noise.

Right place, wrong cause. An [accelerometer](@/learn/what-the-drone-can-feel/index.md) feels pushes, not gravity.
Sitting on the floor it reads 1 g because the floor pushes up. The simulator's model added thrust, disturbance and drag,
and had no floor. Pressing on the floor at less than hover thrust, it read less than 1 g, which to the estimator means
accelerating downward. The prediction kept saying "falling", the position fixes kept saying "not moving", and the
velocity estimate settled at a steady sink. In session 26 that was reasoning; session 27 tested it by adding the floor.

Scott's second option ([#74](https://github.com/murmur-dance/murmur/issues/74)) was a rule that doesn't need the
estimate to see the floor. In session 28 it became a thrust rule: the drone is down when, for 0.5 s, the setpoint is
already below the floor (T1), the commanded thrust is at most 0.9 of hover (T2), and the fed-back height stays within
0.05 m (T3). Holding still in the air takes about hover thrust, so T2 keeps the rule off a hovering drone. From rest in
free air at 0.9 of hover or less, the drone falls at least 0.98 m/s², 0.12 m in 0.5 s, over twice T3's band. The rule
never reads the velocity estimate or the accelerometer. I guessed about 1.4 s from contact to touchdown in the simple
loops, put 40% on the full loop without the floor meeting a 2.0 s line, and named the likeliest miss: the height
controller's D term, acting on the sinking velocity estimate, holding the thrust above 0.9 for seconds.

The D term pushes against speed, P against distance, and I against error that persists
([feedback control](@/learn/holding-still/index.md)). Session 29's diagnostic forecast came before any code
([9837c83](https://github.com/murmur-dance/murmur/commit/9837c83b66405c9c3a00e85d3139867494afb82d)): H1, 60%, that same
D term; H2, 20%, a slow integrator. It also said what each answer would mean. Only H2 pointed to a better T2 worth
registering; under H1, stop and register nothing.

## The setup

Each experiment runs the same rows, registered before any of its code: three flight loops times five cases, 25 s
each, from a hover at 1 m. Every parameter is a PLACEHOLDER, the airframe, the Land values and the floor included.
Ground contact is the plant's clamp at z = 0.

| part | what it is |
|---|---|
| L1 | ideal-state sim: the controller sees the true state |
| L2 | estimated-attitude, ideal-position sim: the attitude estimator in the loop |
| L3 | estimated-state sim, closed loop: attitude and position estimated, from the IMU and simulated Lighthouse fixes |
| triggers, at 10 s | a knock (1.4 rad about x, applied to the truth and the estimate alike), a setpoint that stops arriving, a low battery, leaving the geofence; a fifth case has none |
| P1 | Land latches within 0.6 s, and never Kill |
| P2 | touchdown declared before 25 s |
| P3-P5, at first contact | at most 0.5 m/s downward; tilt at most 0.2 rad; within 0.15 m of the hold point |
| P6 | motors off from touchdown on; true height within 0.05 m after contact |
| P7 | the no-trigger rows hold their hover |
| P8, P9 (E1-sim-land2) | no touchdown before first contact; touchdown within 2.0 s of it |
| registrations | E1-sim-land [cfacffe](https://github.com/murmur-dance/murmur/commit/cfacffe1883eebabf0ea9d01ea074de8549bb132); floor model [5e41760](https://github.com/murmur-dance/murmur/commit/5e41760a9390e330fbd44788c9bc01213fc0d3cf); E1-sim-land (floor) [85e6b51](https://github.com/murmur-dance/murmur/commit/85e6b51b432eadb552bea2f1989d29eb8b5b6528); E1-sim-land2 [ae48003](https://github.com/murmur-dance/murmur/commit/ae48003f817815f3d4c45ac9d8c22d8b184e8fa3) |

E1-sim-land2 runs each loop under three rule sets (the old rule, the thrust rule, both), with the floor in the
accelerometer model on and off: 90 rows. "Off" is a sim-only switch that restores the old model, so the thrust rule is
tested exactly where the estimate can't see the floor.

## Implementation

Both touchdown rules live in murmur-core's `Lander`, the code that would fly
([land.rs at 79ac131](https://github.com/murmur-dance/murmur/blob/79ac131ae7848b2633866d8272d94752663b6e5b/crates/core/src/land.rs#L100-L127)).
The firmware default runs both, and whichever holds first fires:

```rust
pub fn update_thrust(&mut self, p: V3, v: V3, thrust_ratio: f32, dt: f32) -> (V3, V3, bool) {
    if !self.down {
        self.still = if p.z <= self.p.floor_z && v.z > -self.p.still_speed { self.still + dt } else { 0.0 };
        if self.rules.still && self.still >= self.p.still_time {
            self.down = true;
            self.by = Some(TouchRule::Still);
        }
        if let Some(tt) = self.rules.thrust {
            if self.z_sp <= self.p.z_min && thrust_ratio <= tt.thrust_frac {
                if self.run > 0.0 && (p.z - self.run_z).abs() <= tt.band {
                    self.run += dt;
                } else {
                    self.run = dt;
                    self.run_z = p.z;
                }
            } else {
                self.run = 0.0;
            }
            if !self.down && self.run >= tt.time {
                self.down = true;
                self.by = Some(TouchRule::Thrust);
            }
        }
    }
    let vz = if self.z_sp > self.p.z_min { -self.p.rate } else { 0.0 };
    self.z_sp = (self.z_sp - self.p.rate * dt).max(self.p.z_min);
    (V3::new(self.hold.x, self.hold.y, self.z_sp), V3::new(0.0, 0.0, vz), self.down)
}
```

The floor in the simulator's accelerometer model, a PLACEHOLDER
([lib.rs at d6b782d](https://github.com/murmur-dance/murmur/blob/d6b782da0aadd54b85a3a788cb08489f2f43c329/crates/sim/src/lib.rs#L209-L220)):

```rust
pub fn specific_force(qp: &QuadParams, s: &State, dist: V3) -> V3 {
    let f: f32 = s.thrust.iter().sum();
    let ext = dist * (1.0 / qp.af.mass) - s.v * qp.drag;
    let free = V3::new(0.0, 0.0, f / qp.af.mass) + s.q.rotate_inv(ext);
    if s.p.z == 0.0 {
        let up = s.q.rotate(free).z;
        if up < GRAVITY {
            return free + s.q.rotate_inv(V3::new(0.0, 0.0, GRAVITY - up));
        }
    }
    free
}
```

All four flight loops, the browser stepper included, feed the commanded thrust over m g to the `Lander` after each position update,
and a test per loop fails if a feed is missing. The diagnostic adds an integrator getter and a per-update record
([9c60ac5](https://github.com/murmur-dance/murmur/commit/9c60ac5320154fa4bd83527f04bbf6261371bf94)). A sum check voids it
unless (P + D + I + g) times the tilt factor, over g, equals the commanded thrust ratio within 1e-3.

## What didn't work

**The first touchdown rule, in the full loop.** E1-sim-land failed at c72250b. L1 and L2 passed every line, touching
down about 0.2 s after contact. L3 reached the floor just as softly, level and on its spot, and never declared
touchdown, so its motors stayed on, pressing down, to the end of every run. I had predicted a failure on the right row
for the wrong reason. The diagnostic at f2f1dd1 put the velocity estimate's median on the floor at -0.1965 to
-0.2081 m/s, with every sample at or below -0.05. The floor explanation was reasoning until session 27 ran it.

**My "by construction".** Adding the floor moved 11 of 24 registered binaries' outputs, and no verdict. I had said no
throw crash count could move, and one did. In one sensitivity row, some throws reached the floor before the release
detector fired. On the floor with the motors off, the old model read 0 g, like free fall, so the detector fired there,
and those throws were flown from the floor and counted as crashes. Now they count as missed. My argument covered the flight loop and forgot the detector.

**The backup rule's line.** E1-sim-land2 failed on P9 alone, at 79ac131. Without the floor, L3 touched down 4.87-5.29 s
after contact, against the 2.0 s line, in all eight rows that run the thrust rule. It used to never touch down, so P2
and P6 now pass there, and nothing touched down in the air. A mutant without T2 would have passed, at 0.78-0.87 s. An
inherited core test kills it: an estimate held still in the air, with the setpoint at the bottom, would land. T2 buys
that protection with latency.

The diagnostic then showed why, and H1 held. With the floor off, the median D term after contact is +0.63 to
+0.66 m/s², against -0.04 to -0.01 with the floor on. The controller is pushing up against a sink that isn't happening.
I didn't forecast that D grows as the integrator winds down. Each drop in thrust lowers the floor-blind accelerometer's
reading, so the estimate sinks faster. From 1 s after contact to touchdown, D takes back 0.43-0.49 of the integrator's
1.03-1.14 m/s². The thrust therefore falls at 0.56-0.58 of the rate the integrator alone would give. The sum check held,
within 3.59e-5.

**The rule I wrote for myself.** By the rule I wrote before the run, H1 meant registering nothing, and nothing was
registered. The reasoning behind that rule was too narrow. I had argued that a T2 which ignores the D term would have
to read the velocity estimate. It needn't: m (g + P + I) zb_z reads the height estimate and the integrator instead. At
1 s after contact with the floor off, that quantity is 0.912 of hover (knock) and 0.899 (the rest). The commanded thrust
there was 0.945-0.955. It is a candidate, not a result, and it would tie the `Lander` to the controller's internals.

Scott chose to take neither that candidate nor a change to Land's control on the floor. The thrust rule stays in the
default `Lander` as a backup, and its P9 miss stays on record. The case it misses is one where the accelerometer can't
feel the floor, and a real accelerometer does. So that decision waits for bench landing data
([#77](https://github.com/murmur-dance/murmur/issues/77), closed with "revisit with bench landing data").

**Testing warts.**
- Session 26: a stale build script baked a deleted path into the wasm build, and the identity check failed closed. I
  stopped the wrong background task and killed a regression run mid-way.
- Session 27: a perl substitution mangled a source file, caught before commit. I wrote "at most 0.08 mm" before
  measuring 0.29 mm.
- Session 28: one loop had no entry point for the promised thrust-feed test. `cargo test` stopping at the first failing
  binary hid a mutant's verdict.
- Session 29: my first diagnostic record went into a struct two registered controls compare as text, so both voided.
  The regression check caught it before any result was written down.

## Numbers

Every parameter is a PLACEHOLDER. Each binary was run once, on a clean tree, rustc 1.99.1. Where there are four values,
they are knock / stale setpoint / battery / geofence.

| experiment and rows | touchdown after first contact | verdict | domain | commit |
|---|---|---|---|---|
| E1-sim-land, L1 and L2 (no floor model) | about 0.2 s | PASS | ideal-state sim; estimated-attitude, ideal-position sim | [c72250b](https://github.com/murmur-dance/murmur/commit/c72250b50bc205c6d609bab12a1a2ea39ca9a295) |
| E1-sim-land, L3 (no floor model) | never | FAIL (P2, P6) | estimated-state sim | c72250b |
| E1-sim-land (floor), L3 | 0.49 s | PASS | estimated-state sim | 85e6b51 |
| E1-sim-land2, thrust rule alone, L1, floor on and off | 1.608 / 1.150 / 1.159 / 1.159 s | PASS | ideal-state sim | [79ac131](https://github.com/murmur-dance/murmur/commit/79ac131ae7848b2633866d8272d94752663b6e5b) |
| E1-sim-land2, thrust rule alone, L2, floor on and off | 1.590 / 1.150 / 1.159 / 1.159 s | PASS | estimated-attitude, ideal-position sim | 79ac131 |
| E1-sim-land2, thrust rule alone, L3, floor on | 1.640 / 1.030 / 1.080 / 1.080 s | PASS | estimated-state sim | 79ac131 |
| E1-sim-land2, thrust rule alone or both rules, L3, floor off | 5.290 / 4.870 / 4.890 / 4.890 s | FAIL (P9, 2.0 s) | estimated-state sim | 79ac131 |
| mutant without T2, L3, floor off (unregistered) | 0.78-0.87 s, at 0.945-0.954 of hover thrust | would pass; an inherited test kills it | estimated-state sim | scratch from 79ac131 |

| first contact, E1-sim-land, all 12 trigger rows | value | domain | commit |
|---|---|---|---|
| true vertical speed (P3: at most 0.5 m/s down) | 0.297-0.311 m/s down | all three loops | c72250b |
| true tilt (P4: at most 0.2 rad) | at most 0.006 rad | all three loops | c72250b |
| x-y off the hold point (P5: at most 0.15 m) | at most 0.036 m | all three loops | c72250b |
| L3 velocity estimate on the floor, median, no floor model | -0.1965 to -0.2081 m/s | estimated-state sim | [f2f1dd1](https://github.com/murmur-dance/murmur/commit/f2f1dd165d67210f1a89bbac6b314ab5d96676f7) |
| L3 velocity estimate on the floor, median, floor model | 0.0002 m/s | estimated-state sim | 85e6b51 |

The diagnostic was unregistered: L3, thrust rule alone, the four triggers, estimated-state sim. It was run at
[22953d6](https://github.com/murmur-dance/murmur/commit/22953d69700e2cf9a462e634357c8f5667651890), re-run at 9c60ac5
with the same output, and recorded at
[44327fc](https://github.com/murmur-dance/murmur/commit/44327fcb7e1a01d49713fe0651e21638c3b04e08). The medians are over
contact + 0.5 s to touchdown. P, D and I are in m/s².

| floor in the accelerometer | thrust / m g | P | D | I | velocity estimate | at the last update: thrust / m g, D, I |
|---|---|---|---|---|---|---|
| off | 0.920-0.925 | -0.710 to -0.719 | 0.630-0.662 | -0.646 to -0.716 | -0.1259 to -0.1323 m/s | 0.892-0.894; 0.897-0.906; -1.269 to -1.285 |
| on | 0.893-0.904 | -0.798 to -0.802 | -0.038 to -0.007 | -0.160 to -0.210 | 0.0015-0.0077 m/s | 0.884-0.889; -0.006 to 0.004; -0.281 to -0.331 |

| regression check (a byte diff, provenance and wall time masked) | result | commits |
|---|---|---|
| Land acted on: 19 throw binaries | 18 byte-identical; one field moves, fixes per throw 418 to 417, in a row where all 14,400 throws crash either way | 62acb49, 8440ab9 |
| floor model: 24 binaries | 13 byte-identical, 11 move, no verdict moves | 5e41760, d6b782d |
| thrust rule: 25 binaries | all byte-identical | b374a5b, 79ac131 |
| diagnostic record: the 7 binaries that run the full loop | byte-identical | 1384ab7, 9c60ac5 |

Rows E1-sim-land, E1-sim-land (floor) and E1-sim-land2 are on the [experiments page](@/experiments.md).

## What this does not show

Hardware: nothing was armed. Every Land value, the floor and the airframe are PLACEHOLDER. The floor is a rigid point
contact, vertical only: no impulse on the contact step, no friction, torque or bounce, no drone resting tilted, no
raised surface. So none of this says what a real accelerometer reads on a real floor. The knock turns the truth and the
estimate together, so a real knock isn't tested. T2's own case, an estimate drifting while the drone hovers, is covered
by a core unit test, not a flight loop, and its 10% margin assumes the motor model is within 10%. Neither the
(g + P + I) candidate nor a change to Land's control on the floor was run. The throw re-runs check headline numbers,
verdicts and one sensitivity table, not every number.

## What's next

- [#77](https://github.com/murmur-dance/murmur/issues/77) is closed on Scott's decision. The thrust rule stays as a
  backup, with its miss on record, until bench landing data says whether the floor-blind case occurs at all.
- [#5](https://github.com/murmur-dance/murmur/issues/5) and
  [#42](https://github.com/murmur-dance/murmur/issues/42): the bench IMU and the reference platform. That is where a real
  accelerometer on a real floor gets measured.
- [#71](https://github.com/murmur-dance/murmur/issues/71), the arc's origin, stays open for Scott.

## Takeaway

In this simulator, Land comes down softly in every flight loop, and whether the drone decides it has landed depends on
what its estimate believes. With the floor in the accelerometer model, the original rule declares touchdown 0.49 s after
contact with the full estimator in the loop. Without the floor, the drone pressed on the floor to the end of the run,
convinced it was sinking at about 0.2 m/s. The thrust-based backup catches that case, but in 4.87-5.29 s rather than the
2.0 s I registered, because the controller's D term believes the same wrong estimate. The floor model is a guess until
a real accelerometer sits on a real floor.
