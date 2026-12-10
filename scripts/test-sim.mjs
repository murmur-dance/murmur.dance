// Tests the live-sim loader and stepper (static/sim/murmur-sim.js, static/sim/stepper.js) against the pinned module,
// the way the page uses them, the hover-gains presets against what the Learn page says they show, and the
// throw-arm-delay sim's runs and outcomes (static/sim/throw-run.js) against E9-sim's record. Node only, no packages:
// `node --test scripts/test-sim.mjs`. Runs in CI (.github/workflows/site.yml). editorial/SIMS.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { ABI_VERSION, STATE_LEN, decodeState, loadModule } = await import(join(root, 'static/sim/murmur-sim.js'));
const { Stepper } = await import(join(root, 'static/sim/stepper.js'));
const { LEAD_STEPS, RUN_STEPS, SAMPLES, ThrowOutcome, ThrowRun, VIEW } = await import(join(root, 'static/sim/throw-run.js'));
const { CAMERA, DroneView } = await import(join(root, 'static/sim/drone-view.js'));
const man = JSON.parse(readFileSync(join(root, 'static/sim/manifest.json'), 'utf8'));
const bytes = readFileSync(join(root, 'static/sim', man.file));
const sims = JSON.parse(readFileSync(join(root, 'data/sims.json'), 'utf8'));
const mod = await loadModule(bytes, { sha256: man.sha256, commit: man.commit });

const FRAME = 1 / 60;
/** Runs `seconds` of wall time through a Stepper at 60 frames a second, as the page does; returns the rows seen. */
function realTime(run, seconds) {
  const rows = [];
  const st = new Stepper(run, { onChunk: (r) => rows.push(Float32Array.from(r)) });
  for (let i = 0; i < Math.round(seconds / FRAME); i++) st.advance(FRAME);
  return rows;
}
/** A hover from the ground with the preset's gains, settled for 5 s, then the target moved up; the move's response. */
function stepResponse(preset, seconds = 8) {
  const s = sims['hover-gains'];
  const run = mod.run('hover');
  const defaults = Object.fromEntries(s.sliders.map((k) => [k.key, run.get(k.key)]));
  run.step(5000);
  for (const [k, v] of Object.entries({ ...defaults, ...preset.set })) run.set(k, v);
  const { low, high } = s.move;
  run.set(s.move.key, high);
  const z = realTime(run, seconds).map((r) => r[3]);
  run.free();
  const peak = Math.max(...z);
  const t90 = z.findIndex((v) => v >= low + 0.9 * (high - low));
  return { z, overshoot: (peak - high) / (high - low), t90: t90 < 0 ? Infinity : (t90 + 1) * 0.01 };
}
const preset = (name) => sims['hover-gains'].presets.find((p) => p.name === name);

test('the pinned module loads, checks out and labels itself', () => {
  assert.equal(mod.e.sim_abi_version(), ABI_VERSION);
  assert.equal(mod.parsed.sha, man.commit);
  assert.equal(mod.label, `A live run of murmur-sim @ ${man.commit.slice(0, 7)} in your browser, not a result of record`);
});

test('the loader refuses a module with the wrong sha256 or commit', async () => {
  await assert.rejects(loadModule(bytes, { sha256: '0'.repeat(64) }), /sha256/);
  await assert.rejects(loadModule(bytes, { commit: 'f'.repeat(40) }), /built from/);
  const flipped = Uint8Array.from(bytes);
  flipped[flipped.length - 1] ^= 1;
  await assert.rejects(loadModule(flipped, { sha256: man.sha256 }), /sha256/);
});

test('keys: defaults from murmur, ABI errors surface', () => {
  const run = mod.run('hover');
  assert.deepEqual(['kp_z', 'kd_z', 'ki_z', 'setpoint_z'].map((k) => run.get(k)), [8, 5, 3, 1]);
  assert.throws(() => run.set('kp_z', -1), /bad value/);
  assert.throws(() => run.set('kp_z', NaN), /bad value/);
  run.step(1);
  assert.throws(() => run.set('gyro_noise', 0.1), /fixed after the first step/);
  run.free();
});

