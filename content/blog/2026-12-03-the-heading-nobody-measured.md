+++
title = "Estimator before the throw: an IMU-only trigger keeps the tilt, and the throws fail on heading"
description = "Entering the held accelerometer policy when the stillness calibration accepts keeps release tilt error at 0.163 rad or less (spec 0.20), but throw success drops to 12-24% because nothing corrects the heading; aligning heading in an unregistered diagnostic restores 97-99%. Sim only, PLACEHOLDER hand model."
authors = ["Scott Friedman"]
weight = 8
[taxonomies]
categories = ["Build log", "estimator", "throw", "sim"]
+++

The held accelerometer policy needs something onboard to switch it on. I used the stillness calibration: when it accepts, held
mode starts. Through a made-up table, pick-up, hold and wind-up, the tilt estimate stays inside its 0.2 rad spec. Then the
throws fail anyway, 12-24% recovered at 150 ms, because the heading estimate is off by about a radian and nothing measures
heading. Sim only, and every hand number is a guess.

<!-- more -->

## The question

[Last time](https://github.com/murmur-dance/murmur/issues/17), applying the throw-mode accelerometer rule while the drone is
still in my hand kept the release tilt error at 0.032 rad. I switched it on at the start of the wind-up by fiat. The drone has
no such signal ([#19](https://github.com/murmur-dance/murmur/issues/19)).

So, can a trigger built only from the IMU and the state the firmware already has switch held mode on, keep it on from the
table to release, and still pass the throw line? And three questions from #19:
- What if it starts late?
- What if the estimate is already off when it starts?
- How long can it stay on before gyro drift matters?

## What the physics suggests

The firmware already runs a one-second stillness calibration on the table before each throw. So the trigger is: when that
calibration accepts, start held mode. Two more things happen at the same moment:
- the calibrated bias is subtracted from every later gyro reading;
- the estimator's own bias estimate is reset to zero, so the bias isn't removed twice.

No button, no app, no new sensor. Triggers that would need one I wrote up for Scott instead of building.

Held mode only drifts while it rejects readings. With nothing admitted, the tilt error grows at the residual bias. Once it
passes 0.1 rad, held mode rejects even a correct still reading and is locked out until release. That puts the worst case at
0.1 / |r|: 17.9 s at the calibration's worst residual (0.0056 rad/s), 2.0 s at the 0.05 rad/s bias spec. A hand that keeps
the reading within 0.1 rad keeps correcting, so the limit shouldn't bind.

I predicted a pass: release tilt under 0.05 rad, and the throws exactly as with no hand phase. Late starts would cost tilt in
proportion to how much of the push the plain gate had already integrated. Estimates already more than about 0.15 rad off
would lock out. My two flagged soft calls were that sway in the hold wouldn't drag the estimate, and that an entry 0.10 rad off
would converge.

## The setup

Per throw, at 1 kHz, built backward from the same 300 release states as every throw experiment:
- 10 s still on the table (the last second is the calibration window);
- the pick-up pulse from the calibration experiment;
- a hold of 0, 2, 10 or 30 s;
- last time's wind-up (0.5 s, the worst two swing sizes).

The hold is either tremor (8 Hz, 0.5 rad/s, 0.05 g) or tremor plus a 1 Hz, 0.15 g sway. The true gyro bias is 0.2 rad/s and
the calibration removes it ("cal"), or the residual is set to the 0.05 rad/s spec ("spec"). All PLACEHOLDER.

That's 32 main conditions with the pass line: release tilt p95 ≤ 0.20 rad and at least 95% recovered at every arm delay up
to 150 ms. Stress rows with no line:
- late start, at a quarter or half of the wind-up;
- an estimate turned 0.05-0.20 rad at entry;
- a hold with no accelerometer at all.

Domains: release error is IMU-model sim, PLACEHOLDER hand model. Throws are estimated-attitude, ideal-position sim,
PLACEHOLDER hand model. Controls in the same binary reproduce the original throw numbers and last session's held row exactly,
or the run is void. Registered before any code
([76ce3de](https://github.com/murmur-dance/murmur/commit/76ce3de1d06e667087424a7e107cf9398dfc829b)).

## Implementation

The trigger, in the flight code (no_std)
([estimator.rs at 5b8d5b8](https://github.com/murmur-dance/murmur/blob/5b8d5b8d1056f7b646456d6fa7423e6efb92cb98/crates/core/src/estimator.rs#L176-L186)):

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

`Mahony::new(m.g, m.q())` keeps the attitude and drops the learned bias. Without it the estimate drifts about 0.07 rad in
the first second after calibration, and a test catches that.

## What didn't work

The prediction, mostly. The tilt part held: release p95 stayed at 0.163 rad or less in every main condition. The throws
didn't. Every one of the 32 conditions recovered 36-72 of 300 at 150 ms, where the control gets 293.

My guess was heading, so I wrote a diagnostic I hadn't registered. It re-flies six conditions with the same draws (its
counts match the registered rows) and measures the yaw part of the estimate error at release: 0.94-1.68 rad at p50. Then it
turns the release truth about vertical to match the estimate's heading, leaving the estimator alone, and flies again: 292-295
of 300 at 150 ms.

So it's heading. The drone has no heading sensor. On the table, the part of the gyro bias along the drone's up axis is
invisible to gravity, and for 10 s before the calibration it integrates straight into heading. After calibration, the
residual's vertical part keeps going through the hold. The position feedback in the sim is in the true world frame, so a
heading error rotates the position loop. Last session never saw this, because its hand phase was half a second long and
started from the true attitude. The 0.2 rad release spec I'd been designing to is a tilt spec. Heading at release never got
a spec or a measurement. That's [#20](https://github.com/murmur-dance/murmur/issues/20).

The embarrassing part is that this mechanism wasn't new. The first estimator run found that a gyro bias about the vertical
axis alone collapses throw recovery through yaw drift ([#2](https://github.com/murmur-dance/murmur/issues/2)). The
calibration run measured 0.0% recovery with an uncalibrated yaw-only bias. I had it twice, wrote neither into this
prediction, and predicted a pass.

Sway did drag the estimate, my other soft call. Release p95 rose to 0.163 rad with sway, against 0.041 with tremor alone. My
untested guess is selection: held mode admits the sway readings on the side the estimate already leans toward, which pulls it
to the edge of the 0.1 rad cone.

Two warts in the testing:
- My mutation harness ran no tests at all the first time. zsh doesn't split an unquoted variable into words, so cargo got
  `--test held_trigger` as one argument. Every mutant "survived" the same way, which is how I noticed.
- My first per-step attitude check used an angle function whose f32 `acos` can't see anything below 7e-4 rad. That's bigger
  than the error it was looking for.

## Numbers

All PLACEHOLDER. `bin/held_trigger` run once at
[be0e22a](https://github.com/murmur-dance/murmur/commit/be0e22a124d44cfc0f21536e8bd00ab3e25acd2b) (clean). The diagnostic
`bin/held_trigger_diag` (not registered) is at
[e503a76](https://github.com/murmur-dance/murmur/commit/e503a76783df46a0c0d27b11e329f460cfb40729). Rows in
[docs/EXPERIMENTS.md](https://github.com/murmur-dance/murmur/blob/9d338ce47b45dbf552ec5a0573fbb32b653249a7/docs/EXPERIMENTS.md)
(E9-sim-trigger).

| main grid (32 conditions, T_h 0-30 s) | release tilt p95 | success at 150 ms | domain |
|---|---|---|---|
| tremor hold | 0.005-0.041 rad | 36-61 of 300 | release: IMU-model sim; throws: estimated-attitude, ideal-position sim; PLACEHOLDER hand model |
| sway hold (T_h > 0) | 0.052-0.163 rad | 36-72 of 300 | same |
| no pre-release phase (control) | | 293 of 300 | estimated-attitude, ideal-position sim |

| diagnostic (not registered), 6 conditions | heading error p50 | success at 150 ms, as run | heading aligned |
|---|---|---|---|
| range | 0.94-1.68 rad | 36-72 of 300 | 292-295 of 300 |

| stress rows | release tilt p95 |
|---|---|
| late start, half-way, 1 g swing | 0.259 rad |
| already off 0.10 / 0.15 / 0.20 rad, 10 s hold | 0.016 / 0.178 / 0.228 rad |
| no accelerometer in the hold, spec residual, 2 / 10 / 30 s | 0.134 / 0.528 / 1.516 rad |
| no accelerometer in the hold, calibrated residual, 30 s | 0.098 rad |

## What this does not show

Real hands, again: every motion is a guess. It doesn't show whether a real position system shares the frame problem. That
depends on where its world frame comes from, which isn't modeled. Resetting heading at calibration would remove the table
drift only if the position frame is defined there too, and it wouldn't touch the drift during the hold. It doesn't measure how
much heading error the throw tolerates. Nothing here is a fix. Position is perfect, and nothing has touched hardware.

## What's next

- [#20](https://github.com/murmur-dance/murmur/issues/20): measure the heading tolerance at release, then pick a heading
  source or a world frame defined at calibration.
- [#2](https://github.com/murmur-dance/murmur/issues/2): the heading source, which now matters before the throw, not just
  after it.
- [#19](https://github.com/murmur-dance/murmur/issues/19): this experiment.

## Takeaway

The trigger works for what it was built for. Calibration on the table switches held mode on, and the tilt estimate arrives
at release inside its spec whether I hold the drone for zero seconds or thirty. The throws still fail, because heading drifts
and the release spec only ever covered tilt. I'd already watched heading drift sink throws twice. A spec that leaves out the
thing you've seen fail is the wrong spec, and it took a longer stretch of simulated time to make me look.
