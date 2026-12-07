// Real-time stepping for a live run (editorial/SIMS.md): 1,000 sim steps per simulated second, one simulated second
// per wall-clock second, with a cap per frame so a slow device runs the sim slower instead of freezing the page. Steps
// go in chunks of 10, one position-layer period, and `onChunk` sees the state after each, so a trace gets one point
// per position update (100 a second). No DOM: the caller passes the wall time between frames, and Node tests drive it
// with made-up frame times.
import { POSITION_EVERY, STEP_S } from './murmur-sim.js';

export class Stepper {
  /**
   * @param run a Run (murmur-sim.js)
   * @param opts.maxStepsPerFrame most steps in one frame (default 100, a tenth of a simulated second)
   * @param opts.budgetMs most wall time spent stepping in one frame (default 8 ms); the rest of the frame's steps are
   *   dropped, not owed
   * @param opts.now a clock in ms (default performance.now)
   * @param opts.onChunk called with the state row (Float32Array, reused) after each chunk
   */
  constructor(run, { maxStepsPerFrame = 100, budgetMs = 8, now = () => performance.now(), onChunk } = {}) {
    this.run = run;
    this.max = maxStepsPerFrame;
    this.budgetMs = budgetMs;
    this.now = now;
    this.onChunk = onChunk;
    this.owed = 0; // steps owed to real time, fractional
    this.row = new Float32Array(28);
    this.dropped = 0; // steps dropped by the cap or the budget, for anyone who wants to show "running slow"
  }

  /** Advances by `wallSeconds` of real time. Returns the steps taken. */
  advance(wallSeconds) {
    if (!(wallSeconds > 0)) return 0;
    this.owed += wallSeconds / STEP_S;
    if (this.owed > this.max) {
      this.dropped += this.owed - this.max;
      this.owed = this.max;
    }
    const t0 = this.now();
    let taken = 0;
    while (this.owed >= POSITION_EVERY) {
      this.run.step(POSITION_EVERY);
      this.owed -= POSITION_EVERY;
      taken += POSITION_EVERY;
      if (this.onChunk) this.onChunk(this.run.row(this.row));
      if (this.now() - t0 > this.budgetMs) {
        this.dropped += Math.floor(this.owed);
        this.owed = 0;
        break;
      }
    }
    return taken;
  }

  /** Forget any owed time, e.g. after a pause, so a resume doesn't jump. */
  clear() {
    this.owed = 0;
  }
}
