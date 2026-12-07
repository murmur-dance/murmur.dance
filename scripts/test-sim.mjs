// Tests the live-sim loader and stepper (static/sim/murmur-sim.js, static/sim/stepper.js) against the pinned module,
// the way the page uses them, and the hover-gains presets against what the Learn page says they show. Node only, no
// packages: `node --test scripts/test-sim.mjs`. Runs in CI (.github/workflows/site.yml). editorial/SIMS.md.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { ABI_VERSION, STATE_LEN, decodeState, loadModule } = await import(join(root, 'static/sim/murmur-sim.js'));
const { Stepper } = await import(join(root, 'static/sim/stepper.js'));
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
