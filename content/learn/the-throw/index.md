+++
title = "The throw"
description = "How a drone thrown from the hand catches itself: why every millisecond before the motors start costs height, how it can tell it has been let go, and what the simulated throws can't say about real hands."
weight = 7
updated = 2026-12-08
+++

murmur's drones are meant to be launched from the hand: thrown into the air, tumbling, with their motors off, and left
to catch themselves. ([Start here](@/learn/start-here/index.md#why-indoors-and-why-thrown) says why.) This page is
about what has to happen between letting go and hovering, why it's a race against the floor, and how the drone knows
the race has started.

## Let go, then catch yourself

Toss a set of keys to a friend who isn't looking. If they turn around quickly, they catch the keys at chest height. If
they're slow, they catch them at their knees, or not at all. Nothing about the catch itself changed; only the time
before it started.

A thrown drone is in the same spot. It leaves the hand turned any which way, spinning and moving, with its motors
off. Gravity starts pulling it down at once. Before it can do anything about that, it has to notice it was let go,
start its motors and get them up to speed. Then it has to turn itself upright, stop falling and climb back to where it
should hover.

{{ <figure dir={page.colocated_path} src="throw-timeline.svg"
  alt="Four boxes in a column, joined by arrows: in the hand; let go, motors off, falling and noticing; motors on, spinning up and turning upright; caught, climbing back to its hover height. An orange bracket beside the second box marks the arm delay"
  caption="A throw in four parts. The **arm delay** (orange) is the time from letting go to the motors starting: all of it is spent falling."
  source="Diagram drawn for this page; not data." /> }}

murmur's simulated throws release the drone 2.0 m up, turned at random, spinning at up to 8 rad/s and moving at up to
3 m/s, and ask it to hover at 1.5 m. A throw succeeds if the drone never touches the floor and, over its last 2 seconds,
stays close to where it should be: its root-mean-square distance, an average that counts big misses more
([glossary](@/learn/glossary.md)), is under 10 cm
([docs/EXPERIMENTS.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L24)
and [L65-L69](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L65-L69)).

## Every millisecond is height

The first simulated throws didn't try to notice anything: the motors simply started a fixed time after release, the
**arm delay**, standing in for the noticing and the spin-up together. The same 300 throws were flown at five delays,
in ideal-state sim, where the controller is handed the truth
([BUILDLOG.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/BUILDLOG.md?plain=1#L35-L41)):

| arm delay | throws recovered | median height lost |
|---|---|---|
| 50 ms | 99.7% | 0.57 m |
| 100 ms | 99.3% | 0.67 m |
| 150 ms | 97.7% | 0.83 m |
| 200 ms | 94.3% | 1.05 m |
| 300 ms | 67.0% | 1.65 m |

"The budget is time," the build log says: every 50 ms of delay costs roughly 0.15-0.25 m of median altitude, and the design
target is to notice, arm and spin up in under 150 ms
([L43-L45](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/BUILDLOG.md?plain=1#L43-L45)).
The line these throws had to clear was 95% recovered at every delay up to 150 ms. They cleared it: PASS in sim
([docs/EXPERIMENTS.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L24)).

### Try it

Here is murmur's own simulator running in your browser
([crates/wasm at 1cd3fcc](https://github.com/murmur-dance/murmur/blob/1cd3fccbf150ef1a674f14f5d64ede01c8bd2b74/crates/wasm/README.md)):
the same throws, one at a time, with the arm delay on a slider. Press Start and watch how far the line falls before
the motors catch it. Then try a preset or drag the arm delay: the throw starts again from the moment it's let go, so
you can fly the same throw at a short delay and a long one. Next throw picks another of the 300. The box under the
readout says whether each throw recovered, by the rule above.

{{ <sim id="throw-arm-delay" scenario="throw" fallback="The table above has the record's results for the same 300 throws at five arm delays." /> }}

{% <math title="how far something falls in a moment"> %}
**distance fallen = ½ × g × time²**

- *distance fallen* is in metres, for something that starts with no up or down speed.
- *g* is the pull of gravity, 9.81 m/s².
- *time* is how long it has been falling, in seconds; *time²* is that time multiplied by itself.

A phone slipping off a table for half a second: ½ × 9.81 × 0.5 × 0.5 = 1.23 m, more than the height of the table.

For the arm delays above: at 150 ms, ½ × 9.81 × 0.15 × 0.15 = 0.11 m; at 300 ms, ½ × 9.81 × 0.3 × 0.3 = 0.44 m. Double
the time, four times the fall. The height lost in the table is bigger than this, because a thrown drone may already be
moving down, and once the motors start, it still has to turn upright before they can push it back up.
{% </math> %}

## Knowing you've been let go

Sit at the front of a roller coaster as it goes over the top of a hill, and for a moment you feel weightless. A
falling drone feels the same thing. Its accelerometer, the sensor that feels pushes, reads about zero in free fall,
because nothing but gravity is acting on it
([What the drone can feel](@/learn/what-the-drone-can-feel/index.md#the-accelerometer-it-feels-pushes-not-motion)). In the hand, it feels the hand holding it up.

So murmur's first **release detector** waits for that weightless feeling to last: an accelerometer reading below 0.3 g
for 100 readings in a row, a tenth of a second, while the drone is being held. Both numbers are PLACEHOLDER
([crates/core/src/detect.rs at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/crates/core/src/detect.rs#L1-L23)).

{% <codetabs id="detect" rust_href="https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/crates/core/src/detect.rs#L37-L50"> %}
```text
for each accelerometer reading:
  if it already fired:
    say "let go"
  if held and the reading is
      below the threshold:
    count one more in a row
  otherwise:
    start the count again at 0
  if the count reaches 100:
    fire, and stay fired
  say whether it has fired
```
<!-- rust -->
```rust
    pub fn update(&mut self, armed: bool, accel: V3) -> bool {
        if self.fired {
            return true;
        }
        if armed && accel.norm() < self.p.max_accel {
            self.run += 1;
        } else {
            self.run = 0;
        }
        if self.run >= self.p.samples {
            self.fired = true;
        }
        self.fired
    }
```
{% </codetabs> %}

In the Rust, `armed` means the drone is being held and ready, `accel.norm()` is the size of the accelerometer reading,
`self.p.max_accel` the threshold, `self.run` the count in a row, and `self.p.samples` the 100.

With a made-up hand throwing the drone thousands of times, it noticed every release within 100 ms, inside a 125 ms
budget. But it also fired 30 times in 8,100 tries where the hand never let go, and 44 times too early in 14,400
throws. That part of the test failed: FAIL in IMU-model sim, where the detector is fed made-up readings and nothing
flies, with a PLACEHOLDER hand model
([docs/EXPERIMENTS.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L39)).
The reason is in the code's own notes: it "cannot tell free fall from a hand that accelerates the drone downward at
about 1 g: no accelerometer-magnitude test can"
([detect.rs at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/crates/core/src/detect.rs#L4-L7)).
A hand swinging down fast feels like letting go.

The second detector adds the gyro, the sensor that feels turning. Once nothing touches it, a drone tumbles in a way
the laws of motion fix exactly; a hand that changes how it turns shows up as a break from that. With the same made-up
hand, it made no false or early fires. That rests on the made-up hand turning the drone while it pushes it, and a hand
that pushes down without turning it still fools both
([docs/EXPERIMENTS.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L40);
[README.md](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/README.md?plain=1#L40-L42)).
A third version, which copes with not knowing exactly how the drone's weight is spread out, decides when to start the
motors in the throws that test the heading fix and the drone's unmeasured numbers. The newest throws, which test the
position estimate, go back to fixed arm delays
([docs/EXPERIMENTS.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L41-L42), [L2284](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L2284), [L2788](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L2788),
[L3276](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L3276)).

## Turning upright

Once the motors start, the drone is flown by the same loops inside loops as a hover
([Holding still](@/learn/holding-still/index.md#loops-inside-loops)). Two things are different.

Normally, murmur's safety rules cut the motors if the drone is flipped over, because a drone upside down in normal
flight has crashed, and make it land if it tips too far. A thrown drone is upside down on purpose. So from the moment
it's let go until two seconds after the motors start, neither tilt rule applies, and the drone is left to turn itself
over. The other checks still apply: the kill switch still cuts the motors, and if commands stop arriving, the battery
runs low or the drone leaves the space it's allowed in, it lands
([crates/core/src/failsafe.rs at 13ff5da](https://github.com/murmur-dance/murmur/blob/13ff5daaaf87929f5e591a7cd8d5a1afc1019ad9/crates/core/src/failsafe.rs#L45-L59);
[BUILDLOG.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/BUILDLOG.md?plain=1#L45-L46)).

And the throw asks for everything at once. The very first simulated throws crashed the program, in the mixer that
shares the push out among the four motors, "found only because the Monte Carlo drove the mixer to its limits; the
hover tests never did"
([BUILDLOG.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/BUILDLOG.md?plain=1#L30-L32)).

## What the simulated throws can't say

Every hand in these throws is made up. "Every hand parameter is a guess," says the record, and the results "say
nothing about how often a real wind-up exceeds" 0.2 rad, the line on how wrong the drone's sense of which way is up
may be at the moment it is let go ([L480-L482](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L480-L482))
([docs/EXPERIMENTS.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L543-L544)).
The drone is a guess too, and the throw is sensitive to some of the guesses. In a test that changed one unmeasured
number at a time and kept the firmware fixed, a motor that takes 100 ms or more to start from a stop broke the throw
line, and a drone 1.3 times heavier than the firmware assumes recovered in 0 of 300 throws in every condition: most
didn't crash, but ended up hovering short of where they should be (estimated-attitude, ideal-position sim, PLACEHOLDER
airframe; [docs/EXPERIMENTS.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L1874-L1882),
[L2196-L2206](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L2196-L2206)).

## Why murmur cares, and why now

The throw is the launch murmur is built around, and it's the hardest thing the drone does: every part of it, the
sensors, the estimate of which way is up, the controller and the mixer, is pushed to its limit in the first half
second. That's why so much of the work so far has been about the throw, and why it's the first thing the real
measurements will check. The bench plan includes throwing a ready-made reference drone, motors off, into a net 30
times and logging what its sensors feel, so the made-up hand can be compared with a real one
([docs/EXPERIMENTS.md at 95795fa](https://github.com/murmur-dance/murmur/blob/95795fa4061b627b563ee2470ee826bf79ecac0e/docs/EXPERIMENTS.md?plain=1#L2707-L2712)).

The next page on this path, Where am I?, is still to come: it is about how the drone works out where it is in the
room. Until then, the [glossary](@/learn/glossary.md) has this page's words in one place.
