+++
title = "Holding still"
description = "Feedback control: how the drone measures how far it is from where it should be and pushes back, what too little or too much correction does, and how murmur nests four of these loops inside each other."
weight = 5
updated = 2026-12-06
+++

Telling a drone to hover in one spot isn't enough. Nothing in it wants to stay there: the motors are never quite
equal, the air is never quite still, and every small tip grows, like the broom on
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#why-it-can-t-fly-without-a-computer). So, over and
over, the drone measures how far it is from where it should be, and pushes back. This page is about how hard to push
back, and how murmur stacks these loops inside each other.

## Measure, compare, correct

A home thermostat measures the room's temperature, compares it with the temperature you set, and turns the heating
on if the room is too cold and off when it's warm enough, over and over. The temperature you asked for is the
**setpoint**. The difference between the setpoint and what is measured is the **error**: a room 2 degrees too cold has
an error of 2. Anything that turns an error into a correction is a **controller**, and one that keeps going, measuring
the result of its last correction each time, is a **feedback loop**. Doing this is called **feedback control**.

A thermostat's correction is all or nothing, which is fine for a house that warms and cools over many minutes. A drone
can tip over in a fraction of a second, and full power or none would throw it about. Its corrections have to be sized
to the error.

## Push in proportion: P

Step into a shower that's too cold. If it's a little cold, you turn the hot tap a little; if it's freezing, a lot. The
correction follows the size of the error. That is **proportional control**, or P: correction = gain × error, where the
**gain** is how hard you push for each degree of error.

Choosing the gain is most of the skill:

- **Too low,** and the correction is timid. The temperature creeps up and takes ages to get there: the response is
  **sluggish**.
- **Too high,** and you **overshoot**. The water is cold, so you turn the tap hard; the hot water takes a moment to
  reach you, so you keep turning; then it arrives scalding, and you wrench the tap back the other way. The temperature
  swings past the setpoint and back, again and again: it **oscillates**, or wobbles.
- **In between,** it gets there briskly, perhaps a little past, and settles.

{{ <figure dir={page.colocated_path} src="response.svg"
  alt="Three sketched curves rising from a start level to a dashed target: one creeps up slowly, one shoots far past and swings back and forth, one rises quickly and settles"
  caption="Illustrative, not data. The same request, three gains. Too little correction is sluggish; too much overshoots and wobbles; about right gets there quickly and settles."
  source="Diagram drawn for this page; not data." /> }}