test('the stepper keeps real time: 1,000 steps a simulated second, a chunk per position update', () => {
  const run = mod.run('hover');
  const rows = realTime(run, 4);
  const t = rows.at(-1)[0];
  assert.ok(Math.abs(t - 4) <= 0.011, `4 s of frames gave t = ${t}`);
  assert.equal(rows.length, Math.round(t * 100));
  for (let i = 1; i < rows.length; i++) assert.ok(Math.abs(rows[i][0] - rows[i - 1][0] - 0.01) < 1e-4);
  run.free();
});

test('the stepper caps a frame, so a slow device slows the sim instead of freezing', () => {
  const run = mod.run('hover');
  const st = new Stepper(run, { maxStepsPerFrame: 100 });
  assert.equal(st.advance(5), 100); // a 5 s frame (a stalled tab) runs a tenth of a second, not five
  assert.ok(Math.abs(run.row()[0] - 0.1) < 1e-6);
  let clock = 0;
  const slow = new Stepper(run, { maxStepsPerFrame: 100, budgetMs: 8, now: () => (clock += 5) });
  assert.equal(slow.advance(0.1), 20); // each chunk "takes" 5 ms: the budget stops it after two
  assert.equal(slow.advance(0), 0);
  run.free();
});

test('a hover from the ground: finite state, at the target, then it follows a move', () => {
  const run = mod.run('hover');
  const rows = realTime(run, 4);
  for (const r of rows) assert.ok(r.every(Number.isFinite), `non-finite state at t = ${r[0]}`);
  const s = decodeState(rows.at(-1));
  assert.ok(Math.abs(s.p[2] - 1) < 0.05, `height ${s.p[2]} after 4 s`);
  assert.ok(s.armed && !s.killed);
  run.set('setpoint_z', 1.5);
  const after = realTime(run, 3);
  for (const r of after) assert.ok(r.every(Number.isFinite));
  const z = after.map((r) => r[3]);
  assert.ok(Math.abs(z.at(-1) - 1.5) < Math.abs(z[0] - 1.5) / 4, `moved from ${z[0]} to ${z.at(-1)}, target 1.5`);
  assert.equal(after.at(-1)[24], 1.5);
  assert.equal(run.row().length, STATE_LEN);
  run.free();
});

test('presets: too strong overshoots more than murmur\'s gains; too weak is slower and does not overshoot', () => {
  const right = stepResponse(preset('about right'));
  const strong = stepResponse(preset('too strong'));
  const weak = stepResponse(preset('too weak'));
  assert.ok(strong.overshoot > right.overshoot + 0.2, `overshoot: too strong ${strong.overshoot}, about right ${right.overshoot}`);
  assert.ok(right.t90 < 2, `about right reaches 90% in ${right.t90} s`);
  assert.ok(weak.t90 > 3 * right.t90, `90%: too weak ${weak.t90} s, about right ${right.t90} s`);
  assert.ok(weak.overshoot <= 0, `too weak overshoots by ${weak.overshoot}`);
  // too strong also wobbles: it crosses the target more than once on the way to settling
  const crossings = strong.z.slice(1).filter((v, i) => (v - 1.5) * (strong.z[i] - 1.5) < 0).length;
  assert.ok(crossings >= 2, `too strong crosses the target ${crossings} times`);
});

test('every slider extreme stays finite through takeoff and two moves', () => {
  const s = sims['hover-gains'];
  for (const pick of [(k) => k.min, (k) => k.max]) {
    for (const mix of [0, 1]) {
      const run = mod.run('hover');
      s.sliders.forEach((k, i) => run.set(k.key, i % 2 === mix ? pick(k) : k.max - pick(k) + k.min));
      for (let k = 0; k < 3000; k++) {
        if (k === 1000) run.set('setpoint_z', 1.5);
        if (k === 2000) run.set('setpoint_z', 1.0);
        run.step(10);
        if (k % 100 === 0) assert.ok(run.row().every(Number.isFinite));
      }
      run.free();
    }
  }
});

