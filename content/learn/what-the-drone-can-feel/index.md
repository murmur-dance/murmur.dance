+++
title = "What the drone can feel"
description = "The two sensors a small drone has to go on: a gyroscope that feels turning but not direction, and an accelerometer that feels pushes but not falling, and why a thrown drone loses its sense of up."
weight = 3
updated = 2026-12-05
+++

To keep its balance, the drone's computer needs to know, many times a second, how the drone is tipped and how fast it
is turning. It can't look out of a window. Moment to moment, what it feels of its own motion comes from one small
sensor chip, and that chip can feel two things: turning, and pushing. This page is about what those two feelings tell
the drone, and the ways each one can mislead it.

## The IMU: a sense of balance on a chip

Sit on a spinning chair with your eyes closed and have someone turn you. You can tell you're turning, and roughly how
fast. You can also tell which way is down, from the weight of your own body in the seat. Your inner ear and your body
together are doing what the drone's sensor chip does.

That chip is called an **IMU**, an inertial measurement unit. It holds two sensors:

- a **gyroscope**, or gyro, which measures how fast the drone is turning;
- an **accelerometer**, which measures how hard the drone is being pushed, and in which direction.

Each one measures along three directions at once: front-to-back, side-to-side and up-and-down. From moment to moment,
its balance rests on these two. Later pages add an outside reference, Lighthouse, that corrects its heading and, in
the newest filter, its tilt. It has no compass, so nothing on board can sense north
([estimator.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/core/src/estimator.rs#L8-L12)).

## The gyroscope: how fast, not which way

Walk across a room you know with your eyes closed. You can do it for a while: so many steps forward, a quarter turn,
a few more steps. You keep track by adding up each step and each turn. But every step is a little longer or shorter
than you think, every turn a little more or less, and those small mistakes add up too. After a minute you reach out
for the door and touch the wall.

A gyroscope is in the same position. It tells you how fast you are turning right now, never which way you are
pointing. To get the angle, the drone has to add up the turning: if it turned at this speed for this long, it has gone
round this far. murmur's simulator does that addition 1,000 times a second. It works well over short times. Over long
times, every small error in the readings is added in as well, and the angle slowly drifts away from the truth.

Angles in murmur's code are in **radians** (one radian is about 57 degrees; a full turn is about 6.28 radians), so a
gyro reading is in radians per second, written rad/s.

{% <math title="angle from turning rate"> %}
**Angle turned = turning rate × time**

- *turning rate* is what the gyro reads: how fast the drone is rotating, in degrees per second (or radians per
  second).
- *time* is how long it turned at that rate, in seconds.

Turn at 90 degrees per second for half a second and you have turned 90 × 0.5 = 45 degrees.

The turning rate changes all the time, so the drone does this in tiny steps. In murmur's simulator, every thousandth
of a second it takes the newest reading, multiplies by 0.001 s, and adds the result to its running total. A thousand
small additions make a second.

**Why it drifts.** Suppose the gyro reads a tiny bit too high, every time, even when nothing is turning. Call that
extra the *bias*. Each step adds bias × 0.001 s of turning that never happened, so after *t* seconds the angle is off
by **bias × t**. It grows for as long as the drone keeps adding.

murmur's own example: after a table calibration (below), the largest leftover bias in the simulator was 0.0056 rad/s.
Over a 30-second hold in the hand, with nothing to correct it, that adds up to 0.0056 × 30 = 0.17 rad, about 10
degrees. murmur's records use exactly that sum for how far the heading could drift during such a hold
([docs/EXPERIMENTS.md at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/docs/EXPERIMENTS.md?plain=1#L783),
sim, PLACEHOLDER IMU numbers).
{% </math> %}

Here is that addition as a recipe, and as the code that does it in murmur. The real code keeps the drone's whole
orientation in one bundle of four numbers called a **quaternion**, which handles all three directions of turning at
once and doesn't get confused when the drone is upside down. The idea is the same as the recipe: new orientation =
old orientation + turning × time.

{% <codetabs id="gyro" rust_href="https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/core/src/math.rs#L120-L130"> %}
```text
for each gyro reading
(1,000 a second in the sim):

  turning = reading − bias
  orientation = orientation
    + turning × time step
  tidy up the orientation
```
<!-- rust -->
```rust
    /// Advance by a body-frame angular velocity over `dt`.
    pub fn integrate(self, omega_body: V3, dt: f32) -> Quat {
        let dq = self.hamilton(Quat { w: 0.0, x: omega_body.x, y: omega_body.y, z: omega_body.z });
        Quat {
            w: self.w + 0.5 * dq.w * dt,
            x: self.x + 0.5 * dq.x * dt,
            y: self.y + 0.5 * dq.y * dt,
            z: self.z + 0.5 * dq.z * dt,
        }
        .normalized()
    }
```
{% </codetabs> %}

In the Rust, `omega_body` is the turning and `dt` is the time step. The `hamilton` line and the `0.5` are how
quaternions say "turning × time", and `.normalized()` is the tidy-up, which stops small rounding errors from building
up. The bias comes off before this is called: the attitude estimator passes in the gyro reading minus its bias
estimate, plus, when it trusts the accelerometer, a small nudge toward its "up"
([estimator.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/core/src/estimator.rs#L76-L91)).

## Noise and bias: two kinds of wrong

Picture two broken bathroom scales. The first jitters: stand on it and it says 70.4 kg, then 69.8, then 70.1. Each
reading is a little off, as often too high as too low. That is **noise**. The second is steady but reads 2 kg heavy,
every time. That is **bias**.

They need different fixes. Noise you can fight by averaging: weigh yourself ten times and the jitter mostly cancels.
Bias doesn't average away; ten readings that are all 2 kg heavy average to 2 kg heavy. You have to find out the offset
and subtract it.

A gyro has both. When the drone adds up its turning, the noise partly cancels itself as it goes, but the bias adds up
steadily, and that is what makes the angle drift. murmur's simulator gives its gyro both kinds, and every value is
a PLACEHOLDER until a real IMU is measured
([crates/sim/src/lib.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/sim/src/lib.rs#L180-L190)).

The bathroom-scale trick for bias works on a gyro too. When the drone sits still on a table, the true turning rate is
zero, so whatever the gyro reads is its bias. murmur's code averages one second of readings on the table, checks that
it wasn't tipped, moved or bumped during that second (a slow, steady turn on the spot gets past the check, which is
why the drone has to be set down), and subtracts the result from then on. In the simulator, that took a 0.2 rad/s bias down
to at most 0.0056 rad/s (experiment E9-sim-cal A, PASS in sim, IMU-model sim with PLACEHOLDER IMU numbers,
[docs/EXPERIMENTS.md at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/docs/EXPERIMENTS.md?plain=1#L29)).

## The accelerometer: it feels pushes, not motion

Stand on a bathroom scale in a lift. As the lift starts upwards, the scale reads more than your weight; as it slows at
the top, less. If the lift were falling freely (it won't be), the scale would read zero, because you and the scale
would be falling together and nothing would be pressing you into it. A scale doesn't measure gravity directly. It
measures how hard the floor is pushing up on you.

An accelerometer is a tiny scale that works in three directions. It measures the push on the drone from everything
except gravity: a table, a hand, the propellers, the air. Then:

- **At rest on a table**, the table pushes up exactly as hard as gravity pulls down, so the accelerometer reads one
  weight's worth of push, pointing up. That amount is called **1 g**. This is the useful case: at rest, the reading
  points straight up, so by comparing it with its own "up", the drone can tell how far it is tilted, and which way.
- **In free fall**, nothing pushes (apart from a little air), so the accelerometer reads about **zero**. There is no
  "up" in the reading at all.
- **Under thrust**, the propellers push along the drone's own "up", so the reading points along the drone's own up,
  however the drone is tilted.

{{ <figure dir={page.colocated_path} src="accel-rest-vs-fall.svg"
  alt="Two panels: a drone resting on a table with its accelerometer reading 1 g pointing up, and a drone in free fall with its accelerometer reading about zero"
  caption="On the table, the table's push makes the accelerometer read 1 g, pointing up: a sense of which way is up. In free fall nothing pushes, the reading is about zero, and that sense is gone."
  source="Diagram drawn for this page; not data." /> }}

{% <math title="what an accelerometer actually measures"> %}
**Reading = (all the pushes on the drone except gravity) ÷ mass**

- *pushes* are forces in newtons: the table under it, a hand, the propellers' thrust, the air.
- *mass* is the drone's mass in kilograms.
- the *reading* is in m/s² (meters per second, per second). 9.81 m/s² is called 1 g.

Three cases, for a drone of any mass *m*:

| where the drone is | pushes, apart from gravity | reading |
|---|---|---|
| resting on a table | the table, up, m × 9.81 N | 9.81 m/s² up: 1 g |
| falling freely | none | 0 |
| hovering | thrust, along the drone's up, m × 9.81 N | 1 g along the drone's up |

Another way to say the same thing: **reading = how the drone's motion is changing, minus gravity**. On the table the
motion isn't changing, so the reading is "minus gravity": 1 g, pointing up. In free fall the motion changes exactly as
gravity says, so the two cancel and the reading is zero.

murmur's simulator models its accelerometer exactly this way: about zero in free fall, and thrust ÷ mass along the
drone's own up under thrust, whatever the tilt
([crates/sim/src/lib.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/sim/src/lib.rs#L193-L200)).
{% </math> %}

## Why a thrown drone loses its sense of up

When the drone leaves the hand, it is in free fall, even if it's still flying upwards from the throw. Nothing pushes
it until the motors start. So for that stretch the accelerometer reads about zero, the drone has no sense of up from
it, and the only thing left is the gyro, adding up turning, with whatever error it brings. The tilt the drone believes
in when the motors start is the tilt the controller will act on. The second post,
[Controller and throw recovery: first hover and first throws](/blog/first-hover-and-first-throws/), throws the
simulated drone with perfect information about its tilt; its "What's next" asks what losing that information will
cost.

The third case in the list is the sneaky one. A drone that is tilted and pushing with its motors at about one weight
gets a reading of 1 g, which looks exactly like a drone sitting level on a table, except that it points along the
drone's tilted up, not the room's. murmur's attitude estimator only believes the accelerometer's "up" when the reading
is within 15% of 1 g, which shuts out free fall and hard pushing
([estimator.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/core/src/estimator.rs#L33-L38)).
The code's own notes say what that check can't catch: a tilted drone pushing at about 1 g. That case turned out to
matter in throws, and the blog follows it.

## Heading: the thing neither sensor can feel

Gravity points down whichever way the nose points. So the accelerometer can say how the drone is tipped, but never
which way it's facing. Without a compass, heading comes from the gyro alone, adding up, with nothing on board to correct its
drift (the same estimator notes, [estimator.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/core/src/estimator.rs#L12)).
That is why murmur needs a heading reference from outside the drone;
[Which way is up](@/learn/which-way-is-up/index.md#heading-nothing-on-board-can-fix-it) covers the one it uses.

## Why murmur cares, and why now

The first simulated flights handed the controller the drone's true tilt, perfect information read straight out of
the simulation. A real drone never gets that. It gets a gyro that drifts and an accelerometer that goes silent at the
exact moment a throw needs it most. So once the controller had passed with perfect information, the next step was to
make it fly on what these two sensors can tell it, and measure what that costs.

The drone's way of combining them is an **attitude estimator**: trust the gyro from moment to moment, and gently pull
the answer towards the accelerometer's "up" whenever that "up" can be believed. Later, an outside reference, Lighthouse, corrects the heading and, in the newest
version, the tilt as well. The next page,
[Which way is up](@/learn/which-way-is-up/index.md), takes that apart. The [glossary](@/learn/glossary.md) has the terms from this page in one place.
