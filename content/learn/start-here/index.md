+++
title = "Start here"
description = "What murmur is, what the drones are for, how this site is organised, and how to read the labels in a post."
authors = ["Scott Friedman"]
weight = 1
updated = 2026-12-05
+++

murmur is my attempt to build small indoor drones that know where they are, sense each other and the room, and work
together. I'm building them from off-the-shelf parts and 3D-printed frames, with a flight controller (the program
that keeps a drone in the air) that I write from scratch, mostly because I want to understand every layer. This page
explains what that means, how the site is laid out, and how to read the labels you'll see on every result.

## What the drones are for

The drones should:

- fly lit-up shows;
- coordinate as an autonomous swarm;
- dance with a person in real time;
- launch from a hand throw and recover into formation;
- stack away compactly;
- stay as quiet as I can make them, with propellers I design myself.

Each of those turns into an experiment with a number attached. None of them is done. The
[first post](/blog/why-build-a-drone-swarm-from-scratch/) says why I'm doing this at all; this page is about how to
follow along.

## Why indoors, and why thrown

Indoors, because the things I want them to do happen in a room: a show in a hall, a dance on a stage, a swarm you can
stand next to. That means small, light and quiet. It also means no GPS. Satellite positioning barely works under a
roof, so a drone indoors has to work out where it is from things in the room. murmur will try four different ways of
doing that and measure each one.

Thrown, because a hand throw is the launch I want for a show or a dance: no launch pad, no runway, a drone comes off
the stack, out of a hand and into place. It's also the hardest thing I can ask of the flight controller. The drone
leaves my hand spinning, at any angle, falling, and it has to sort itself out before it reaches the floor. A controller
that can do that has the ordinary case covered, and a lot of what's been built so far exists because of the throw.

{{ <illustration dir={page.colocated_path} src="hand-release.webp"
  alt="A cartoon hand, palm up, has just tossed a small four-propeller drone upward and forward in a living room; a dotted arc traces its path and the propellers are spinning."
  caption="The launch murmur is built for: out of a hand and into the air, with the flight controller sorting itself out on the way." /> }}

## Why everything so far is in a simulator

As I write this, no murmur hardware has flown. Every result on the site comes from a simulator: a program that
pretends to be the drone and the room, using the laws of motion, and runs the same control code that will run on the
real drone's computer.

That order is on purpose. A simulator lets me throw a drone three hundred times, try a fix, and throw it three hundred
more, without breaking anything or anyone. It also lets me hand the controller perfect information first and then take
that away one piece at a time, so each problem shows up on its own. The cost is that a simulator
only knows what I told it. Where I had to guess, the guess is labelled, and the real drone gets the final say.

## How the site is organised

The links at the top of every page:

- **Learn** is this path: background, one idea per page, in order. Pages are updated in place when the project
  changes.
- **Blog** is the story, one post per question, told in the order it happened, including the parts that went wrong.
  Posts are written for readers who know the basics, which is what Learn is for. Each post starts with a box pointing
  to the Learn pages it leans on.
- **Experiments** is the full list of what I'm trying to measure, the line each result has to clear, and where each
  one stands. It's generated from the project's records every time the site is built, so it follows them.
- **Build log** is the dated engineering diary, also generated. It's terse and complete; the blog is the edited
  version.
- **Source** is the code itself, on GitHub. Everything above points into it.

## How to read a post

Posts are dense with labels, and every one of them is doing a job. Here is what they mean.

**A pass line** is the result an experiment has to reach to count, written down before the experiment runs. "At least
95% of 300 simulated throws recover" is a pass line. Writing it first is the point: if I wrote it afterwards, I could
always draw it just below whatever I got. Posts sometimes call the written-down plan a *registration*, and a guess
about the outcome made before the run a *registered prediction*.

**PASS in sim** means the result met its pass line, in the simulator, and nothing more. It is a reason to build the
hardware, not a claim that the hardware works. FAIL means it missed, and the miss stays in the record. For example,
throw recovery in the ideal simulator (experiment E9-sim) needed at least 95% at every motor-start delay up to 150 ms,
and got 97.7% at 150 ms: PASS in sim.

**Experiment names** like E9-sim are rows on the Experiments page. E9 is the hand-throw experiment on a real drone;
E9-sim is its simulator version; longer names like E9-sim-est are later variations of it.

**The domain label** says how much of the world was faked. You'll see these:

- *ideal-state sim*: the controller is handed the drone's true position, speed and attitude; only its turning rate
  comes through a simulated, noisy gyro. No real drone ever has that much. It tests the controller and nothing else.
- *estimated-attitude, ideal-position sim*: the drone works out its own tilt from simulated sensors, but is still
  handed its position.
- *estimated-state sim*: it works out both, from simulated sensors.
- *IMU-model sim*: only the drone's sensors are simulated, to test something that reads them (a calibration on the
  table, say) without flying.
- *bench*: real hardware, measured on a table.
- *flight*: a real drone in the air.

A sim number never stands in for a bench or flight number. When a post says what it does not show, that's where it
draws the line.

**PLACEHOLDER** marks a number I had to guess because nothing has been measured yet. The simulated drone weighs 45 g
because I wrote 45 g down, not because I weighed one
([`QuadParams::micro45()`, crates/sim/src/lib.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/sim/src/lib.rs#L32-L44)).
Every result that rests on a PLACEHOLDER says so, and each one is waiting for a scale, a test stand or a real flight
to replace it.

**A linked commit** is a short code like 7f7d041 next to a number. A commit is a saved snapshot of the project's code,
named by a long string of letters and digits; posts show the first seven. The link opens the code exactly as it was
when the number was produced, even after the code has moved on, so anyone can check where a number came from and run
it again.

## Who does the work

The engineering and the writing, this page included, are done by Claude Code sessions (an AI coding assistant)
working under my direction. I decide what the project is for, what gets built, what gets published, and when
anything counts as done; the sessions do the work, record it and report back. A later page, How we work, goes through
that in detail.

## Where to go next

Next on this path is [How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md): why a drone needs four
propellers and a computer correcting it many times a second. Then [What the drone can feel](@/learn/what-the-drone-can-feel/index.md),
about the sensors it has to work with; [Which way is up](@/learn/which-way-is-up/index.md), about how it turns them
into a sense of up; and [Holding still](@/learn/holding-still/index.md), about how it pushes back when it drifts. If a
word stops you, the [glossary](@/learn/glossary.md) has a short
definition and a pointer to the page that explains it.

If you'd rather jump in, the first results are in
[Controller and throw recovery: first hover and first throws](/blog/first-hover-and-first-throws/).