// throw-arm-delay (Learn, "The throw"): E9-sim's throws, the arm delay restarting the run, and E9-sim's own rule.
const th = sims['throw-arm-delay'];
const f32 = Math.fround;
const delayOf = (p) => ({ arm_delay: 0.15, ...p.set }).arm_delay; // murmur-sim's default is checked below
/** A throw flown as the page flies it: ThrowRun at 60 frames a second until E9-sim's samples are all in. */
function flyThrow(throwIndex, armDelay) {
  const fl = new ThrowRun(mod);
  fl.restart({ throwIndex, armDelay });
  let frames = 0;
  while (!fl.done && frames < 10 / FRAME) { fl.advance(FRAME); frames++; }
  return { fl, frames };
}
/** E9-sim's lowest height (m) and outcome for one throw, stepped straight through: a lead step, then chunks of 10. */
function scoreThrow(throwIndex, armDelay) {
  const run = mod.run('throw');
  run.set('throw_index', throwIndex);
  run.set('arm_delay', armDelay);
  const o = new ThrowOutcome();
  run.step(LEAD_STEPS);
  o.add(run.row());
  while (!o.done) { run.step(10); o.add(run.row()); }
  run.free();
  return o;
}
/** A made-up state row after `steps` steps, at height z, hover point (0, 0, 1.5). */
function fakeRow(steps, z, x = 0) {
  const r = new Float32Array(STATE_LEN);
  r[0] = f32(f32(steps) * f32(0.001));
  r[1] = x; r[3] = z; r[24] = 1.5;
  return r;
}
/** Feeds a ThrowOutcome every one of the record's samples, height z(i) at sample i. */
function fakeThrow(z, x = () => 0) {
  const o = new ThrowOutcome();
  for (let i = 0; i < SAMPLES; i++) o.add(fakeRow(10 * i + LEAD_STEPS, z(i), x(i)));
  return o;
}

test('throw: the sim entry is E9-sim\'s throws and delays, with murmur-sim\'s defaults', () => {
  const run = mod.run('throw');
  assert.deepEqual(['throw_index', 'arm_delay', 'setpoint_z'].map((k) => run.get(k)), [0, f32(0.15), 1.5]);
  run.free();
  assert.equal(th.next.key, 'throw_index');
  assert.equal(th.next.count, 300); // E9-sim's throws are draws 0-299 (crates/wasm/README.md)
  assert.deepEqual(th.presets.map(delayOf), [0.05, 0.15, 0.3]); // the page's table: BUILDLOG L35-L41
  const k = th.sliders.find((x) => x.key === 'arm_delay');
  assert.ok(k.restart && k.min === 0.05 && k.max === 0.3);
  assert.equal(RUN_STEPS, 7999); // (8 / 0.001) in f32, as simulate counts its steps
  assert.equal(SAMPLES, 800);
});

test('throw: each preset flies a whole throw in real time, finite, with the motors off until its delay', () => {
  for (const p of th.presets) {
    const d = delayOf(p);
    for (const i of [0, 1, 2]) {
      const { fl, frames } = flyThrow(i, d);
      assert.ok(fl.done, `throw ${i} at ${d} s did not finish`);
      assert.ok(Math.abs(frames * FRAME - 8) < 0.05, `throw ${i} at ${d} s took ${frames} frames`);
      assert.equal(fl.trace.t.length, SAMPLES + 1); // the release, then every sample
      for (const a of [fl.trace.t, fl.trace.y, fl.trace.target]) assert.ok(a.every(Number.isFinite));
      for (const pt of fl.trail) assert.ok(pt.every(Number.isFinite));
      assert.ok(fl.row.every(Number.isFinite));
      assert.ok(Math.abs(fl.row[0] - 7.991) < 1e-4, `ends at t = ${fl.row[0]}`);
      assert.equal(fl.armedAt, f32(d));
      assert.ok(fl.outcome.verdict !== null);
      fl.free();
    }
    // Step by step: no push and not armed before the delay, armed from the first step at it.
    const run = mod.run('throw');
    run.set('arm_delay', d);
    const n = Math.round(d / 0.001);
    for (let k = 1; k <= n + 20; k++) {
      run.step(1);
      const s = decodeState(run.row());
      if (k <= n) assert.ok(!s.armed && s.motors.every((m) => m === 0), `motors at step ${k} of a ${d} s delay`);
      else assert.ok(s.armed, `not armed at step ${k} of a ${d} s delay`);
    }
    run.free();
  }
});

