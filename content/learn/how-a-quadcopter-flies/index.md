+++
title = "How a quadcopter flies"
description = "Weight and thrust, why the four propellers spin two each way, how leaning moves the drone, and why it can't fly without a computer correcting it many times a second."
weight = 2
updated = 2026-12-05
+++

A quadcopter has no wings to glide on and no tail to steer with. It has four propellers, each pushing air
downwards, and everything it does, from hanging still in the air to darting sideways, comes from making those four
pushes a little stronger or a little weaker. This page goes through how, one idea at a time.

## Up: thrust against weight

Hold a bag of sugar out in front of you and keep it perfectly still. Gravity pulls it down; your hand pushes it up
exactly as hard. Push a little harder and the bag rises; ease off and it drops. Still means the two pushes are equal.

A propeller is your hand. Each blade is a small, tilted wing, and spinning it throws air downwards. Throwing air
down pushes the propeller up, the same way a garden hose pushes back against your hand. That upward push is called
**thrust**. Gravity's pull on the drone is its **weight**. When the four thrusts together equal the weight, the drone
**hovers**: it hangs in the air without rising or falling. More thrust and it climbs, less and it sinks.

{{ <figure dir={page.colocated_path} src="hover-forces.svg"
  alt="Side view of a hovering quadcopter: two of its four thrust arrows pointing up, one weight arrow pointing down"
  caption="Hovering: the four propellers' thrusts, added together, exactly balance the drone's weight. Push harder and it climbs; ease off and it sinks."
  source="Diagram drawn for this page; not data." /> }}

