+++
title = "Glossary"
description = "Short, plain definitions of the words the Learn pages and the blog use, each pointing to the page that explains it."
weight = 99
updated = 2026-12-07
[extra]
reference = true
+++

Short definitions of the words used on the Learn pages and in the blog. Where a Learn page explains a word properly,
the definition links to it.

**Accelerometer.** A sensor that measures how hard the drone is being pushed, and in which direction, by everything
except gravity. At rest it reads 1 g pointing up; in free fall it reads about zero.
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md#the-accelerometer-it-feels-pushes-not-motion)

**Arm delay.** In the simulated throws, the time from the drone leaving the hand to its motors starting: the time to
notice the throw, switch the motors on and spin them up.
[The throw](@/learn/the-throw/index.md#every-millisecond-is-height)

**Arming.** Switching the motors from safely off to ready to spin.

**Attitude.** How the drone is oriented: how it is tipped, and which way it is facing.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#leaning-to-move)

**Attitude estimate.** The drone's running guess of its own attitude, kept up to date from its sensors.
[Which way is up](@/learn/which-way-is-up/index.md#counting-steps-and-peeking)

**Attitude estimator.** The part of the program that works out the drone's attitude from its sensors. murmur's
combines the gyroscope and the accelerometer: it trusts the gyro from moment to moment and nudges the estimate towards
the accelerometer's "up" when that can be believed.
[Which way is up](@/learn/which-way-is-up/index.md#murmur-s-estimator)

**Bench.** A domain label: a measurement on real hardware sitting on a table or a test stand, not flying.
[Start here](@/learn/start-here/index.md#how-to-read-a-post)

**Bias.** An error that is the same every time, like a scale that always reads 2 kg heavy. Averaging doesn't remove
it; you have to measure it and subtract it.
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md#noise-and-bias-two-kinds-of-wrong)

**Calibration.** Measuring a sensor's bias so it can be subtracted. murmur's gyro calibration averages the readings
while the drone sits still on a table.
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md#noise-and-bias-two-kinds-of-wrong)

**Cascade (cascaded controller).** A controller built in layers, each asking the next for something simpler: position,
then attitude, then turning rate, then the mixer.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#why-it-can-t-fly-without-a-computer)

**Collective thrust.** The total push of all four motors together.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#the-mixer-four-motors-from-three-wishes)

**Commit (SHA).** A saved snapshot of the project's code, named by a long string of letters and digits (the SHA).
Posts show its first seven characters and link to the code exactly as it was.
[Start here](@/learn/start-here/index.md#how-to-read-a-post)

**Companion computer.** A second, more powerful computer carried on the drone alongside the flight controller, for
jobs that don't have to run as fast.

**Compass (magnetometer).** A sensor that feels the Earth's magnetism and so which way is north. murmur's drone has
none, so nothing on board can correct its heading.
[Which way is up](@/learn/which-way-is-up/index.md#heading-nothing-on-board-can-fix-it)

**Complementary filter.** A way of blending two sensors with opposite faults, a quick one that drifts and a jittery
one that doesn't, so that each covers the other's weakness. murmur's attitude estimator is one.
[Which way is up](@/learn/which-way-is-up/index.md#counting-steps-and-peeking)

**Controller.** Anything that turns an error into a correction. murmur's flight controller is several of them, one
inside another.
[Holding still](@/learn/holding-still/index.md#measure-compare-correct)

**Damping.** Calming a wobble by pushing against quick changes, the way a door closer stops a door from slamming. The
D part of a controller does it.
[Holding still](@/learn/holding-still/index.md#damping-watch-how-fast-the-error-changes-d)

**Derivative control (D).** Correcting in proportion to how fast the error is changing, so the controller eases off
before it overshoots.
[Holding still](@/learn/holding-still/index.md#damping-watch-how-fast-the-error-changes-d)

**Domain label.** The tag on every result that says how much of the world was simulated: ideal-state sim;
estimated-attitude, ideal-position sim; estimated-state sim; IMU-model sim; bench; or flight.
[Start here](@/learn/start-here/index.md#how-to-read-a-post)

**Drift.** An estimate slowly wandering away from the truth because small errors keep being added in, as when a gyro's
bias is added up over time.
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md#the-gyroscope-how-fast-not-which-way)

**Error.** In a controller, the difference between where something should be and where it is: setpoint minus
measured.
[Holding still](@/learn/holding-still/index.md#measure-compare-correct)

**Estimated-state sim.** A domain label: a simulation in which the drone works out its position, speed and attitude
for itself, from simulated sensors. When the controller flies on those estimates, nothing true is handed to it; a
result that measures only the estimate, while the controller flies on the true position, says so.
[Practising in a simulator](@/learn/practising-in-a-simulator/index.md#taking-the-help-away)

**Estimator.** The part of a program that keeps a running best guess of something it can't measure directly, such as
the drone's attitude, from sensors that each get it partly wrong.
[Which way is up](@/learn/which-way-is-up/index.md#counting-steps-and-peeking)

**Failsafe.** A rule that cuts or lands the motors when something is clearly wrong, for example when the drone is
flipped over. In a throw, the tilt rules wait until 2 s after the motors start, or they would stop every upside-down launch.
[The throw](@/learn/the-throw/index.md#turning-upright)

**Feedback loop (feedback control).** Measure, compare with the setpoint, correct, and measure again: a loop that keeps
correcting using the result of its last correction.
[Holding still](@/learn/holding-still/index.md#measure-compare-correct)

**Flight.** A domain label: a measurement on a real drone in the air. murmur has none yet.
[Start here](@/learn/start-here/index.md#how-to-read-a-post)

**Flight controller.** The program, and the small computer it runs on, that keeps the drone in the air by measuring
and correcting many times a second. murmur's is written from scratch.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#why-it-can-t-fly-without-a-computer)

**Free fall.** Moving under gravity alone, with nothing pushing. A thrown drone is in free fall from the moment it
leaves the hand until its motors start, even while it is still rising.
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md#why-a-thrown-drone-loses-its-sense-of-up)

**g.** How hard gravity pulls on each kilogram, 9.81 newtons. Also used as a unit: an accelerometer at rest reads 1 g.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#up-thrust-against-weight)

**Gain.** In a controller, how hard it pushes for each unit of error. Too low is sluggish; too high overshoots and
wobbles.
[Holding still](@/learn/holding-still/index.md#push-in-proportion-p)

**Gate (accelerometer test).** murmur's rule for when to believe the accelerometer's "up": only when the size of the
reading is close to 1 g, which shuts out free fall and hard pushing.
[Which way is up](@/learn/which-way-is-up/index.md#when-to-believe-the-accelerometer)

**Gimbal lock.** The trap in storing an orientation as three angles: at one orientation, two of the angles do the
same job and a direction is lost. Quaternions avoid it.
[Which way is up](@/learn/which-way-is-up/index.md#murmur-s-estimator)

**Ground truth.** A measurement from outside the drone, accurate enough to check the drone's own estimates against.

**Gyroscope (gyro).** A sensor that measures how fast the drone is turning, but not which way it points.
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md#the-gyroscope-how-fast-not-which-way)

**Heading.** The direction the drone's nose points, as on a compass. Gravity can't reveal it, so the accelerometer
can't help with it.
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md#heading-the-thing-neither-sensor-can-feel)

**Held policy.** murmur's rule for the accelerometer while the drone is in the hand before a throw: use it only when
it also agrees with the estimate's own "up". It starts when the table calibration is accepted.
[Which way is up](@/learn/which-way-is-up/index.md#what-a-throw-does-to-it)

**Hover.** Hanging still in the air: the total thrust exactly equals the weight.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#up-thrust-against-weight)

**Hz, kHz.** Times per second. A loop that runs at 1 kHz (kilohertz) runs 1,000 times a second.

**Ideal-state sim.** A domain label: a simulation in which the controller is handed the drone's true position, speed
and attitude; only its turning rate comes through a simulated, noisy gyro. No real drone has that much.
[Start here](@/learn/start-here/index.md#how-to-read-a-post)

**IMU (inertial measurement unit).** The sensor chip holding the gyroscope and the accelerometer.
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md#the-imu-a-sense-of-balance-on-a-chip)

**Inertia.** How hard it is to get something turning, or to stop it. In murmur's simulator it is a PLACEHOLDER.

**Integrator (integral term, I).** The part of a controller that adds up the error over time, so a small error that
won't go away gets pushed harder and harder. If it keeps adding while the drone can't respond, it overshoots later
(see wind-up). murmur's position integrator only adds while the drone is close to its target.
[Holding still](@/learn/holding-still/index.md#a-steady-push-add-up-the-error-i)

**Lighthouse.** An indoor positioning system: base stations placed in the room sweep beams of light across it, and
light sensors on the drone time the sweeps to work out where it is and which way it faces.
[Which way is up](@/learn/which-way-is-up/index.md#heading-nothing-on-board-can-fix-it)

**Localization.** Working out where the drone is in the room. Indoors there is no useful GPS, so it has to come from
the drone's own sensors and things placed in the room.
[Start here](@/learn/start-here/index.md#why-indoors-and-why-thrown)

**Mahony filter.** The design of murmur's attitude estimator: a complementary filter that keeps the attitude as a
quaternion, nudges it towards the accelerometer's "up" and learns the gyro's bias from the nudges.
[Which way is up](@/learn/which-way-is-up/index.md#murmur-s-estimator)

**MCU (microcontroller).** A small, simple computer on a single chip. The drone's flight controller runs on one.

**Median, p95.** Ways to summarise many results. The median is the middle one; p95 is the value that 95% of results
are at or below, a way of describing the bad cases without being thrown by the single worst one.

**Mixer.** The part of the flight controller that turns "this much push, tip this way, turn this way" into a command
for each of the four motors.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#the-mixer-four-motors-from-three-wishes)

**Monte Carlo.** Running the same test many times, each with randomly varied starting conditions, and counting the
outcomes. murmur's throw tests are Monte Carlo runs of 300 throws per setting.

**Motor lag (spin-up).** The time a motor takes to reach the push it was asked for (a real motor has to spin up to the speed that gives it). In the simulator it is a guess,
marked PLACEHOLDER.

**Newton (N).** The unit of force, a push or a pull. About the weight of a small apple.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#up-thrust-against-weight)

**Noise.** Random error that is as often too high as too low, like a scale that jitters. Averaging reduces it.
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md#noise-and-bias-two-kinds-of-wrong)

**Optical flow.** Estimating sideways motion by watching how the texture of the floor slides past a small downward
camera.

**Oscillation.** Swinging back and forth past a target, again and again: what too much correction, or correction on old
news, does.
[Holding still](@/learn/holding-still/index.md#push-in-proportion-p)

**Overshoot.** Going past a target before settling on it, like braking late for a stop line.
[Holding still](@/learn/holding-still/index.md#push-in-proportion-p)

**Panic.** In the Rust language, the program stopping itself on purpose because something that should be impossible
happened. Safer than carrying on with nonsense, and in a drone still a crash.

**Pass line.** The result an experiment has to reach to count, written down before it runs.
[Start here](@/learn/start-here/index.md#how-to-read-a-post)

**PASS in sim.** The result met its pass line in the simulator, and nothing more.
[Start here](@/learn/start-here/index.md#how-to-read-a-post)

**PID, PI, P.** Common kinds of controller. P pushes in proportion to the error, I in proportion to the error added up
over time (see integrator), and D in proportion to how fast the error is changing. PI uses the first two; P only the
first. murmur's position layer is PID, its attitude layer P and its rate layer PI.
[Holding still](@/learn/holding-still/index.md#loops-inside-loops)

**Pitch, roll, yaw.** The three ways a drone can rotate: nose up or down (pitch), a side down (roll), and turning on
the spot (yaw).
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#leaning-to-move)

**PLACEHOLDER.** A number that had to be guessed because nothing has been measured yet. Every result that rests on one
says so.
[Start here](@/learn/start-here/index.md#how-to-read-a-post)

**Proportional control (P).** Correcting in proportion to the size of the error: a little cold, a little more hot
water; freezing, a lot.
[Holding still](@/learn/holding-still/index.md#push-in-proportion-p)

**Quaternion.** A bundle of four numbers that stores a 3-D orientation as one turn about one line, used in murmur's code
because it handles every orientation, upside down included, without gimbal lock.
[Which way is up](@/learn/which-way-is-up/index.md#murmur-s-estimator)

**Radian (rad).** A unit of angle used in murmur's code: about 57 degrees. A full turn is about 6.28 rad. Turning rates
are in radians per second (rad/s).
[What the drone can feel](@/learn/what-the-drone-can-feel/index.md#the-gyroscope-how-fast-not-which-way)

**Rate loop.** The innermost layer of the flight controller (in the plan for the real drone, also the fastest): it compares how fast the drone is turning with
how fast it should be turning, and asks the mixer for a twist.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#why-it-can-t-fly-without-a-computer)

**Registration (registered prediction).** Writing down an experiment's plan, pass line and expected outcome before
running it, so the result can't quietly move the goalposts.
[Start here](@/learn/start-here/index.md#how-to-read-a-post)

**Regression test.** A test kept after a bug is fixed, to make sure the same bug never comes back unnoticed.

**Release detector.** The part of the program that decides the drone has been let go, from what its sensors feel,
so the motors can start. murmur's first one waits for a tenth of a second of near-weightlessness.
[The throw](@/learn/the-throw/index.md#knowing-you-ve-been-let-go)

**RMS (root mean square).** A kind of average size of an error: square each error, average the squares, take the
square root. Big errors count for more than in a plain average.

**Rust.** The programming language murmur's code is written in.

**Saturation.** Asking a motor for more than it can give, or for less than nothing. The mixer has to decide what to
give up.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#the-mixer-four-motors-from-three-wishes)

**Seed.** The starting number for a simulator's random numbers. The same seed gives the same "random" numbers, so a
run can be repeated exactly.
[Practising in a simulator](@/learn/practising-in-a-simulator/index.md#made-up-senses)

**Setpoint.** The target a controller is told to reach, such as a height of 1 m.
[Holding still](@/learn/holding-still/index.md#measure-compare-correct)

**Simulator (sim).** A program that pretends to be the drone and the room, using the laws of motion, and runs the same
control code that will fly the real drone.
[Practising in a simulator](@/learn/practising-in-a-simulator/index.md)

**Swarm.** Many drones flying together and coordinating with each other.

**Throw mode.** murmur's rule for the accelerometer during a throw, from release until 2 s after
the motors start: use it only when it passes the gate and also agrees with the estimate's own "up".
[Which way is up](@/learn/which-way-is-up/index.md#what-a-throw-does-to-it)

**Thrust.** The upward push a propeller makes by throwing air downwards.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#up-thrust-against-weight)

**Thrust-to-weight ratio.** How many times its own weight the drone's motors can push, all together, flat out.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#up-thrust-against-weight)

**Tilt.** How far the drone is tipped from level, in any direction.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#leaning-to-move)

**Time step.** How much time a simulator moves the world forward at once. murmur's is 1 ms, a thousand steps for
each second of flight.
[Practising in a simulator](@/learn/practising-in-a-simulator/index.md#one-small-step-at-a-time)

**Time-of-flight ranging.** Measuring a distance by timing how long a pulse of light takes to bounce back. On a
small drone, usually its height above the floor.

**Torque.** A twisting push, the kind that turns something rather than moving it along.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#four-propellers-two-spinning-each-way)

**UWB (ultra-wideband) ranging.** Measuring the distance between two radios by timing the signals between them.

**WebAssembly (wasm).** A kind of program web browsers can run. murmur's simulator is built as one for the live
sims on the Learn pages.
[Practising in a simulator](@/learn/practising-in-a-simulator/index.md#the-same-code-in-three-places)

**Weight.** Gravity's pull on the drone: its mass times g.
[How a quadcopter flies](@/learn/how-a-quadcopter-flies/index.md#up-thrust-against-weight)

**Wind-up.** An integrator that keeps adding up error while the drone can't do anything about it (sitting on the floor,
or with its motors saturated), and then carries the stored correction past the target. murmur's rate loop stops adding
while the motors are saturated.
[Holding still](@/learn/holding-still/index.md#when-the-motors-run-out)