test('throw: changing the arm delay or the throw starts the run again from the release', () => {
  const fl = new ThrowRun(mod);
  fl.restart({ throwIndex: 4, armDelay: 0.05 });
  const release = Float32Array.from(fl.row);
  for (let i = 0; i < 90; i++) fl.advance(FRAME);
  assert.ok(fl.row[0] > 1.4 && fl.armedAt !== null && fl.trace.t.length > 100);
  // The module holds the arm delay and the throw fixed once the run has stepped, so the page can only restart.
  assert.throws(() => fl.run.set('arm_delay', 0.3), /fixed after the first step/);
  assert.throws(() => fl.run.set('throw_index', 5), /fixed after the first step/);
  fl.restart({ throwIndex: 4, armDelay: 0.3 });
  assert.equal(fl.row[0], 0);
  assert.deepEqual(Array.from(fl.row.subarray(1, 14)), Array.from(release.subarray(1, 14))); // same p, v, q, w
  assert.equal(fl.run.get('arm_delay'), f32(0.3));
  assert.deepEqual([fl.trace.t.length, fl.trail.length, fl.outcome.n, fl.armedAt, fl.outcome.verdict], [1, 1, 0, null, null]);
  // ... and flies on exactly as a new run of that throw at 0.3 s does.
  const ref = new ThrowRun(mod);
  ref.restart({ throwIndex: 4, armDelay: 0.3 });
  for (let i = 0; i < 120; i++) {
    fl.advance(FRAME);
    ref.advance(FRAME);
    assert.deepEqual(new Uint32Array(fl.row.buffer.slice(0)), new Uint32Array(ref.row.buffer.slice(0)));
  }
  assert.equal(fl.armedAt, f32(0.3));
  // Next throw: another release from the same point, turned and moving differently.
  fl.restart({ throwIndex: 5, armDelay: 0.3 });
  assert.deepEqual(Array.from(fl.row.subarray(1, 4)), [0, 0, 2]);
  assert.notDeepEqual(Array.from(fl.row.subarray(4, 14)), Array.from(release.subarray(4, 14)));
  fl.free();
  ref.free();
});

test('throw outcome: the rule on made-up rows (touch, the last 2 s, the 5 cm and 10 cm lines, the samples)', () => {
  // At the hover point from the first sample: recovered, and not before the last sample is in.
  const o = new ThrowOutcome();
  for (let i = 0; i < SAMPLES - 1; i++) o.add(fakeRow(10 * i + 1, 1.5));
  assert.equal(o.verdict, null);
  o.add(fakeRow(10 * (SAMPLES - 1) + 1, 1.5));
  assert.equal(o.verdict, 'recovered');
  assert.equal(o.m, 200); // samples labelled 6.00 to 7.99 s
  // Hovering 0.5 m low: no touch, but not settled.
  assert.equal(fakeThrow(() => 1.0).verdict, 'unsettled');
  // Far off before the last 2 s doesn't count; within them it does.
  assert.equal(fakeThrow((i) => (i < 600 ? 0.4 : 1.5)).verdict, 'recovered');
  assert.equal(fakeThrow((i) => (i < 599 ? 1.5 : 0.4)).verdict, 'unsettled');
  // The floor: below 5 cm at any sample is a touch, known at once; exactly 5 cm is not.
  const t = new ThrowOutcome();
  for (let i = 0; i < 60; i++) t.add(fakeRow(10 * i + 1, i === 50 ? 0.049 : 1.5));
  assert.equal(t.verdict, 'touched');
  assert.equal(fakeThrow((i) => (i === 50 ? f32(0.05) : 1.5)).verdict, 'recovered');
  // The 10 cm line, sideways: just under it recovers, at it does not.
  assert.equal(fakeThrow(() => 1.5, () => 0.0999).verdict, 'recovered');
  assert.equal(fakeThrow(() => 1.5, () => f32(0.1)).verdict, 'unsettled');
  // Only the record's samples count: the row before the first step and rows between samples are skipped; a missed
  // sample is an error, not a quiet miscount.
  const s = new ThrowOutcome();
  s.add(fakeRow(0, 0));
  for (let k = 1; k <= 30; k++) s.add(fakeRow(k, k === 5 ? 0 : 1.5));
  assert.equal(s.n, 3);
  assert.equal(s.touched, false);
  assert.throws(() => s.add(fakeRow(41, 1.5)), /missed the sample after 31 steps/);
});

