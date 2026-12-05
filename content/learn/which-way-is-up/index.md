+++
title = "Which way is up"
description = "How the drone blends a gyro that drifts with an accelerometer that is noisy and goes blind in free fall into one good guess of its tilt, why its heading needs help from outside, and what a throw does to the guess."
weight = 4
updated = 2026-12-05
+++

The drone's computer has to know, every thousandth of a second, which way is up. The
[last page](@/learn/what-the-drone-can-feel/index.md) left it with two sensors, each wrong in its own way: a gyroscope
that is smooth and quick but slowly drifts, and an accelerometer that never drifts but jitters, is fooled by every
push, and goes blind in free fall. This page is about how the drone blends the two into one good guess, and what a
throw does to that guess.

## Counting steps, and peeking

Go back to the walk across a familiar room with your eyes closed, counting steps and turns until the small mistakes
have you touching the wall instead of the door. Now suppose you may open your eyes now and then, but only through
badly smeared glasses: each glance shows roughly where the door is, give or take a step.

Believe every glance completely and your idea of where you are jumps about with every smear. Never glance and you
drift. What works is in between: keep counting, and after each glance shift your guess a little of the way towards
what you saw. One smeared glance can't pull you far, but if your counting has drifted, every glance pulls the same way,
and the drift is taken back out.

The drone's sense of up works the same way. Its running guess of how it is oriented, its **attitude estimate**, is
carried along by the gyro, which is the step-counting. The accelerometer is the smeared glance. A part of a program
that keeps a running guess like this is an **estimator**, and this way of blending a quick sensor that drifts with a
jittery one that doesn't is called a **complementary filter**.

{{ <figure dir={page.colocated_path} src="three-guesses.svg"
  alt="Three sketched lines over time for a drone held at a steady tilt: the gyro-only guess drifts away smoothly, the accelerometer-only guess jitters around the truth, and the blend stays smooth and close"
  caption="Illustrative, not data. Held at a steady tilt, the gyro alone drifts and the accelerometer alone jitters. Nudging the gyro's guess a little towards the accelerometer each step keeps the smoothness of one and the honesty of the other."
  source="Diagram drawn for this page; not data." /> }}

## murmur's estimator

murmur's is a standard design of this kind, known as a **Mahony filter**. In the simulator it runs 1,000 times a
second, and each time it does three things
([estimator.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L76-L91)):

