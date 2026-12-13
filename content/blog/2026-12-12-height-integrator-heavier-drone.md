+++
title = "Height integrator: two rules that carry a heavier drone, and both failed the regression test"
description = "A drone 25% heavier than its firmware believes hovers short of its target, because the height integrator only runs near the setpoint. I tried two rules that let it run when the drone is stalled. Both carry the heavy plant; both also change throws they were never meant to touch, so the default stays as it was. Sim only."
authors = ["Scott Friedman"]
weight = 14
[taxonomies]
categories = ["Build log", "controller", "sim"]
+++

A drone more than 24.5% heavier than its firmware believes hovers short of its target in simulation, and never closes
the gap, because the height integrator only runs within 0.3 m of the setpoint. Over two sessions I registered two rules
that let it run once the drone has stalled. The second carries a 1.3x plant through the throw line (288 of 300, against
0), but with either rule as the default, binaries that should not have noticed change their output, so the default
stays zone-only. Estimated-attitude, ideal-position sim and ideal-state sim; every parameter is a PLACEHOLDER.

<!-- more -->

## The question

The [sensitivity sweep](/blog/throw-sensitivity-measure-these-first/) found the throw line failing at a plant 1.3x
heavier than the firmware's mass. None of the 300 throws recovered, in every one of 48 conditions, and only 384 of the
14,400 crashed. The drones didn't fall; they hovered too low to count. Mass ranked third among the guesses to measure
first, with F 0.364: the share of its plausible range, 0.9-1.3x, where the throw line fails.