test('throw outcome: scored from the state rows, E9-sim\'s 300 throws come out as the record has them', () => {
  // BUILDLOG.md L35-L41 at 95795fa: success, median and p95 altitude lost (2.0 m - lowest), crashes, per delay.
  const record = [
    [0.05, 299, 0.57, 1.08, 1], [0.10, 298, 0.67, 1.26, 2], [0.15, 293, 0.83, 1.64, 7],
    [0.20, 283, 1.05, 2.00, 17], [0.30, 201, 1.65, 2.00, 99],
  ];
  for (const [d, ok, p50, p95, crashes] of record) {
    const os = Array.from({ length: 300 }, (_, i) => scoreThrow(i, d));
    const drops = os.map((o) => 2.0 - o.minZ).sort((a, b) => a - b);
    assert.equal(os.filter((o) => o.verdict === 'recovered').length, ok, `recovered at ${d} s`);
    assert.equal(os.filter((o) => o.verdict === 'touched').length, crashes, `crashes at ${d} s`);
    assert.equal(os.filter((o) => o.verdict === 'unsettled').length, 300 - ok - crashes);
    assert.equal(drops[150].toFixed(2), p50.toFixed(2), `median altitude lost at ${d} s`);
    assert.equal(drops[285].toFixed(2), p95.toFixed(2), `p95 altitude lost at ${d} s`);
  }
});

test('throw outcome: at 150 ms, the page\'s own flights recover 293 of 300, and these 7 touch the floor', () => {
  const missed = [];
  for (let i = 0; i < 300; i++) {
    const { fl } = flyThrow(i, 0.15);
    const v = fl.outcome.verdict;
    if (v !== 'recovered') missed.push([i, v]);
    fl.free();
  }
  assert.deepEqual(missed, [15, 28, 39, 56, 180, 199, 265].map((i) => [i, 'touched']));
});

test('throw view: the camera keeps the release, the hover point and nearly every preset throw in frame', () => {
  const ndc = (aspect, p) => {
    const m = DroneView.prototype.viewProj.call({ camera: { ...CAMERA, ...VIEW.camera }, size: [aspect * 300, 300],
      eye: DroneView.prototype.eye });
    const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15];
    return [(m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w, (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w];
  };
  const aspects = [1, 4 / 3]; // the desktop canvas is about square, the phone's 4:3
  const inFrame = (aspect, p) => ndc(aspect, p).every((v) => Math.abs(v) <= 0.85);
  for (const a of aspects) for (const p of [[0, 0, 2], [0, 0, 1.5], [0, 0, 2.4], [0, 0, 0]]) assert.ok(inFrame(a, p), `${p} at ${a}`);
  for (const pr of th.presets) {
    const all = aspects.map(() => 0);
    for (let i = 0; i < 300; i++) {
      const run = mod.run('throw');
      run.set('throw_index', i);
      run.set('arm_delay', delayOf(pr));
      const inside = aspects.map(() => true);
      for (let k = 0; k < 800; k++) {
        run.step(10);
        const r = run.row();
        aspects.forEach((a, j) => { if (inside[j] && !inFrame(a, [r[1], r[2], r[3]])) inside[j] = false; });
      }
      run.free();
      inside.forEach((v, j) => { if (v) all[j]++; });
    }
    aspects.forEach((a, j) => assert.ok(all[j] >= 285, `${pr.name}: ${all[j]} of 300 throws stay in frame at aspect ${a}`));
  }
});
