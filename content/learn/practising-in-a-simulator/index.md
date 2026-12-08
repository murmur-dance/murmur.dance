+++
title = "Practising in a simulator"
description = "How a simulator works out a flight one small step at a time, how it fakes the drone's senses, why murmur takes its help away one piece at a time, and what a simulator can't tell you."
weight = 6
updated = 2026-12-07
+++

Every result on this site so far came from a program, not a drone. That program is murmur's simulator: it pretends to
be the drone and the room, and murmur's own code tries to fly the pretend drone. This page is about how a simulator
works, why murmur practises in one first, and what it can and can't tell you.

## A rehearsal before the show

A play rehearses for weeks before opening night: first reading lines around a table, then on a bare stage, then in
costume under the lights. Each rehearsal takes away something the actors were leaning on, the script in hand or the
prompter in the wings, so the problems show up one at a time, while a mistake still costs nothing. And even the dress
rehearsal isn't the show. The audience laughs in the wrong places, and a door that opened every night sticks.

A **simulator** is a program that works out what would happen, so you can rehearse. Pilots train in flight simulators
before they fly a new plane. murmur's simulator works out how a small drone would move, given the pushes from its four
motors, and lets murmur's code try to fly it. A crash there costs a rerun.

## One small step at a time

Walk across a room looking at your feet. You know where you are and how fast you're going, so you can say where
you'll be one step from now. Take that step, look again, and say it again.