A scale settles what the real airframe weighs ([#34](https://github.com/murmur-dance/murmur/issues/34)). What it can't
settle is whether the controller should survive being wrong about it. That's a rule in the
[position controller](@/learn/holding-still/index.md), so it can be tested in sim before there is anything to weigh.
That's why it came right after the sweep, issue [#37](https://github.com/murmur-dance/murmur/issues/37).

## What the physics suggests

The position controller adds g to its commanded acceleration using the firmware's mass. A plant k times heavier needs
(k - 1) g more from feedback. The P term alone gives that at a height error of (k - 1) g / kp_z, which is 1.23 (k - 1) m
with kp_z = 8. The integrator would close the gap, but it only adds up error inside a 0.3 m zone. That zone is session
00's fix for takeoff windup, which brought the takeoff overshoot from 18.6% to 3.1%
([first hover](/blog/first-hover-and-first-throws/)). So above k* = 1 + 0.3 x 8 / 9.81 = 1.245, the drone settles
outside the zone and the integrator never starts. Separately, ki_z x i_limit = 6 m/s^2 caps what the integrator can
ever supply, at k = 1.61.

**Session 15's rule** (registered at
[e85ee3d](https://github.com/murmur-dance/murmur/commit/e85ee3dd1102204fba8adb3e8d32d74357afb7d2)): also integrate
outside the zone once the drone has been nearly still, |v| < 0.3 m/s, for 0.5 s. A takeoff or a throw recovery is moving
while it is outside the zone; a drone stalled short of its setpoint is still. I predicted 286-296 of 300 at x 1.3, and
every other binary's output unchanged. I named speed as the risk: once the integrator runs, the gap closes with a time
constant of kp_z / ki_z = 2.7 s.

**Session 32's rule** (registered at
[0699601](https://github.com/murmur-dance/murmur/commit/0699601ea573fcda71ce78656d0140124c2afcab)): z only. Outside
the zone, only z integrates, on its own error, while |ep_z| >= 0.3 m and the vertical speed |v_z| has stayed under
0.3 m/s for 0.5 s. I chose it from session 15's list of three follow-ups for these reasons:
- mass is a vertical problem;
- session 15's unwanted effects came from sideways drift;
- a rule that waits for all three axes to be still waits for x and y, which settle after z.

I gave L1 a 45% chance and L3 45%, with 281-292 at x 1.3 and 287-296 at x 1.25.

The pass lines, the same for both rules except where noted:
- **L1**: B >= 285 of 300 in all 48 conditions at x 0.9, 1.15, 1.2, 1.25 and 1.3.
- **L2**: the nominal throws are bit-equal to the zone-only rule.
- **L3**: with the rule as the default, every other binary's output is identical.
- **L4**: at x 1.3 on E1-sim's hover, the RMS over 10-20 s is < 0.10 m and the peak is < 1.10 m.
- Session 32 added two lines for Land at the same masses. L5: no touchdown in the air. L6: no Land line that holds
  under the zone-only rule fails under the candidate.

## The setup

The throws are the sensitivity sweep's base: 48 hand conditions x 300 throws, the same seeds and draws. Release heading
and tilt come from the IMU- and Lighthouse-model sim, and recovery is estimated-attitude, ideal-position sim. Only the
simulated plant's mass changes, with max thrust fixed; the firmware keeps the nominal 45 g. Controls reproduce the
sweep's rows under the zone-only rule before anything else runs. A mismatch voids the run.

L3 is an identity run. I commit the rule as the default and run every binary, murmur-sim and the figure generator.
Their outputs are compared byte for byte, with provenance masked, against the commit without it. A planted digit has
to register. Then the next commit puts the default back.

Session 32 also flew Land's rows at the mass variants: L1 ideal-state, L2 estimated-attitude ideal-position, and L3
estimated-state sim in closed loop. That's 1,260 rows: 7 masses x 2 rules x the 90 rows of the touchdown-rule
experiment from the [failsafe post](/blog/failsafe-landing-touchdown/).

## Implementation

The z rule, in murmur-core's position controller
([control.rs at 74c2348](https://github.com/murmur-dance/murmur/blob/74c2348cad63daf974f78e400bf963c6b3e90779/crates/core/src/control.rs#L120-L127)):

```rust
let speed = if self.g.i_still_z { libm::fabsf(v.z) } else { v.norm() };
self.still = if speed < self.g.i_still_speed { self.still + dt } else { 0.0 };
let held = self.still >= self.g.i_still_time;
if ep.norm() < self.g.i_zone || (held && !self.g.i_still_z) {
    self.integ = self.integ + ep * dt;
} else if held && libm::fabsf(ep.z) >= self.g.i_zone {
    self.integ.z += ep.z * dt;
}
```

With the switch off, it computes what the zone-only controller computed, operation for operation. Session 32's
regression check found 27 of 28 outputs identical to the commit before. The one difference was a printout of the gains
that gained the new field. An infinite `i_still_time` turns either rule off, so both stay opt-in: `still_rule()` and
`z_rule()`.

Land's closed loop needed the plant apart from the firmware's model, which the throw loop already had. Of nine
plant/model swaps planted in it, the tests kill five. The other four change nothing that flies when only the mass
differs.

## What didn't work

**Session 15's rule failed L1 and L3.** At x 1.3 it recovered 279 of 300 throws, against 0, below the line in all 48
conditions. The cause was speed, as I had named, yet I had predicted 286-296. L3 failed on a much wider front:
- 8 of 15 simulation binaries changed, and so did murmur-sim;
- two binaries voided on controls that hard-coded other experiments' rows (#40);
- the rule fired when a steady gust held the drone off its setpoint (murmur-sim's gust RMS over the last 5 s halved,
  0.0162 to 0.0078 m);
- it also fired when a wrong attitude estimate drifted slowly. E9-sim-hand's magnitude-gate throws dropped by up to 12
  of 300.

Every registered verdict held, but L3 was registered and it failed. So the default went back to zone-only
([6eba7a2](https://github.com/murmur-dance/murmur/commit/6eba7a2006d13bc128262b4b84d6e9dd7b2eb9b3)).

**Session 32's rule failed L3 too.** The gust and the gate throws stayed identical: the z rule leaves the sideways
regimes alone. But 12 binaries moved beyond the two I had predicted from construction, and I had named only four of
them.
- In every moved throw row the success and ok counts are unchanged, and so is every printed verdict.
- What changes is how failed throws fail. throw_heading has 1,296 fewer crashes and as many more unsettled throws. One
  row went the other way: 43 crashes to 44.
- My reading, not probed: a wrong attitude estimate leaves a failing throw sinking slowly, z stalls outside the zone,
  and the rule holds it off the ground. It's arguably kinder to the drone, but the record would no longer reproduce,
  which is exactly what L3 tests. The default stays zone-only, as the registration said before the run.

Wrong predictions besides L3:
- Session 15's x 1.4 and x 1.5 fell to 229 and 133, against 270-292 and 200-285.
- Session 32's x 1.25 came out at 285, below my 287-296, and below x 1.3's 288. My unprobed reading is a gap in the
  hand-off. At x 1.25, P alone leaves the drone 0.307 m low, so the z rule works only on the last 7 mm before the zone
  rule takes over, and the zone rule takes over only once x and y are inside the zone too.
- I expected x 1.15 and x 1.2 to be bit-equal to the zone-only rule; only x 0.9 was.
- I gave a light plant (x 0.7) even odds of touching down in the air; no row did.

The Land rows turned up something neither rule causes. With the thrust touchdown rule alone, the requirement to touch
down within 2.0 s of first contact fails in all 24 trigger rows at every mass from x 1.15 up, under both rules. That
rule waits for the commanded thrust to fall to 0.9 of the *firmware's* hover thrust. A heavier plant's integrator is
holding its extra weight, and on the floor it unwinds at only 0.3 m/s^2 per second. That's
[#86](https://github.com/murmur-dance/murmur/issues/86).

My own mistakes in session 32:
- The registration's check of the new closed loop had a case that was wrong by my own arithmetic. With a model heavier
  than the plant, P leaves the drone 0.283 m high, not 0.30-0.45 m. That's inside the zone, so the drone can't stay
  there. I replaced it in its own commit
  ([827fc51](https://github.com/murmur-dance/murmur/commit/827fc5118ab25e07f7f36d82b761b7798c134c76)) before the test
  ran.
- My first mutant runner passed cargo two test filters. Cargo errored, and the script read all nine mutants as killed.
  An unmutated baseline caught it. Session 15's mutation script had the cousin of this wart: it passed several test
  targets to one `cargo test`, which stops at the first failing binary.
- A revert typed with a stray flag did nothing, and the amend after it renamed the probe commit. A diff caught it
  before the push.

The named next step is #37's decision. It's still open, and the follow-up, if any, is a new registration.

## Numbers

Throws: release heading and tilt from the IMU- and Lighthouse-model sim (p95 0.037 and 0.018 rad in every row); recovery
in estimated-attitude, ideal-position sim. B is the fewest of 300 recovered over 48 conditions; the line is 285. Every
parameter is PLACEHOLDER. Session 15's binary ran once at
[a9f3d09](https://github.com/murmur-dance/murmur/commit/a9f3d091735d69d33c3bb201d2f6bd9917330085) and session 32's at
[bcbcd91](https://github.com/murmur-dance/murmur/commit/bcbcd91c1479b41629f4dd83fafbe6cc35375424), both from clean
trees with rustc 1.99.1. The zone-only column comes from the same runs: x 0.7 from session 15's, the rest from
session 32's, which agree with session 15's where both ran.

| plant mass | zone-only | stillness rule (a9f3d09) | z rule (bcbcd91) |
|---|---|---|---|
| x 0.7 | 63 | 300 | 300 |
| x 0.9 | 298 | 298 | 298 |
| x 1.15 | 294 | 294 | 294 |
| x 1.2 | 288 | 294 | 289 |
| x 1.25 | 63 | 287 | 285 |
| x 1.3 | 0 | **279** | **288** |
| x 1.4 | - | 229 | 274 |
| x 1.5 | - | 133 | 208 |

| check | stillness rule (session 15) | z rule (session 32) | domain |
|---|---|---|---|
| L1, B >= 285 at x 0.9-1.3 | FAIL (279 at x 1.3) | PASS (285 at x 1.25) | estimated-attitude, ideal-position sim |
| L2, nominal bit-equal | PASS | PASS | as above |
| L3, other outputs identical with the rule as default | FAIL: 8 of 15 binaries and murmur-sim | FAIL: 12 binaries beyond the 2 predicted | as each binary |
| L4, x 1.3 hover RMS 10-20 s (zone-only 0.3679 m) | PASS, 0.0022 m (6d6bafe) | PASS, 0.0022 m (bcbcd91) | ideal-state sim |
| L5, no touchdown in the air, x 0.9-1.3 | - | PASS, 240 rows | ideal-state to estimated-state sim |
| L6, no Land line lost | - | PASS, 1,980 row-lines | as above |
| thrust-alone touchdown, contact to touchdown at x 1.3 | - | 4.13-5.19 s zone-only, 10.89-11.48 s z rule (line 2.0 s) | as above |

Both peaks in L4 were 1.0000 m. The rows and registrations are in murmur's docs/EXPERIMENTS.md, "E9-sim-izone" and
"E9-sim-izone2" (the [experiments page](@/experiments.md)). Session 32's sources are at main's merge
commit for PR [#87](https://github.com/murmur-dance/murmur/pull/87),
[389c497](https://github.com/murmur-dance/murmur/commit/389c49703c69753e904396a3b2e41da0aa6c3576).

## What this does not show

- A real airframe, or a real mass error. That's the scale in #34. Nothing was armed.
- Position and velocity are ideal in the throws. On hardware, "still" would come from E2's velocity estimate. Only the
  Land rows' third loop is estimated-state.
- Joint variation: mass together with anything else. Weaker motors with a heavier plant.
- Why session 15's rule left slow-drift regimes unsettled, why the z rule changes failed recoveries, and why x 1.25
  comes out below x 1.3. All three readings are unprobed.
- Whether Land's touchdown rule should compare against something other than the firmware's hover thrust (#86).

## What's next

[#37](https://github.com/murmur-dance/murmur/issues/37) is paused until a scale weighs a real build
([#34](https://github.com/murmur-dance/murmur/issues/34)). The default stays zone-only, and both rules stay opt-in.
Neither follow-up is taken now, neither the hand-off fix at x 1.25 nor a rule that leaves failed recoveries alone. A
real mass error says whether either is worth a registration.
[#86](https://github.com/murmur-dance/murmur/issues/86), the touchdown rule at heavy plants, stays open and waits for
bench data, with the bench revisit noted on [#77](https://github.com/murmur-dance/murmur/issues/77).

## Takeaway

The integrator zone that fixed takeoff windup makes the drone give up on a plant more than about a quarter heavier than
the firmware thinks. Two rules that let it run when the drone has stalled both carry the heavy plant. The z-only rule
does it well enough to pass the throw line at x 1.3, but both also act on drones I didn't aim them at, and that is
what the regression line is there to catch. The default stays as it was. The best fix may still be the cheapest: weigh
the drone.