1. It turns the estimate by what the gyro says, minus its guess of the gyro's bias (the steady error from the
   [last page](@/learn/what-the-drone-can-feel/index.md#noise-and-bias-two-kinds-of-wrong)). That's the step-counting.
2. If it can believe the accelerometer (the next section says when), it compares the accelerometer's "up" with the
   "up" the estimate predicts, and adds a small extra turn that closes part of the gap. That's the nudge.
3. It uses the same gap to learn the bias. If the nudge keeps pushing the same way, the gyro must be reading wrong
   that way, so the bias guess moves a little.

The nudge's strength is one number in the code, 2.0 per second, and the bias learning's is another, 1.0
([estimator.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L21-L38)). At 1,000 steps a second, each step closes about 0.2% of a small gap: too
little for one jittery reading to matter. The nudge alone can't remove a steady drift; it would only hold the estimate
a little off. The bias learning takes the drift out, and the two together set the code's "1 s time constant".

{% <math title="the nudge"> %}
**new estimate = old estimate + gyro step + share × gap**

- *old estimate* is how the drone thought it was oriented a moment ago.
- *gyro step* is the turn the gyro reports since then: turning rate × time step, as on the last page.
- *gap* is the angle between the accelerometer's "up" and the "up" the old estimate predicts, in degrees or radians.
- *share* is the fraction of the gap closed in one step: the nudge strength × the time step. It has no unit.

An everyday example. Your guess is 10 degrees off, nothing is turning (so the gyro step is zero), and the readings
you check it against are right on average. With a share of 0.1, each check closes a tenth of what's left: 10, 9, 8.1,
7.3 and so on. After 10 checks the guess is 3.5 degrees off, after 20 checks 1.2. And one reading that is 5 degrees
wrong moves the guess by only 0.1 × 5 = 0.5 degrees.

murmur's numbers: the nudge strength is 2.0 per second and the simulator's time step is 0.001 s, so the share is
2.0 × 0.001 = 0.002, or 0.2% per step. Leaving the bias learning out, one second of steps (1,000 of them) shrinks a
steady gap to 0.998 multiplied by itself 1,000 times, about 0.14 of where it started
([estimator.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L33-L38)).
For gaps of a few degrees the code's gap is the angle itself, near enough; for bigger ones it grows more slowly than
the angle. That is the nudge alone. With the bias learning in, the gap closes in about a second and then swings a
little past before settling.
{% </math> %}

Here is that update as a recipe, and as murmur's code.

{% <codetabs id="mahony" rust_href="https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L76-L91"> %}
```text
each step (1,000 a second in the sim):

use the accelerometer only if allowed
  and it reads more than nothing
turning = gyro − bias guess
if using the accelerometer:
  measured up = the reading, scaled
    to length 1
  predicted up = "up", where the
    estimate says it is
  gap = turn that carries predicted
    up towards measured up
  bias guess = bias guess
    − gap × bias share × time step
  keep each part of the bias guess
    inside its limit
  turning = gyro − bias guess
    + gap × nudge strength
estimate = estimate
  + turning × time step, tidied up
report whether it used the accelerometer
```
<!-- rust -->
```rust
    pub fn update_with(&mut self, gyro: V3, accel: V3, dt: f32, use_accel: bool) -> bool {
        let used = use_accel && accel.norm() > 0.0;
        let mut w = gyro - self.bias;
        if used {
            let a = accel * (1.0 / accel.norm());
            let up_est = self.q.rotate_inv(V3::new(0.0, 0.0, 1.0));
            // Rotation that carries the estimated "up" toward the measured one, body frame.
            let e = a.cross(up_est);
            self.bias = self.bias - e * (self.g.ki * dt);
            let l = self.g.bias_limit;
            self.bias = V3::new(self.bias.x.clamp(-l, l), self.bias.y.clamp(-l, l), self.bias.z.clamp(-l, l));
            w = gyro - self.bias + e * self.g.kp;
        }
        self.q = self.q.integrate(w, dt);
        used
    }
```
{% </codetabs> %}

In the Rust, `self.q` is the estimate, `w` the turning, `e` the gap, `self.bias` the bias guess, and `self.g.kp` and
`self.g.ki` the nudge strength and the bias share. `integrate` is the gyro step from the
[last page's code](@/learn/what-the-drone-can-feel/index.md#the-gyroscope-how-fast-not-which-way). The caller decides
whether the accelerometer may be used; the plain `update` decides with the test in the next section. The estimate is
stored as a **quaternion**, a bundle of four numbers; the box below says why.

{% <math title="quaternions, or storing a turn without the gimbal-lock trap"> %}
The obvious way to store how something is turned is three angles: which way it faces, how far its nose is up or
down, and how far it is tipped onto one side. Think of the three knobs on a camera tripod: pan, tilt and roll. That
works until the camera points straight up. Then panning just spins the picture about its middle, which is what rolling
does: two of the three knobs now do the same job, and there is a direction you can no longer turn smoothly. That is
called **gimbal lock**. A thrown drone tumbles through every orientation, straight up included, which is why murmur's
estimator doesn't store three angles
([estimator.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L3-L5)).

A **quaternion** stores the whole orientation as one turn, by some angle, about some line, in four numbers:

**quaternion = (cos ½θ, axis × sin ½θ)**

- *θ* is how far it turns, in degrees (murmur's code uses radians).
- *axis* is the line it turns about, as three numbers (front, left, up): (0, 0, 1) is straight up, and (1, 0, 0)
  points out of the nose.
- *cos* and *sin* are the "up fraction" and "sideways fraction" from the leaning table on
  [How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#leaning-to-move), here taken for half the angle.

| the orientation | half the angle | the four numbers |
|---|---|---|
| level, facing ahead (no turn) | 0° | (1, 0, 0, 0) |
| turned a quarter to the left | 45° | (0.71, 0, 0, 0.71) |
| turned to face backwards | 90° | (0, 0, 0, 1) |
| upside down (half a turn about the nose) | 90° | (0, 1, 0, 0) |
| nose straight up | 45° | (0.71, 0, −0.71, 0) |

None of these is special: no orientation jams the four numbers the way "straight up" jams the three knobs. (The
minus sign in the last row says which way round the turn goes.) The squares of the four numbers always add up to 1
(0.71 × 0.71 is about 0.5, and 0.5 + 0.5 = 1), and the tidy-up step in the gyro code puts them back to 1 after
each step, which leaves them very slightly too long.

In murmur's code, "no turn", (1, 0, 0, 0), is called `Quat::IDENTITY`
([math.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/math.rs#L85)),
and the Lighthouse heading fix builds its turn about the vertical in the same form as the second row, from cos and
sin of half the angle
([estimator.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L94-L97)).
{% </math> %}

## When to believe the accelerometer

Stand on a bathroom scale in a lift. While it shows your normal weight, the lift is probably not speeding up or
slowing down, and "down" is where you think it is. When it shows much more or much less, something is pushing you,
and the reading says nothing about where down is.

murmur's estimator uses the same test. It believes the accelerometer's "up" only when the size of the reading is within
15% of 1 g: between 0.85 × 9.81 = 8.34 and 1.15 × 9.81 = 11.28 m/s²
([estimator.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L63-L67)). Free fall reads about zero and hard thrust well over 1 g, so both are shut
out, and the gyro carries the estimate alone until the reading comes back inside.

The test has a blind spot, which the code's own notes name
([estimator.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L8-L11)). On an airliner turning smoothly, a drink on your tray table stays level with
the tray, even though the whole plane is tipped: the push of the seat and tray lines up with the plane, so everything
inside feels upright. A drone that is tipped and pushing with about one weight of thrust is that drink. Its
accelerometer reads about 1 g, which passes the test, but points along the drone's own tipped "up", not the room's,
and the nudge pulls the estimate towards "level" while the drone isn't.

## Heading: nothing on board can fix it

Hang a weight on a string and turn round underneath it: the string hangs straight down whichever way you face.
Gravity shows which way is down, never which way you're facing, so the accelerometer can correct the drone's tilt but
not its heading. murmur's drone has no compass, so its heading comes from the gyro alone, and the estimator can't even
learn the gyro's bias about the vertical, because no nudge ever measures it
([estimator.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L12)).

That matters. The drone is told where to go in the room's directions, and if it's wrong about which way it faces, it
leans the wrong way. In one set of simulated throws the tilt estimate was fine but the heading had drifted on the
table and in the hand, and only 12.0-24.0% of throws recovered at a 150 ms motor-start delay: a FAIL, which a diagnostic
run afterwards put down to heading (E9-sim-trigger, estimated-attitude, ideal-position sim, PLACEHOLDER hand model,
[docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L35); the diagnostic, [L685-L697](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L685-L697)).

So heading comes from outside, from **Lighthouse**. Base stations in the room sweep beams of light across it, and
several light sensors on top of the drone, spaced a little apart, time the sweeps, which tells the drone which way it
faces as well as where it is. Each good answer turns the heading estimate 5% of the way towards it, a PLACEHOLDER
([lighthouse.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/lighthouse.rs#L82-L89),
[and L340-L343](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/lighthouse.rs#L340-L343)): the same nudge, about the vertical. With a PLACEHOLDER
two-station model, that put the heading at release within 0.037 rad, about 2 degrees, in 95% of throws, in each of 48
guessed ways of holding and throwing (E9-sim-lh (a), PASS in sim, IMU- and Lighthouse-model sim,
[docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L1595-L1596)).

In the newest simulated version, the sweeps also correct the tilt and the gyro's bias, through the position
estimator, and the accelerometer's nudge is off in flight, except from release until 2 s after the motors start, under the throw rule
(estimated-state sim; [crates/sim/src/lib.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/sim/src/lib.rs#L1711-L1714), [L1847-L1851](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/sim/src/lib.rs#L1847-L1851), [docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L3090-L3092)). That estimator gets a
page of its own, further along this path.

## What a throw does to it

From release until the motors start, the drone is in free fall: the accelerometer reads about zero, the test shuts it
out, and the gyro carries the estimate alone. That stretch is short, and a gyro whose bias was measured on the table
is good over short times.

The trouble starts when the motors come on. The drone is still tipped, fighting its way upright, with the motors
pushing about one weight: the drink on the tray. The test lets those readings in, and the nudge drags the estimate
towards "level" too soon. Flown on the estimate instead of the truth, 93.3% of 300 simulated throws recovered at a
150 ms motor-start delay, against 97.7% with perfect information: a FAIL (E9-sim-est, estimated-attitude,
ideal-position sim, [docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L23)). A diagnostic allowed to know the true "up" restored
the perfect-information rates exactly, so the loss was all in when to believe the accelerometer
([docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L109-L111)).

murmur tried two rules on top of the test, one after the other
([estimator.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L130-L169)):

- **Throw mode.** From release until 2 s after the motors start, use the accelerometer only if it passes the test
  and also agrees with the estimate's own "up" to within 0.10 rad, about 6 degrees: trust the smeared glance only
  when it roughly agrees with your count. That brought the throws back to 97.7% (E9-sim-est2, PASS in sim,
  estimated-attitude, ideal-position sim, [docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L27)). The price: a check that only
  listens when it agrees can't rescue an estimate that is already badly off, so the throws held only while the tilt
  estimate at release was within 0.20 rad, about 11 degrees (E9-sim-est3, PASS in sim, estimated-attitude,
  ideal-position sim, [docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L29)).
- **Held.** The hand spends that margin: under the plain test, some guessed wind-ups left the tilt estimate more than
  0.20 rad off by release. The same agree-or-ignore rule, used in the hand, kept 95% of throws within 0.032 rad in
  every hand motion tried (E9-sim-hand, IMU-model sim, PLACEHOLDER hand model: FAIL for the plain test, PASS in sim
  for the held rule, [docs/EXPERIMENTS.md at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/docs/EXPERIMENTS.md?plain=1#L33-L34)). The code switches it on when the table
  calibration is accepted ([estimator.rs at 8654078](https://github.com/murmur-dance/murmur/blob/8654078078f6092700a247d06d616796899cf2b2/crates/core/src/estimator.rs#L180-L222)), which held the tilt through holds of up to
  30 s, and is where the heading came apart.

## Why murmur cares, and why now

The controller passed first with perfect information: handed the drone's true tilt, it caught 97.7% of simulated
throws at a 150 ms delay
([Controller and throw recovery: first hover and first throws](/blog/first-hover-and-first-throws/)). No real drone
gets that, so the next question was what flying on its own estimate would cost. The answer was a few throws in every
hundred, traced to one rule about when to believe the accelerometer, and then, once that was fixed, to heading. The
perfect-information result stayed the yardstick: each attitude-estimator experiment that followed reran it as a check.

The [next page](@/learn/holding-still/index.md), Holding still, is about what the controller does with the estimate.
The [glossary](@/learn/glossary.md) has this page's words in one place.
