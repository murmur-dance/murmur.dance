// One E9-sim throw as the "throw-arm-delay" page flies and scores it (editorial/SIMS.md): a run of murmur-sim's
// scenario 2 with the throw and the arm delay set, stepped in real time, its trace and trail, and its outcome by
// E9-sim's own rule. No DOM, so scripts/test-sim.mjs runs exactly this.
//
// The rule (murmur docs/EXPERIMENTS.md L65-L69 at 95795fa; bin/throw.rs): over an 8 s run, a throw is recovered if it
// never touches the floor (its lowest height is at least 5 cm) and its RMS distance from the hover point over the last
// 2 s is under 10 cm. The record scores a trace with one sample every 10 steps: the state after step k = 0, 10, 20,
// ... (so after 1, 11, 21, ... steps), labelled t = k ms, for k below 7,999 (8 s / 1 ms, in f32): 800 samples
// (crates/sim/src/lib.rs, Report and simulate_split_faults, via simulate_split; live.rs, Live::step; at b374a5b). The state row carries the same
// f32 position and setpoint, so a run here takes its first step alone and then the stepper's chunks of 10, and every
// chunk ends on one of the record's samples. The arithmetic is the record's: f32 for each difference and squared
// distance, f64 for the sum, the root back to f32.
import { POSITION_EVERY, STATE_LEN, STEP_S } from './murmur-sim.js';
import { Stepper } from './stepper.js';

const f32 = Math.fround;
/** Steps taken alone before the stepper's first chunk, so that each chunk ends on one of the record's samples. */
export const LEAD_STEPS = 1;
/** Steps in E9-sim's 8 s run, as murmur counts them: (8 / 0.001) in f32, truncated. */
export const RUN_STEPS = Math.trunc(f32(f32(8) / f32(STEP_S)));
/** The record's samples in that run: steps 0, 10, ..., below RUN_STEPS. */
export const SAMPLES = Math.ceil(RUN_STEPS / POSITION_EVERY);
const FLOOR_M = f32(0.05);
const RMS_M = f32(0.1);
const LAST_FROM = 6; // s: the last 2 s are samples labelled 6 <= t < 8
const LAST_TO = 8;

/** E9-sim's success rule, fed the state row after each of the record's sample steps. */
export class ThrowOutcome {
  constructor() {
    this.n = 0; // samples scored
    this.minZ = Infinity;
    this.sum = 0; // f64 sum of the squared distances over the last 2 s
    this.m = 0;
  }

  /**
   * Scores a state row if it is the next of the record's samples (after step 10 n of the run, so 10 n + 1 steps
   * taken). Earlier rows are ignored (the row before the first step, or rows between samples); a row past the next
   * sample means one was missed, and throws.
   */
  add(r) {
    if (this.n >= SAMPLES) return;
    const steps = Math.round(r[0] / STEP_S);
    const want = this.n * POSITION_EVERY + LEAD_STEPS;
    if (steps < want) return;
    if (steps > want) throw new Error(`throw outcome: missed the sample after ${want} steps (row after ${steps})`);
    if (r[3] < this.minZ) this.minZ = r[3];
    const t = f32(f32(this.n * POSITION_EVERY) * f32(STEP_S)); // the record's label for this sample
    if (t >= LAST_FROM && t < LAST_TO) {
      const ex = f32(r[1] - r[22]), ey = f32(r[2] - r[23]), ez = f32(r[3] - r[24]);
      this.sum += f32(f32(f32(ex * ex) + f32(ey * ey)) + f32(ez * ez));
      this.m++;
    }
    this.n++;
  }

  /** All of the record's samples are in. */
  get done() {
    return this.n >= SAMPLES;
  }
  /** A sample so far came within 5 cm of the floor: E9-sim's ground contact, a crash. */
  get touched() {
    return this.minZ < FLOOR_M;
  }
  /** RMS distance from the hover point over the last 2 s, m; NaN before any sample there. */
  get rms() {
    return this.m ? f32(Math.sqrt(this.sum / this.m)) : NaN;
  }
  /**
   * "touched" (the floor, as soon as it happens), "recovered" or "unsettled" (no touch, but not within 10 cm over the
   * last 2 s) once the run is scored, or null while it is still going.
   */
  get verdict() {
    if (this.touched) return 'touched';
    if (!this.done) return null;
    return this.rms < RMS_M ? 'recovered' : 'unsettled';
  }
}

/**
 * How the page shows a throw: it starts 2 m up and can rise and drift further than a hover goes, so the camera stands
 * further back and higher than the hover's (drone-view.js), and the floor is wider.
 */
export const VIEW = { camera: { target: [0, 0, 1.1], distance: 4.5 }, floor: 1.5 };

/** A throw flown in real time: restart() it with a throw and an arm delay, then advance() it frame by frame. */
export class ThrowRun {
  /**
   * @param mod the pinned module (murmur-sim.js)
   * @param opts.trailS seconds of path kept for the view's trail
   * @param opts.stepper options for the Stepper (tests pass a clock)
   */
  constructor(mod, { trailS = 2, stepper = {} } = {}) {
    this.mod = mod;
    this.trailN = Math.round(trailS / (POSITION_EVERY * STEP_S));
    this.stepperOpts = stepper;
    this.lead = new Float32Array(STATE_LEN);
    this.row = new Float32Array(STATE_LEN); // the state shown: a copy, since the stepper reuses its row
    this.run = null;
  }

  /**
   * Throw `throwIndex` (E9-sim's draws are 0-299) from its release, with the motors off for `armDelay` s. The throw and
   * the arm delay are fixed once a run has stepped (ABI keys 1 and 3), so this is always a new run.
   */
  restart({ throwIndex, armDelay }) {
    this.run?.free();
    const run = this.mod.run('throw');
    run.set('throw_index', throwIndex);
    run.set('arm_delay', armDelay);
    this.run = run;
    this.throwIndex = throwIndex;
    this.armDelay = run.get('arm_delay'); // as the module holds it (f32)
    this.outcome = new ThrowOutcome();
    this.trace = { t: [], y: [], target: [] };
    this.trail = [];
    this.satAt = -Infinity;
    this.armedAt = null;
    this.stepped = false;
    this.stepper = new Stepper(run, { ...this.stepperOpts, onChunk: (r) => this.record(r) });
    this.record(run.row());
  }

  /** Advances by `wallSeconds` of real time; the first call takes the lead step. Nothing once scored. Returns steps. */
  advance(wallSeconds) {
    if (this.done || !(wallSeconds > 0)) return 0;
    let n = 0;
    if (!this.stepped) {
      this.run.step(LEAD_STEPS);
      this.stepped = true;
      n = LEAD_STEPS;
      this.record(this.run.row(this.lead));
    }
    return n + this.stepper.advance(wallSeconds);
  }

  /** The run is over: all of E9-sim's samples are scored. A chunk stepped past the last one is not shown. */
  get done() {
    return this.outcome.done;
  }

  record(r) {
    if (this.outcome.done) return;
    this.trace.t.push(r[0]);
    this.trace.y.push(r[3]);
    this.trace.target.push(r[24]);
    this.trail.push([r[1], r[2], r[3]]);
    if (this.trail.length > this.trailN) this.trail.shift();
    if (r[26] === 1) this.satAt = r[0];
    if (this.armedAt === null && r[25] === 1) this.armedAt = this.armDelay;
    this.outcome.add(r);
    this.row.set(r);
  }

  free() {
    this.run?.free();
    this.run = null;
  }
}