Each of murmur's control layers has a P part. For height, the position layer's gain is 8.0: for every metre the
drone is too low, it asks for 8.0 m/s² more upward acceleration, on top of what holds its weight up
([control.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/control.rs#L38-L55)). These are murmur's default gains; the airframe they fly in the simulator is a
PLACEHOLDER, and the experiment record says not to trust any gain until a real frame has been weighed and measured
([docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L48-L52)).

### Try it

Here is murmur's own simulator running in your browser
([crates/wasm at b374a5b](https://github.com/murmur-dance/murmur/blob/b374a5ba333400e06fb73aab71ac08c0033c55df/crates/wasm/README.md)):
its hover, with the height gains on sliders. Press Start and the drone takes off to its target; then press Move the
target and watch the trace. Try the presets. Start from too strong, where a big P swings the line past the dashed
target, and drag D ([the next section](@/learn/holding-still/index.md#damping-watch-how-fast-the-error-changes-d))
up: with a big P, more D calms it. At murmur's own gains the move already swings a little past, and there more D
doesn't help, because I is still adding up inside the last 0.3 m.
I is the running total from [further down](@/learn/holding-still/index.md#a-steady-push-add-up-the-error-i); the too
weak preset turns it off.

{{ <sim id="hover-gains" scenario="hover" fallback="The diagram above shows the same three cases, drawn by hand." /> }}

## Damping: watch how fast the error changes (D)

Drive up to a red light. You don't brake by distance alone; you also watch how fast you're closing in. Still far away
but going fast, you brake now; nearly there but crawling, you ease off. In the shower, if the water is still a bit
cold but warming fast, you leave the tap alone, because the warmth is already on its way.

Reacting to how fast the error is changing is **derivative control**, or D. It pushes against quick changes, the way
a door closer stops a door from slamming, and so it calms the wobble that a strong P causes. That calming is called
**damping**.

murmur's position layer has a D part. It pushes against the difference between the drone's speed and the speed it
should have, which, for a target that isn't moving, is exactly how fast the position error is changing
([control.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/control.rs#L98-L117)).

{% <math title="the P and D terms"> %}
**correction = P × error + D × (how fast the error is changing)**

- *error* is setpoint − measured: in degrees for a shower, in metres for a drone's height.
- *how fast the error is changing* is in degrees (or metres) per second. It is negative while the error is shrinking.
- *P* is the proportional gain: how much correction for each degree (or metre) of error.
- *D* is the derivative gain: how much correction for each degree (or metre) per second of change.
- *correction* is whatever the controller can change: notches of the hot tap, or how hard the drone pushes.

A shower, with P = 1 notch per degree and D = 2 notches per degree-per-second:

| the water | P part | D part | so turn the tap |
|---|---|---|---|
| 4° too cold, steady | 1 × 4 = 4 | 2 × 0 = 0 | 4 notches hotter |
| 4° too cold, warming 2° a second | 1 × 4 = 4 | 2 × −2 = −4 | leave it |
| 1° too cold, warming 2° a second | 1 × 1 = 1 | 2 × −2 = −4 | 3 notches back |

The last row is damping at work: the water is still too cold, but it is warming so fast that it would overshoot, so
the controller eases off early.

murmur's height control uses P = 8.0 and D = 5.0, with the correction in m/s² of extra upward acceleration: 8.0 for
every metre of height error, and 5.0 for every metre per second that the error is changing. Sideways, the gains are
4.0 and 3.2
([control.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/control.rs#L38-L46),
the sum at
[L113-L117](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/control.rs#L113-L117)).

The attitude and rate layers have no D part, and between them they don't need one. The attitude layer asks for a
turning rate in proportion to how far the attitude is off, and the rate layer pushes against any difference between
that and the rate the gyro measures. Pushing against how fast the drone is turning is pushing against how fast its
attitude is changing, so together the two act as P and D for the attitude
([control.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/control.rs#L148-L188)).
{% </math> %}

## A steady push: add up the error (I)

Now someone in the kitchen turns on a tap, and your shower turns a little colder and stays that way. P alone won't
fix it completely. At the right temperature the error is zero, so P adds nothing extra; the shower settles a bit too
cold, at the error that makes just enough extra correction. What fixes it is keeping a running total of the error: the
longer the water has been too cold, the further you turn the tap. That is **integral control**, or I, and the running
total is the **integrator**. A controller with all three parts is a **PID** controller.

A drone heavier than its controller thinks is that shower. murmur's position layer holds the drone up with a push
worked out from the mass it was given, so a heavier drone sags below its target until the P push makes up the
difference, and then the integrator closes the gap. With a catch: it only adds while the drone is within 0.3 m of its
target ([control.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/control.rs#L100-L111)). Without that rule, a drone waiting on the floor kept adding up error
it could do nothing about, and overshot its 1 m takeoff target by 18.6%; with it, by 3.1% (ideal-state sim,
[Controller and throw recovery: first hover and first throws](/blog/first-hover-and-first-throws/)).

The catch has a catch. A drone that sags more than 0.3 m never starts its integrator. With a height gain of 8.0, a
0.3 m sag makes up 0.3 × 8.0 = 2.4 m/s², and 2.4 ÷ 9.81 = 0.245 of g, so that happens to a drone more than 1.245
times heavier than the controller thinks. At 1.3 times, none of 300 simulated throws recovered (E9-sim-sens,
estimated-attitude, ideal-position sim, PLACEHOLDER airframe, [docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L2261-L2265)). A fix
that let the integrator run once the drone had been still for a moment mended the heavy hover but failed two other
pass lines, so it isn't the default (E9-sim-izone, FAIL in sim, [docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L2346-L2351),
[the decision](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L2429-L2431)).

## Loops inside loops

Carry a full tray of drinks across a café. Your feet take you to the table, your arm keeps the tray level, and your
wrist and fingers catch each small tip the moment it starts. Each part asks the one below it for something simpler,
and the fastest, smallest corrections happen closest to the tray.

{{ <illustration dir={page.colocated_path} src="cafe-tray.webp"
  alt="A waiter walks across a café carrying a tray of three full glasses of water level on one raised hand, past round tables and a window."
  caption="Feet, arm and wrist: each part handles a smaller, faster correction than the one above it, and the tray stays level." /> }}

murmur's controller is the same **cascade** of layers met on
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#why-it-can-t-fly-without-a-computer), each a feedback
loop wrapped around the ones below it ([control.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/control.rs#L1-L3)):

1. **Position** (PID) compares where the drone is with where it should be, and asks for a lean and an overall push.
2. **Attitude** (P) compares the estimated attitude, how the drone is tipped and which way it faces, with the one
   asked for, and asks for a turning rate.
3. **Rate** (PI) compares the turning rate the gyro measures with that rate, and asks for a twist.
4. The **mixer** turns the overall push and the twist into four motor pushes.

What one layer asks for is the setpoint of the layer below. In the simulator, the position layer runs 100 times a
second and the other three 1,000 times a second ([crates/sim/src/lib.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/sim/src/lib.rs#L427-L445)).

{{ <figure dir={page.colocated_path} src="nested-loops.svg"
  alt="A stack of boxes, Position, Attitude, Rate and Mixer, then the drone, each passing a request down to the next; three coloured lines carry measurements from the drone back up to Position, Attitude and Rate"
  caption="Loops inside loops. Each layer asks the one below it for something simpler. The coloured lines carry what the drone measures back up: where it is (blue, the outermost loop), its attitude (orange), and how fast it is turning (aqua, the innermost and shortest)."
  source="Diagram drawn for this page; not data." /> }}

{% <math title="why the inner loop must be faster"> %}
To the loop outside it, an inner loop is like the pipe between the shower tap and the shower head: what's asked for
arrives a little later. If the outer loop keeps correcting while its last request is still on the way, it overdoes it.

**new tap setting = old setting + share × (setpoint − temperature you feel)**

- *tap setting* is where the hot tap is, counted as the temperature it gives once the water arrives, in °C.
- *share* is how much of the error you correct each second; here 0.5.
- *setpoint* is the temperature you want; here 38 °C.
- *temperature you feel* is what reaches you: with no pipe, the setting itself; with a pipe, the setting from two
  seconds ago.

Starting at 30 °C, once a second, the same rule with and without a 2-second pipe:

| second | you feel, no pipe | you feel, 2-second pipe |
|---|---|---|
| 0 | 30 | 30 |
| 1 | 34 | 30 |
| 2 | 36 | 30 |
| 3 | 37 | 34 |
| 4 | 37.5 | 38 |
| 5 | 37.8 | 42 |
| 6 | 37.9 | 44 |
| 7 | 37.9 | 44 |
| 8 | 38.0 | 42 |
| 9 | 38.0 | 39 |
| 10 | 38.0 | 36 |

With no pipe it settles. With the pipe it climbs past 38 to 44 and swings back below, because every correction is made
on two-second-old news. The cure is a gentler share or a shorter pipe, and in a cascade the shorter pipe is a faster
inner loop: one that has nearly delivered what was asked for long before the outer loop's request has changed much.
Engineers usually make each inner loop several times faster than the loop around it. In murmur that comes from the
gains: a small tip is corrected in well under a tenth of a second, while the position layer takes the better part of
a second (arithmetic on the gains, not a measurement;
[control.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/control.rs#L41-L45),
[crates/sim/src/lib.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/sim/src/lib.rs#L346-L347)).

Separately, each layer has to run many times within its own response time: in murmur's simulator the position layer
runs 100 times a second and the layers inside it 1,000 times a second
([crates/sim/src/lib.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/sim/src/lib.rs#L427-L445)).
The plan for the real drone runs the innermost layer 1,000 to 8,000 times a second (the table in the
[first post](/blog/why-build-a-drone-swarm-from-scratch/)). Even the innermost loop has a pipe of its own: in the
simulator, each motor's push follows what it is asked for with a 20 ms lag: about two-thirds of the way there after
20 ms and nearly all of it after 60 ms, a PLACEHOLDER
([crates/sim/src/lib.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/sim/src/lib.rs#L35-L44), [L80-L86](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/sim/src/lib.rs#L80-L86)).
{% </math> %}

Here is the innermost loop, the rate loop, as a recipe and as murmur's code. Its I part stops adding up while the
motors are out of room.

{% <codetabs id="rate" rust_href="https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/control.rs#L177-L187"> %}
```text
each step (1,000 a second in the sim),
given the turning rate asked for
and the turning rate measured:

error = asked for − measured
if the motors weren't saturated
    last step:
  running total = running total
    + error × time step
  keep each part of the total
    inside its limit
speed-up wanted = P gain × error
  + I gain × running total
twist = speed-up wanted × inertia
```
<!-- rust -->
```rust
    pub fn update(&mut self, af: &Airframe, rate_cmd: V3, gyro: V3, dt: f32, saturated: bool) -> V3 {
        let e = rate_cmd - gyro;
        if !saturated {
            self.integ = self.integ + e * dt;
            self.integ.x = self.integ.x.clamp(-self.i_limit, self.i_limit);
            self.integ.y = self.integ.y.clamp(-self.i_limit, self.i_limit);
            self.integ.z = self.integ.z.clamp(-self.i_limit, self.i_limit);
        }
        let alpha = e.hadamard(self.kp) + self.integ.hadamard(self.ki);
        alpha.hadamard(af.inertia)
    }
```
{% </codetabs> %}

In the Rust, `rate_cmd` is the rate the attitude layer asked for and `gyro` the measured one (minus the estimator's
bias guess), so `e` is the error. `self.integ` is the running total, and `self.kp` and `self.ki` are the P and I gains,
one per direction of turning: 25, 25 and 12, and 20, 20 and 5, in the simulator
([crates/sim/src/lib.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/sim/src/lib.rs#L346-L347)). `hadamard` multiplies each direction by its own number, and
`af.inertia`, a PLACEHOLDER, turns "speed up the turning this much" into a twist. `saturated` is the mixer's report
from the step before.

## When the motors run out

Sometimes the shower tap is already turned all the way to hot and the water is still cold. Turning it "more" does
nothing, and if you're keeping a running total of how cold it has been, the total keeps growing, so when the boiler
catches up you're still turning towards hot, and get scalded. Engineers call that **wind-up**.

A drone's motors have a top push too, and none can push less than nothing. When the layers ask for more than the four
motors can give, the motors **saturate**. murmur's mixer then keeps the tipping and turning and gives way on the
overall push; if the tipping and turning alone are too much, it scales them down together
([mixer.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/mixer.rs#L20-L63)). Either way it reports that it was saturated, and the
rate loop stops adding to its running total until the motors have room again, so it doesn't wind up
([crates/sim/src/lib.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/sim/src/lib.rs#L440-L444)). The layers above limit what they ask for, too: the position
layer never asks for more than 0.52 rad of lean, about 30 degrees ([control.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/control.rs#L47)), and in the
simulator the attitude layer never asks for more than 12 rad/s of turning
([crates/sim/src/lib.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/sim/src/lib.rs#L346)).

A throw, with the drone tumbling and every layer asking for a lot at once, is the hardest test of that corner: it is
where the simulated throws found the mixer bug told in [the first results post](/blog/first-hover-and-first-throws/).

## Why murmur cares, and why now

Every experiment since the first hover leans on these loops. The estimator, the throw and the position estimator each
change what the controller is told, or the drone it flies, and measure the cost against the same controller. So the
controller had to come first, and pass first, in the most generous simulator there is. Handed the drone's true
position and attitude, it held a hover to 0.2 mm RMS (E1-sim) and caught 97.7% of 300 throws at a 150 ms motor-start
delay (E9-sim), both PASS in sim, ideal-state sim ([docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L9) and [L22](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L22); the
[first results post](/blog/first-hover-and-first-throws/)).

The next page on this path, [Practising in a simulator](@/learn/practising-in-a-simulator/index.md), is about the program all of these numbers come
from. The [glossary](@/learn/glossary.md) has this page's words in one place.