murmur's simulated drone weighs 45 g, and its four motors together can push 2.5 times that (a **thrust-to-weight
ratio** of 2.5). Both numbers are PLACEHOLDERs, guesses until a real frame is weighed and a real motor is measured
([crates/sim/src/lib.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/sim/src/lib.rs#L32-L44)).
So hovering takes about 40% of the push the motors can make, and the rest is spare, for climbing and for corrections.

{% <math title="hover thrust equals weight"> %}
**Weight = mass × g**

- *mass* is how much stuff there is, in kilograms (kg).
- *g* is how hard the Earth pulls on each kilogram: 9.81 newtons per kilogram. (Physicists write it 9.81 m/s²;
  it's the same number.)
- *weight* comes out in **newtons** (N), the unit of push or pull. A newton is roughly the weight of a small apple.

A 1 kg bag of sugar weighs 1 × 9.81 = 9.81 N. To hold it still, your hand pushes up with 9.81 N.

**Hover: total thrust = weight.** For murmur's simulated drone (45 g = 0.045 kg, PLACEHOLDER):

- weight = 0.045 × 9.81 = 0.44 N, so all four motors together push 0.44 N;
- shared four ways, each motor pushes 0.44 ÷ 4 = 0.11 N, about the weight of 11 g.

With motors that can make 2.5 times the weight (PLACEHOLDER), all four flat out make 2.5 × 0.44 = 1.1 N, and hover
needs 1 ÷ 2.5 = 0.4 of that: 40%.
{% </math> %}

## Four propellers, two spinning each way

Sit on an office chair that spins, lift your feet, and swing a heavy bag round in a circle. The chair turns the other
way. Anything that spins something else gets twisted back the opposite way.

A propeller is no different. The air drags on the spinning blades, the motor keeps pushing them round anyway, and the
drone's body gets twisted the other way. That twist is called **torque**. With one propeller, the whole drone would
spin like the chair. Helicopters fix this with a small sideways propeller on the tail.

A quadcopter fixes it with pairs. Two propellers spin clockwise and two spin counter-clockwise, arranged so that
diagonally opposite propellers spin the same way. The two twists one way cancel the two twists the other way, and the
body stays pointed where it is.

{{ <figure dir={page.colocated_path} src="spin-directions.svg"
  alt="Top view of a quadcopter in an X shape: the front-left and rear-right propellers spin clockwise, the front-right and rear-left counter-clockwise"
  caption="Seen from above. Diagonal pairs spin the same way, so the twist from one pair cancels the twist from the other. Speeding up one pair and slowing the other turns the drone on the spot."
  source="Diagram drawn for this page; not data." /> }}

That pairing is also how a quadcopter turns on the spot. Speed up the clockwise pair and slow the counter-clockwise
pair by the same amount. The total push upward stays the same, so the drone doesn't climb or sink, but the twists no
longer cancel, and the body turns, the opposite way to the faster pair. In murmur's code, turning left means
speeding up the front-left and rear-right motors and slowing the other two
([mixer.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/core/src/mixer.rs#L1-L8)).
Turning on the spot is called **yaw**; the direction the nose points is the **heading**.

## Leaning to move

A quadcopter has no propeller that pushes it forwards. Every propeller pushes along the drone's own "up". So to go
forwards it does what you do when you walk into a strong wind: it leans.

Speed up the two back motors and slow the two front ones, and the nose dips. Now the thrust leans forwards with the
drone. Part of it still holds the drone up, and part of it pushes the drone forwards. Lean the other way to slow down;
lean left or right to slide sideways. Tipping nose up or down is called **pitch**, tipping a side down is **roll**, and
the drone's lean as a whole is its **tilt**, or, with its heading included, its **attitude**: which way it's facing and
how it's tipped.

{{ <figure dir={page.colocated_path} src="tilted-thrust.svg"
  alt="A quadcopter leaning to the right, with its thrust arrow tilted and split into an upward share and a sideways share"
  caption="Leaning splits the thrust. The upright side of the triangle holds the drone up; the flat side pushes it sideways. The more it leans, the bigger the sideways share and the smaller the up share."
  source="Diagram drawn for this page; not data." /> }}

The catch is the up share. Lean and less of the thrust holds the drone up, so it starts to sink unless the motors push
harder. Lean far enough and there isn't enough up share left at all. murmur's position controller never asks for more
than 0.52 radians of lean, about 30 degrees (a radian is a unit of angle, about 57 degrees; murmur's code measures
angles in radians)
([control.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/core/src/control.rs#L47)).

{% <math title="how much of a leaning push goes sideways"> %}
Draw the thrust as an arrow along the drone's "up", leaning at the drone's lean angle. From the arrow's tail, draw a
line straight up to the height of its tip, then a level line across to the tip. You have the right-angled triangle in
the picture above:

- the slanted side is the whole thrust;
- the upright side is the **up share**, the part holding the drone up;
- the flat side is the **sideways share**, the part pushing it along.

For a given lean angle the triangle always has the same shape, whatever its size, so each share is always the same
fraction of the thrust. Here are the fractions, read off triangles drawn carefully:

| lean | up share | sideways share |
|---|---|---|
| 0° | 1.00 | 0.00 |
| 10° | 0.98 | 0.17 |
| 20° | 0.94 | 0.34 |
| 30° | 0.87 | 0.50 |
| 45° | 0.71 | 0.71 |

A calculator calls the up fraction the *cosine* of the angle and the sideways fraction the *sine*. Those are just
names for these two columns.

**Up share = thrust × (up fraction).** To keep its height while leaning 30°, the up share has to equal the weight, so
the thrust has to be weight ÷ 0.87, about 1.15 times the weight. The sideways share is then 0.50 × 1.15, about 0.58
times the weight: a lean of 30° pushes the drone sideways with a bit more than half its own weight.
{% </math> %}

## Why it can't fly without a computer

Balance a broom upright on the palm of your hand. It never just stands there. The moment it leans a little, gravity
pulls it further over, so you keep watching the top and moving your hand under it, over and over, without a break.
Stop correcting and it falls.

A hovering quadcopter is balancing like that broom, all the time. The four motors are never exactly equal, the air in
a room is never perfectly still, and the drone is never perfectly level. Any small tip leans the thrust, the lean
pushes the drone sideways, and nothing in the machine itself pulls it back upright. Left alone, every small
imbalance keeps adding to the tip, until the drone flips.

You can balance a broom because it falls slowly and you only move one hand. A small drone tips fast and has four
motors to adjust at once, so the correcting is done by a computer on board: measure how the drone is tipped and
turning, work out how hard each motor should push, send that to the motors, and start again. In murmur's simulator
the inner part of that loop, the part that keeps the drone balanced, runs 1,000 times a second, and the part that
steers it to a position runs 100 times a second
([crates/sim/src/lib.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/sim/src/lib.rs#L342-L446)).
The plan for the real drone's computer is 1,000 to 8,000 times a second for the innermost part (the table in the
[first post](/blog/why-build-a-drone-swarm-from-scratch/)).

murmur's flight controller works in layers, each one asking the next for something simpler (engineers call this a
**cascade**):

1. **Where should I be?** The position layer compares where the drone is with where it should be, and decides how to
   lean and how hard to push overall.
2. **How should I be tipped?** The attitude layer compares how the drone is tipped and which way it faces with what it was asked
   for, and decides
   how fast to rotate to get there.
3. **How fast should I be turning?** The rate layer (the **rate loop**) compares how fast the drone is actually
   rotating with that, and decides how hard to twist it.
4. **How hard should each motor push?** The mixer turns all of that into four motor commands.

Each layer only needs to be good at one small job. In the plan for the real drone, the fastest one sits nearest the
motors; in the simulator the bottom three all run 1,000 times a second. Every layer also
needs to know what the drone is actually doing right now, which is the subject of the
[next page](@/learn/what-the-drone-can-feel/index.md). How each layer decides how hard to push back is the subject of
[Holding still](@/learn/holding-still/index.md).

## The mixer: four motors from three wishes

Imagine four people carrying a table, one at each corner, taking instructions from someone who can only shout three
kinds of thing: "lift", "tip it forwards", "turn it left". Each carrier has to work out what that means for their own
corner. The mixer is the part of the program that does that for the motors. It takes "this much push overall" (the
**collective thrust**), "tip this way", "turn this way", and works out a command for each motor:

| the wish | front-left | front-right | rear-left | rear-right |
|---|---|---|---|---|
| more up | more | more | more | more |
| lean forward (nose down) | less | less | more | more |
| lean right | more | less | more | less |
| turn left | more | less | less | more |

To do several things at once, the mixer adds the rows up. Lifting while leaning forward means all four motors push
harder, the back two a bit more than the front two. murmur's mixer works out a push for each motor in newtons
([mixer.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/core/src/mixer.rs#L26-L63)).
In the simulator, each motor reaches that push after a short lag, a PLACEHOLDER
([crates/sim/src/lib.rs at 1ab1068](https://github.com/murmur-dance/murmur/blob/1ab1068d3268f6da06faec8aa36e432ad003da49/crates/sim/src/lib.rs#L79-L84)).

Sometimes the wishes add up to more than the motors can give: a motor would need to push harder than its maximum, or
less than nothing. Engineers say the motors **saturate**. Then something has to give way. murmur's mixer keeps
the tipping and turning and moves the overall push, up or down, to make room. If the tipping and turning alone need
more than the motors can give, it scales them down together, keeping their proportions. A drone that stays balanced
but sinks or rises a little can recover; one that loses its balance can't. That corner of the mixer, where the motors run out, is
also where the simulated throws found a bug that no ordinary hover test reached, told in [Controller and throw
recovery: first hover and first throws](/blog/first-hover-and-first-throws/).

## Why this comes first

Everything in murmur builds on these layers, so they were tested first, in a simulator that hands the controller the
drone's true position and tilt. That is the most generous test there is. If a controller can't hover with perfect
information, nothing that comes after it matters. It could, and the
[first results post](/blog/first-hover-and-first-throws/) shows the numbers. The next
question was what happens when the drone has to find out its own tilt from its sensors, which is where the
[next page](@/learn/what-the-drone-can-feel/index.md) picks up.