A simulator moves the world forward the same way. It keeps track of where the drone is, how fast it's moving, how it's
tipped and how fast it's turning, and the pushes on it: its four motors, gravity and the air. From those it works out
where everything will be a short moment later, then does it again. Each moment is a **time step**, and murmur's is
1 ms: a thousand steps for every second of flight
([crates/sim/src/lib.rs at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/sim/src/lib.rs#L345)).
Here is the end of one step, the part that moves the drone:

{% <codetabs id="step" rust_href="https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/sim/src/lib.rs#L98-L109"> %}
```text
each step (1,000 a second):

turning += change in turning × step
turn the drone by turning × step
total push = the motors' push,
  along the drone's own up
acceleration = (push + any shove)
  ÷ mass − gravity − drag × speed
speed += acceleration × step
position += speed × step
if it is below the floor:
  put it back on the floor
  if it is still moving down:
    stop it moving down
```
<!-- rust -->
```rust
    s.w = s.w + wd * dt;
    s.q = s.q.integrate(s.w, dt);
    let thrust_w = s.q.rotate(V3::new(0.0, 0.0, f));
    let acc = (thrust_w + dist) * (1.0 / qp.af.mass) + V3::new(0.0, 0.0, -GRAVITY) - s.v * qp.drag;
    s.v = s.v + acc * dt;
    s.p = s.p + s.v * dt;
    if s.p.z < 0.0 {
        s.p.z = 0.0;
        if s.v.z < 0.0 {
            s.v.z = 0.0;
        }
    }
```
{% </codetabs> %}

In the Rust, `dt` is the step, `s.w` the turning, `s.q` the drone's attitude, `f` the motors' total push, `dist` any
shove from outside, `s.v` the speed, `s.p` the position and `s.p.z` its height.

Just above those lines, each motor's push moves towards what it was asked for over about 20 ms, the way a real motor
has to spin up ([crates/sim/src/lib.rs at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/sim/src/lib.rs#L34-L46) and
[L83-L92](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/sim/src/lib.rs#L83-L92)).
The floor is only a floor: the simulator doesn't work out the bump of landing, so in a throw, touching it counts as a
crash ([crates/sim/src/lib.rs at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/sim/src/lib.rs#L196-L198);
[docs/EXPERIMENTS.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/docs/EXPERIMENTS.md?plain=1#L66-L67)).

{% <math title="one step forward"> %}
**new position = old position + speed × step**

- *position* is where something is, in metres.
- *speed* is how fast it's going, in metres per second.
- *step* is how much time each step covers, in seconds.

A cyclist rolling at a steady 5 m/s, worked out in steps of 1 second:

| step | position |
|---|---|
| start | 0 m |
| 1 | 0 + 5 × 1 = 5 m |
| 2 | 5 + 5 × 1 = 10 m |
| 3 | 10 + 5 × 1 = 15 m |

While the speed is steady, any step size gets the same answer. When it changes, a 1 second step pretends the speed
held for the whole second, and the answer drifts. Smaller steps follow the change more closely. Speed is moved forward
the same way, from the acceleration. murmur's step is 0.001 s
([crates/sim/src/lib.rs at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/sim/src/lib.rs#L345)),
so anything moving at 1 m/s moves 1 m/s × 0.001 s = 1 mm per step.
{% </math> %}

## Made-up senses

The real drone never gets told where it is. All it has are its sensors, as on
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md). The simulator knows the truth, so it makes up
sensor readings from it, and then spoils them on purpose. The simulated gyro reads the true turning, plus a bias, plus
noise ([crates/sim/src/lib.rs at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/sim/src/lib.rs#L402)).
In the throw experiments that noise is 0.05 rad/s, and the accelerometer's 0.05 m/s², both PLACEHOLDER
([docs/EXPERIMENTS.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/docs/EXPERIMENTS.md?plain=1#L79-L82)).
The Lighthouse sweeps that tell the drone its position are made up the same way, from where the drone truly is, with
noise added ([L1413-L1429](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/docs/EXPERIMENTS.md?plain=1#L1413-L1429)).

The noise is random, but it's a random that can be repeated. Shuffle a deck of cards and write down the order, and
someone else can deal exactly the same game. A simulator's random numbers come from a recipe that turns one starting
number, the **seed**, into a long list of numbers that look random and are the same every time from that seed. The
throw experiments draw 300 throws from seed 42, so every rerun, and every new version of the code, faces the same 300
throws. When the throws first had to work out their own attitude, the same run also replayed the earlier
experiment as a check: if that hadn't come out exactly the same, the whole run would have been thrown away
([docs/EXPERIMENTS.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/docs/EXPERIMENTS.md?plain=1#L64-L68)).

## Taking the help away

A child learns to ride a bike with stabilisers, then with someone holding the saddle, then alone. A simulator can do
that for a drone, because it can hand murmur's code things no real drone ever gets.

{{ <figure dir={page.colocated_path} src="sim-loop.svg"
  alt="Two boxes, the simulated world above and murmur's code below. Made-up sensor readings with noise go down from the world to the code, and some or all of the truth can go down too, depending on the sim; motor commands go back up"
  caption="The simulated world makes up the sensor readings (blue) and can hand over some or all of the truth as well (aqua, dashed): how much is what each domain label says. murmur's code sends motor commands back (orange)."
  source="Diagram drawn for this page; not data." /> }}

- **ideal-state sim**: murmur's code is handed the drone's true position, speed and attitude. Only its turning comes
  through a noisy, made-up gyro.
- **estimated-attitude, ideal-position sim**: it is still handed the position and speed, but works out its attitude
  for itself.
- **estimated-state sim**: it is handed nothing, and works out its position, speed and attitude.

The first tests the controller, not the estimators
([crates/sim/src/lib.rs at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/sim/src/lib.rs#L217-L218)).
Each one after it takes one piece of help away
([docs/EXPERIMENTS.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/docs/EXPERIMENTS.md?plain=1#L61-L62),
[L2454](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/docs/EXPERIMENTS.md?plain=1#L2454)),
so when results get worse, it's clear which piece was holding them up. (Some estimated-state results measure only the
estimate, while the controller still flies on the true position and speed, with its attitude estimated; those
results say so.) These are the **domain labels** on
every result,
and [Start here](@/learn/start-here/index.md#how-to-read-a-post) lists them all, with bench and flight, the two that
aren't simulated.

## Every guess labelled

The simulated drone is a drone on paper, like a recipe written in pencil before anyone has cooked it. It weighs 45 g,
its motors can push about 2.5 times its weight, and they take about 20 ms to catch up with what they're asked for. "None measured," says the record
([docs/EXPERIMENTS.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/docs/EXPERIMENTS.md?plain=1#L52-L54)).
The simulated hand that throws it is a guess too
([crates/sim/src/lib.rs at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/sim/src/lib.rs#L529)).
murmur's rule is that any simulator or airframe number not measured on hardware is marked PLACEHOLDER, in the code
and in the report, until a measurement replaces it
([CLAUDE.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/CLAUDE.md?plain=1#L35-L36)).

## What a simulator can't tell you

A simulator only knows what it was told. murmur's leaves out, among other things, the delay in the electronics that
drive the motors ([BUILDLOG.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/BUILDLOG.md?plain=1#L47-L49)),
the shaking the motors pass to the sensors
([docs/EXPERIMENTS.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/docs/EXPERIMENTS.md?plain=1#L81-L82)),
and Lighthouse light bouncing off walls or blocked by the drone's own frame
([L1429](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/docs/EXPERIMENTS.md?plain=1#L1429)).
Its battery never runs low by itself: a low battery happens only when a test or an experiment switches one on, to
check that the drone lands ([crates/sim/src/guard.rs at 13ff5da](https://github.com/murmur-dance/murmur/blob/13ff5daaaf87929f5e591a7cd8d5a1afc1019ad9/crates/sim/src/guard.rs#L1-L21)).
And a gain that works on the drone on paper works on that drone: if the real one is heavier, it was tuned for a
different drone.

So a sim number never stands in for a hardware number
([CLAUDE.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/CLAUDE.md?plain=1#L23-L24)),
and every post ends with what it does not show. The project's front page says it plainly: the results "say nothing
about flight, or about real throws," until the hover and throw experiments run on hardware
([README.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/README.md?plain=1#L46-L47)).

## The same code in three places

murmur's flying code is written so that it doesn't depend on which computer it runs on. The idea is that "the exact
same code runs in the simulator ... and on the flight MCU", the drone's own small computer
([crates/core/src/lib.rs at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/core/src/lib.rs#L1-L6)).
On every change, the automatic checks build it for the kind of chip a drone carries
([.github/workflows/ci.yml at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/.github/workflows/ci.yml#L19-L20)).
That shows it builds there, not that it flies: the program that will run it on a real drone isn't written yet.

The third place is your browser. The [Try it](@/learn/holding-still/index.md#try-it) box on Holding still runs the same
simulator, built as **WebAssembly**, a kind of program web browsers can run. The checks fly six test cases in both builds
and compare them after every step, and every number must match exactly
([crates/wasm/README.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/wasm/README.md?plain=1#L89-L97)).
That proves the two builds agree. As the same file says, it "does not make the simulator right about a real drone"
([L111-L115](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/crates/wasm/README.md?plain=1#L111-L115)).

## Why murmur cares, and why now

Practising first is a safety rule, not only a convenience: murmur's rules say no code that arms motors or flies
hardware unless Scott is present and has asked, and the throw, arming and failsafe logic is tried in the simulator first
([CLAUDE.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/CLAUDE.md?plain=1#L37-L38)).
It's also why the project went in the order it did: the controller first, with every piece of help, then the
estimators, taking that help away.

The next step is to start replacing the pencil. The first bench measurements are planned on a ready-made reference
drone, and each number will take the place of a PLACEHOLDER, labelled as a stand-in until murmur's own parts are
measured ([docs/EXPERIMENTS.md at 919fc8c](https://github.com/murmur-dance/murmur/blob/919fc8ce0550dac621e6bb5971e1aaab1f9d3243/docs/EXPERIMENTS.md?plain=1#L2629-L2633)).
That will be the page Measuring the real thing.

The next page on this path, [The throw](@/learn/the-throw/index.md), is about what has to happen between letting go
of the drone and its hovering. The [glossary](@/learn/glossary.md) has this page's words in one place.
